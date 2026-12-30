const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { prisma, supabase } = require('../config/database');
const { adminAuth } = require('../middleware/auth');
const { scanFileForMalware } = require('../utils/malwareScanner');
const { verifyFileDownloadToken } = require('../utils/pdfAccess');

const backendRootDir =
  path.basename(path.resolve(__dirname, '..')) === 'dist'
    ? path.resolve(__dirname, '../..')
    : path.resolve(__dirname, '..');

// Max size allowed for PostgreSQL BYTEA fallback storage (keeps RAM & DB healthy)
const MAX_DB_FALLBACK_BYTES = 25 * 1024 * 1024; // 25 MB
const STREAM_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB chunks for DB streaming
const MAX_RANGE_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB max per open-ended range request

// Stream uploads directly to temp disk instead of buffering up to 150 MB in RAM
const tempDiskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, os.tmpdir());
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 16);
    cb(null, `midusa_upload_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore cleanup error
  }
}

// Multer disk storage configuration for PDF (up to 150 MB, zero RAM buffering)
const uploadPdfMulter = multer({
  storage: tempDiskStorage,
  limits: { fileSize: 150 * 1024 * 1024 }, // 150 MB max
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isPdfExt = ext === '.pdf';
    const isPdfMime = !file.mimetype ||
      file.mimetype === 'application/pdf' ||
      file.mimetype === 'application/x-pdf' ||
      file.mimetype === 'application/octet-stream';

    if (!isPdfExt && !isPdfMime) {
      return cb(new Error('Only PDF documents (.pdf) are allowed.'));
    }
    cb(null, true);
  },
});

// Multer disk storage configuration for images (up to 25 MB, zero RAM buffering)
const uploadImgMulter = multer({
  storage: tempDiskStorage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB max
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validImageExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'];
    const isImageMime =
      file.mimetype &&
      file.mimetype.startsWith('image/') &&
      !file.mimetype.includes('svg');
    const isImageExt = validImageExts.includes(ext);

    if (!isImageMime && !isImageExt) {
      return cb(new Error('Only image files (JPEG, PNG, WebP, GIF, AVIF) are allowed.'));
    }
    cb(null, true);
  },
});

/**
 * Ensure the book_files table exists in PostgreSQL database.
 */
let isTableReady = false;
async function ensureBookFilesTable() {
  if (isTableReady) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS public.book_files (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        filename TEXT NOT NULL,
        mimetype TEXT NOT NULL,
        size BIGINT NOT NULL,
        data BYTEA NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);
    isTableReady = true;
  } catch (err) {
    console.warn('Notice ensuring book_files table:', err.message);
  }
}
ensureBookFilesTable();

/**
 * GET /api/upload/file/:id
 * Streams files stored in PostgreSQL `book_files` using bounded BYTEA slices
 * (never loads an entire PDF into Node RAM for range requests or streaming).
 */
router.get('/file/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    if (!isUuid) {
      return res.status(400).json({ error: 'Invalid document identifier format.' });
    }

    await ensureBookFilesTable();
    // 1. Fetch lightweight metadata ONLY (do NOT load BYTEA yet)
    const metaRows = await prisma.$queryRawUnsafe(
      `SELECT filename, mimetype, octet_length(data)::int AS total_size FROM public.book_files WHERE id = $1::uuid LIMIT 1;`,
      id
    );

    if (!metaRows || metaRows.length === 0) {
      return res.status(404).json({ error: 'Requested document was not found.' });
    }

    const file = metaRows[0];
    const totalSize = Number(file.total_size) || 0;
    const contentType = file.mimetype || 'application/pdf';

    // 2. Verify signed download token BEFORE reading any binary data
    const isPdf =
      String(contentType).toLowerCase().includes('pdf') ||
      String(file.filename || '').toLowerCase().endsWith('.pdf');
    if (isPdf) {
      const hasValidSignature = verifyFileDownloadToken(id, req.query?.exp, req.query?.sig);
      if (!hasValidSignature) {
        return res.status(403).json({
          error: 'Download link has expired or is unauthorized. Please open the eBook from your library.',
        });
      }
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.filename || 'document.pdf')}"`);

    if (totalSize === 0) {
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', 0);
      return res.end();
    }

    // 3. Handle HTTP Range header by reading ONLY the requested byte slice from PostgreSQL
    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      let end = parts[1]
        ? parseInt(parts[1], 10)
        : Math.min(start + MAX_RANGE_CHUNK_BYTES - 1, totalSize - 1);

      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= totalSize || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`);
        return res.end();
      }
      if (end >= totalSize) {
        end = totalSize - 1;
      }

      const chunkSize = end - start + 1;
      // PostgreSQL substring(bytea FROM start FOR count) is 1-indexed
      const sliceRows = await prisma.$queryRawUnsafe(
        `SELECT substring(data FROM $2::int FOR $3::int) AS chunk FROM public.book_files WHERE id = $1::uuid LIMIT 1;`,
        id,
        start + 1,
        chunkSize
      );
      const rawChunk = sliceRows?.[0]?.chunk;
      const chunkBuf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk || []);

      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', chunkBuf.length);
      res.setHeader('Content-Type', contentType);
      return res.end(chunkBuf);
    }

    // 4. Full file response: stream in bounded 2 MB chunks from PostgreSQL
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', totalSize);

    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    for (let offset = 0; offset < totalSize; offset += STREAM_CHUNK_BYTES) {
      if (aborted || res.destroyed) break;
      const len = Math.min(STREAM_CHUNK_BYTES, totalSize - offset);
      const chunkRows = await prisma.$queryRawUnsafe(
        `SELECT substring(data FROM $2::int FOR $3::int) AS chunk FROM public.book_files WHERE id = $1::uuid LIMIT 1;`,
        id,
        offset + 1,
        len
      );
      const rawChunk = chunkRows?.[0]?.chunk;
      if (!rawChunk) break;
      const chunkBuf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
      const ok = res.write(chunkBuf);
      if (!ok && !aborted && !res.destroyed) {
        await new Promise((resolve) => res.once('drain', resolve));
      }
    }

    if (!res.writableEnded) {
      res.end();
    }
    return undefined;
  } catch (err) {
    console.error('Error retrieving file from database:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Unable to stream file. Please try again later.' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

/**
 * POST /api/upload/pdf
 * Admin-only. Streams PDF to temp disk, scans header/tail (<320 KB RAM),
 * uploads to Supabase Storage (primary) and local disk, with bounded DB fallback.
 */
router.post('/pdf', adminAuth, (req, res, next) => {
  uploadPdfMulter.single('pdf')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: 'The selected PDF file is too large. Maximum file size allowed is 150 MB.' });
        }
        return res.status(400).json({ error: 'File upload error. Please select a valid PDF under 150 MB.' });
      }
      return res.status(400).json({ error: err.message || 'Please select a valid PDF document.' });
    }
    next();
  });
}, async (req, res) => {
  const tempPath = req.file?.path;
  try {
    if (!req.file || !tempPath) {
      return res.status(400).json({ error: 'No PDF file selected. Please choose a file to upload.' });
    }

    const { originalname, mimetype, size } = req.file;

    // Scan file header & tail directly from disk (<320 KB RAM)
    const scanResult = scanFileForMalware(tempPath, mimetype, originalname);
    if (!scanResult.isSafe) {
      console.warn(`[SECURITY AUDIT] PDF rejected (${req.user?.email || 'admin'}): ${scanResult.reason}`);
      return res.status(422).json({
        error: 'The uploaded file could not be verified as a valid PDF. Please select a standard, undamaged PDF file.'
      });
    }

    const safeName = originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueFileName = `${Date.now()}_${safeName}`;
    const storagePath = `pdfs/${uniqueFileName}`;

    let fileId = null;
    let finalUrl = null;
    let storageType = 'none';

    // 1. Upload to Supabase Storage FIRST via disk stream (zero full-file RAM buffer)
    if (supabase) {
      try {
        const fileStream = fs.createReadStream(tempPath);
        const { error: uploadError } = await supabase.storage
          .from('books')
          .upload(storagePath, fileStream, {
            contentType: 'application/pdf',
            upsert: true,
            duplex: 'half',
          });

        if (!uploadError) {
          const { data } = supabase.storage.from('books').getPublicUrl(storagePath);
          if (data?.publicUrl) {
            finalUrl = data.publicUrl;
            storageType = 'supabase';
          }
        } else {
          console.warn('[PDF Upload] Supabase upload error:', uploadError.message);
        }
      } catch (sbErr) {
        console.warn('[PDF Upload] Supabase storage notice:', sbErr.message);
      }
    }

    // 2. Copy to local filesystem uploads/pdfs (stream copy, zero JS heap)
    try {
      const pdfsDir = path.join(backendRootDir, 'uploads', 'pdfs');
      if (!fs.existsSync(pdfsDir)) {
        fs.mkdirSync(pdfsDir, { recursive: true });
      }
      const localFilePath = path.join(pdfsDir, uniqueFileName);
      await fs.promises.copyFile(tempPath, localFilePath);

      if (!finalUrl) {
        const host = req.get('host') || 'localhost:5000';
        const protocol = req.get('x-forwarded-proto') || (process.env.NODE_ENV === 'production' ? 'https' : req.protocol) || 'https';
        finalUrl = `${protocol}://${host}/uploads/pdfs/${uniqueFileName}`;
        storageType = 'local_disk';
      } else {
        storageType = `${storageType}_and_local_disk`;
      }
    } catch (diskErr) {
      console.warn('[PDF Upload] Local disk storage notice:', diskErr.message);
    }

    // 3. Fall back to PostgreSQL BYTEA ONLY if Supabase didn't succeed and file <= 25 MB
    if (storageType !== 'supabase' && !storageType.startsWith('supabase_') && size <= MAX_DB_FALLBACK_BYTES) {
      try {
        await ensureBookFilesTable();
        const fileBuffer = await fs.promises.readFile(tempPath);
        const insertResult = await prisma.$queryRawUnsafe(
          `INSERT INTO public.book_files (filename, mimetype, size, data)
           VALUES ($1, $2, $3, $4)
           RETURNING id;`,
          safeName,
          'application/pdf',
          fileBuffer.length,
          fileBuffer
        );
        fileId = insertResult[0]?.id;
        if (fileId) {
          const host = req.get('host') || 'localhost:5000';
          const protocol = req.get('x-forwarded-proto') || (process.env.NODE_ENV === 'production' ? 'https' : req.protocol) || 'https';
          finalUrl = `${protocol}://${host}/api/upload/file/${fileId}`;
          storageType = storageType === 'none' ? 'database' : `${storageType}_and_database`;
        }
      } catch (dbErr) {
        console.warn('[PDF Upload] DB storage notice:', dbErr.message);
      }
    }

    if (!finalUrl) {
      return res.status(500).json({
        error: 'Unable to save the PDF file to storage. Please verify your connection and try again.'
      });
    }

    console.log(`[PDF Upload] Success: url=${finalUrl}, storage=${storageType}`);

    return res.status(201).json({
      url: finalUrl,
      fileId,
      path: storagePath,
      storage: storageType,
      message: 'PDF eBook uploaded successfully.',
    });
  } catch (err) {
    console.error('PDF upload unexpected error:', err);
    res.status(500).json({ error: 'An unexpected error occurred during PDF upload. Please try again.' });
  } finally {
    await safeUnlink(tempPath);
  }
});

/**
 * POST /api/upload/image
 * Admin-only. Streams cover image to temp disk, scans header (<64 KB RAM),
 * uploads to Supabase Storage (primary) and local disk, with bounded DB fallback.
 */
router.post('/image', adminAuth, (req, res, next) => {
  uploadImgMulter.single('image')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: 'The cover image is too large. Maximum file size allowed is 25 MB.' });
        }
        return res.status(400).json({ error: 'Image upload error. Please select a valid picture under 25 MB.' });
      }
      return res.status(400).json({ error: err.message || 'Please select a valid image file.' });
    }
    next();
  });
}, async (req, res) => {
  const tempPath = req.file?.path;
  try {
    if (!req.file || !tempPath) {
      return res.status(400).json({ error: 'No image file selected. Please choose a picture to upload.' });
    }

    const { originalname, mimetype, size } = req.file;

    // Scan file directly from disk
    const scanResult = scanFileForMalware(tempPath, mimetype, originalname);
    if (!scanResult.isSafe) {
      console.warn(`[SECURITY AUDIT] Malicious image upload rejected (${req.user?.email || 'admin'}): ${scanResult.reason}`);
      return res.status(422).json({
        error: 'The image file could not be verified. Please select a standard image (JPEG, PNG, WebP).'
      });
    }

    const safeName = originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueFileName = `${Date.now()}_${safeName}`;
    const storagePath = `covers/${uniqueFileName}`;

    let fileId = null;
    let finalUrl = null;
    let storageType = 'none';

    // 1. Upload to Supabase Storage FIRST via disk stream
    if (supabase) {
      try {
        const fileStream = fs.createReadStream(tempPath);
        const { error: uploadError } = await supabase.storage
          .from('books')
          .upload(storagePath, fileStream, {
            contentType: mimetype || 'image/jpeg',
            upsert: true,
            duplex: 'half',
          });

        if (!uploadError) {
          const { data } = supabase.storage.from('books').getPublicUrl(storagePath);
          if (data?.publicUrl) {
            finalUrl = data.publicUrl;
            storageType = 'supabase';
          }
        } else {
          console.warn('[Image Upload] Supabase upload error:', uploadError.message);
        }
      } catch (sbErr) {
        console.warn('[Image Upload] Supabase storage notice:', sbErr.message);
      }
    }

    // 2. Copy to local filesystem uploads/covers (zero JS heap)
    try {
      const coversDir = path.join(backendRootDir, 'uploads', 'covers');
      if (!fs.existsSync(coversDir)) {
        fs.mkdirSync(coversDir, { recursive: true });
      }
      const localFilePath = path.join(coversDir, uniqueFileName);
      await fs.promises.copyFile(tempPath, localFilePath);

      if (!finalUrl) {
        const host = req.get('host') || 'localhost:5000';
        const protocol = req.get('x-forwarded-proto') || (process.env.NODE_ENV === 'production' ? 'https' : req.protocol) || 'https';
        finalUrl = `${protocol}://${host}/uploads/covers/${uniqueFileName}`;
        storageType = 'local_disk';
      } else {
        storageType = `${storageType}_and_local_disk`;
      }
    } catch (diskErr) {
      console.warn('[Image Upload] Local disk storage notice:', diskErr.message);
    }

    // 3. Fall back to PostgreSQL BYTEA ONLY if Supabase didn't succeed and file <= 25 MB
    if (storageType !== 'supabase' && !storageType.startsWith('supabase_') && size <= MAX_DB_FALLBACK_BYTES) {
      try {
        await ensureBookFilesTable();
        const fileBuffer = await fs.promises.readFile(tempPath);
        const insertResult = await prisma.$queryRawUnsafe(
          `INSERT INTO public.book_files (filename, mimetype, size, data)
           VALUES ($1, $2, $3, $4)
           RETURNING id;`,
          safeName,
          mimetype || 'image/jpeg',
          fileBuffer.length,
          fileBuffer
        );
        fileId = insertResult[0]?.id;
        if (fileId) {
          const host = req.get('host') || 'localhost:5000';
          const protocol = req.get('x-forwarded-proto') || (process.env.NODE_ENV === 'production' ? 'https' : req.protocol) || 'https';
          finalUrl = `${protocol}://${host}/api/upload/file/${fileId}`;
          storageType = storageType === 'none' ? 'database' : `${storageType}_and_database`;
        }
      } catch (dbErr) {
        console.warn('[Image Upload] DB storage notice:', dbErr.message);
      }
    }

    if (!finalUrl) {
      return res.status(500).json({
        error: 'Unable to save the cover image. Please check your connection and try again.'
      });
    }

    console.log(`[Image Upload] Success: url=${finalUrl}, storage=${storageType}`);

    return res.status(201).json({
      url: finalUrl,
      fileId,
      path: storagePath,
      storage: storageType,
      message: 'Cover image uploaded successfully.',
    });
  } catch (err) {
    console.error('Image upload unexpected error:', err);
    res.status(500).json({ error: 'An unexpected error occurred during image upload. Please try again.' });
  } finally {
    await safeUnlink(tempPath);
  }
});

module.exports = router;

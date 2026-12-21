/**
 * Fix book SEO titles so books are indexed as "Book name, then Author".
 *
 * Clears stored custom seo_title values that would override the auto-generated
 * "<Book name> by <Author> — eBook & PDF | M-PESA Kenya" title because they are
 * author-first, missing the book name, or paragraph-length.
 * Paragraph-length titles are moved into seo_description when that field is empty.
 *
 * Usage:
 *   node scripts/fix-book-seo-titles.js           # dry run (no writes)
 *   node scripts/fix-book-seo-titles.js --apply   # write changes (backup JSON saved first)
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const { isValidCustomSeoTitle, buildBookSeoTitle } = require('../utils/seo');

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

async function main() {
  const books = await prisma.books.findMany({
    select: { id: true, title: true, author: true, price: true, seo_title: true, seo_description: true },
  });

  const changes = [];
  for (const b of books) {
    const seoTitle = String(b.seo_title || '').trim();
    if (!seoTitle) continue;
    if (isValidCustomSeoTitle(seoTitle, { title: b.title, author: b.author })) continue;

    const seoDescription = String(b.seo_description || '').trim();
    const moveToDescription = !seoDescription && seoTitle.length > 70;
    changes.push({
      id: b.id,
      title: b.title,
      author: b.author,
      before: { seo_title: b.seo_title, seo_description: b.seo_description },
      after: {
        seo_title: '',
        seo_description: moveToDescription ? seoTitle : b.seo_description,
      },
      newIndexedTitle: buildBookSeoTitle({ title: b.title, author: b.author }, Number(b.price) || 0),
    });
  }

  console.log(`Scanned ${books.length} books; ${changes.length} SEO titles need fixing.`);
  for (const c of changes) {
    console.log(`- ${c.title}\n    old: ${String(c.before.seo_title).slice(0, 90)}\n    new: ${c.newIndexedTitle}`);
  }

  if (!APPLY) {
    console.log('\nDry run only. Re-run with --apply to save changes.');
    return;
  }
  if (changes.length === 0) return;

  const backupPath = path.resolve(__dirname, `seo-title-backup-${Date.now()}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(changes, null, 2));
  console.log(`\nBackup written to ${backupPath}`);

  for (const c of changes) {
    await prisma.books.update({ where: { id: c.id }, data: c.after });
  }
  console.log(`Applied ${changes.length} fixes.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

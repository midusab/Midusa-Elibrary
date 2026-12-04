const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  console.log('Creating bundles and bundle_books tables...');

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.bundles (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title            TEXT NOT NULL,
      description      TEXT DEFAULT '',
      category         TEXT DEFAULT '',
      bundle_price     INT NOT NULL DEFAULT 150,
      discount_percent INT NOT NULL DEFAULT 25,
      is_active        BOOLEAN NOT NULL DEFAULT true,
      featured         BOOLEAN NOT NULL DEFAULT false,
      created_at       TIMESTAMPTZ DEFAULT NOW(),
      updated_at       TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_bundles_active ON public.bundles(is_active)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.bundle_books (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      bundle_id  UUID NOT NULL REFERENCES public.bundles(id) ON DELETE CASCADE,
      book_id    UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT uq_bundle_book UNIQUE (bundle_id, book_id)
    )
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_bundle_books_bundle_id ON public.bundle_books(bundle_id)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_bundle_books_book_id ON public.bundle_books(book_id)
  `);

  console.log('bundles and bundle_books tables verified successfully!');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('Migration error:', e.message);
  process.exit(1);
});

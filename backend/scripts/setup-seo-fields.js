const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const { slugify } = require('../utils/seo');

const prisma = new PrismaClient();

const DEFAULT_CATEGORY_DESCRIPTIONS = {
  finance: 'Build lasting wealth with practical personal finance, investing, entrepreneurship, and money management eBooks available for instant M-PESA download.',
  psychology: 'Understand human behavior, mindset, emotional intelligence, and cognitive habits through bestselling psychology eBooks.',
  'self improvement': 'Accelerate personal growth, productivity, discipline, and daily habits with top-rated self-improvement digital books.',
  'healthy living': 'Practical guides on nutrition, longevity, mental clarity, sleep, and sustainable everyday wellness.',
  spirituality: 'Deepen inner peace, mindfulness, faith, and purpose with timeless spiritual eBooks.',
  philosophy: 'Explore timeless wisdom on resilience, meaning, stoicism, and clear thinking.',
  leadership: 'Develop high-impact leadership, communication, team management, and decision-making skills.',
  novels: 'Engaging fiction and literary storytelling crafted for immersive digital reading.',
  education: 'Structured study guides, career skills, and foundational learning resources.',
  computing: 'Practical guides covering software engineering, programming, technology, and digital systems.',
  'midusa articles': 'Original essays, reflections, and curated long-form articles published by MidusaElibrary.',
};

async function main() {
  console.log('Adding SEO columns to books and categories tables...');

  await prisma.$executeRawUnsafe(`
    ALTER TABLE public.books
      ADD COLUMN IF NOT EXISTS slug TEXT,
      ADD COLUMN IF NOT EXISTS isbn TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS seo_title TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS seo_description TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true
  `);

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_books_slug ON public.books(slug) WHERE slug IS NOT NULL
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_books_published ON public.books(is_published)
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE public.categories
      ADD COLUMN IF NOT EXISTS slug TEXT,
      ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS seo_title TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS seo_description TEXT DEFAULT ''
  `);

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_slug ON public.categories(slug) WHERE slug IS NOT NULL
  `);

  // Backfill unique slugs for all existing books
  const allBooks = await prisma.books.findMany({
    select: { id: true, title: true, slug: true },
    orderBy: { created_at: 'asc' },
  });

  const usedBookSlugs = new Set(
    allBooks.filter((b) => b.slug && b.slug.trim()).map((b) => b.slug.trim())
  );

  let bookUpdatedCount = 0;
  for (const b of allBooks) {
    if (b.slug && b.slug.trim()) continue;
    const base = slugify(b.title);
    let candidate = base;
    let counter = 2;
    while (usedBookSlugs.has(candidate)) {
      candidate = `${base}-${counter}`;
      counter += 1;
    }
    usedBookSlugs.add(candidate);

    await prisma.books.update({
      where: { id: b.id },
      data: { slug: candidate },
    });
    bookUpdatedCount += 1;
  }

  // Backfill slugs & descriptions for all categories
  const allCategories = await prisma.categories.findMany({
    select: { id: true, name: true, slug: true, description: true },
    orderBy: { name: 'asc' },
  });

  const usedCatSlugs = new Set(
    allCategories.filter((c) => c.slug && c.slug.trim()).map((c) => c.slug.trim())
  );

  let catUpdatedCount = 0;
  for (const c of allCategories) {
    const needsSlug = !c.slug || !c.slug.trim();
    const needsDesc = !c.description || !c.description.trim();
    if (!needsSlug && !needsDesc) continue;

    let nextSlug = c.slug;
    if (needsSlug) {
      const base = slugify(c.name, 60);
      let candidate = base;
      let counter = 2;
      while (usedCatSlugs.has(candidate)) {
        candidate = `${base}-${counter}`;
        counter += 1;
      }
      usedCatSlugs.add(candidate);
      nextSlug = candidate;
    }

    const defaultDesc = DEFAULT_CATEGORY_DESCRIPTIONS[c.name.toLowerCase().trim()]
      || `Discover curated ${c.name} eBooks at MidusaElibrary. Instant digital download in Kenya with automated M-PESA checkout.`;

    await prisma.categories.update({
      where: { id: c.id },
      data: {
        ...(needsSlug ? { slug: nextSlug } : {}),
        ...(needsDesc ? { description: defaultDesc } : {}),
      },
    });
    catUpdatedCount += 1;
  }

  console.log(`SEO migration complete: ${bookUpdatedCount} books slugged (${allBooks.length} total), ${catUpdatedCount} categories updated (${allCategories.length} total).`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('SEO migration failed:', err);
  process.exit(1);
});

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function ensureSiteVisitColumns() {
  await prisma.$executeRawUnsafe(`
    ALTER TABLE public.site_visits
      ADD COLUMN IF NOT EXISTS ip_address TEXT,
      ADD COLUMN IF NOT EXISTS location TEXT,
      ADD COLUMN IF NOT EXISTS country TEXT,
      ADD COLUMN IF NOT EXISTS country_code TEXT,
      ADD COLUMN IF NOT EXISTS region TEXT,
      ADD COLUMN IF NOT EXISTS city TEXT,
      ADD COLUMN IF NOT EXISTS device_type TEXT,
      ADD COLUMN IF NOT EXISTS browser TEXT,
      ADD COLUMN IF NOT EXISTS os TEXT,
      ADD COLUMN IF NOT EXISTS user_agent TEXT,
      ADD COLUMN IF NOT EXISTS account_name TEXT,
      ADD COLUMN IF NOT EXISTS account_email TEXT
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_site_visits_ip ON public.site_visits(ip_address)
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_site_visits_user_id ON public.site_visits(user_id)
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_site_visits_country_code ON public.site_visits(country_code)
  `);
}

if (require.main === module) {
  ensureSiteVisitColumns()
    .then(() => {
      console.log('site_visits tracking columns and indexes are ready.');
      return prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Failed to update site_visits table:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}

module.exports = { ensureSiteVisitColumns };

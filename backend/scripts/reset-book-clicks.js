const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const { prisma, supabase } = require('../config/database');
const { delCachePattern } = require('../config/redis');

async function resetBookClicks() {
  console.log('🔄 Starting book clicks reset...');
  try {
    // 1. Reset clicks_count on all books to 0
    const updateResult = await prisma.books.updateMany({
      data: { clicks_count: 0 }
    });
    console.log(`✅ Reset clicks_count to 0 on ${updateResult.count} books.`);

    // 2. Clear all records from book_clicks table
    try {
      const deleteResult = await prisma.book_clicks.deleteMany({});
      console.log(`✅ Cleared ${deleteResult.count} raw book click events.`);
    } catch (clickErr) {
      console.warn('Notice clearing book_clicks via Prisma:', clickErr.message);
      if (supabase) {
        await supabase.from('book_clicks').delete().neq('id', '00000000-0000-0000-0000-000000000000');
        console.log('✅ Cleared book_clicks via Supabase client fallback.');
      }
    }

    // 3. Clear Redis cache so fresh data is served immediately
    try {
      await delCachePattern('books:*');
      console.log('✅ Invalidation of Redis books:* cache complete.');
    } catch (redisErr) {
      console.warn('Redis cache notice:', redisErr.message);
    }

    console.log('🎉 Book clicks data has been completely reset.');
  } catch (err) {
    console.error('❌ Error resetting book clicks:', err);
    process.exitCode = 1;
  } finally {
    try {
      await prisma.$disconnect();
    } catch (dErr) {}
    process.exit(process.exitCode || 0);
  }
}

resetBookClicks();

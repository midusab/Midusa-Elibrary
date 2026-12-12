/**
 * Database Gateway (TypeScript)
 * Direct access to Postgres database containing all books, users, and orders.
 */
import dns from 'dns';
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export const db = prisma;

let supabaseClient: SupabaseClient | null = null;
try {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    supabaseClient = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: { persistSession: false, autoRefreshToken: false },
      }
    );
  }
} catch (err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  console.warn('Supabase client notice:', msg);
}

export const supabase = supabaseClient;

prisma
  .$connect()
  .then(() => {
    console.log('✅ Connected to Postgres database successfully (Real-time DB online)');
  })
  .catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('⚠️ Database connection warning:', msg);
  });

export default { prisma, db, supabase };

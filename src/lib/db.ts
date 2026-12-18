import pg from 'pg';

// Pooled DATABASE_URL (Neon pooler) — right for a long-running Node server.
// The pool is reused across requests.
const globalForPool = globalThis as unknown as { __pgPool?: pg.Pool };

export const pool: pg.Pool =
  globalForPool.__pgPool ??
  (globalForPool.__pgPool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
  }));

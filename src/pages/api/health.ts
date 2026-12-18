import type { APIRoute } from 'astro';
import { pool } from '../../lib/db';
import { files } from '../../lib/storage';

export const prerender = false;

// Round-trips both Neon services: Postgres (SELECT) and Object Storage (put/get/delete).
export const GET: APIRoute = async () => {
  const result: Record<string, unknown> = {};

  try {
    const { rows } = await pool.query('select now() as now, current_database() as db');
    result.postgres = { ok: true, ...rows[0] };
  } catch (e) {
    result.postgres = { ok: false, error: String(e) };
  }

  try {
    const key = `healthcheck/${Date.now()}.txt`;
    const body = 'hello from bible-study';
    await files.upload(key, body, { contentType: 'text/plain' });
    const file = await files.download(key);
    const text = await file.text();
    await files.delete(key);
    result.storage = { ok: text === body, key };
  } catch (e) {
    result.storage = { ok: false, error: String(e) };
  }

  const ok = (result.postgres as any).ok && (result.storage as any).ok;
  return new Response(JSON.stringify(result, null, 2), {
    status: ok ? 200 : 500,
    headers: { 'content-type': 'application/json' },
  });
};

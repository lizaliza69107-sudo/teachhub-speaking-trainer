/**
 * Shared SQL helper: Postgres when DATABASE_URL is set, else local PGlite.
 * Balance changes must use withTransaction so the row lock lasts for the write.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';

const cache = globalThis;

function queryOn(target) {
  return async (text, params = []) => (await target.query(text, params)).rows;
}

export async function sql(text, params = []) {
  if (databaseUrl !== '') {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return queryOn(cache.dbPool)(text, params);
  }
  const db = await localDb();
  return queryOn(db)(text, params);
}

async function localDb() {
  cache.dbLocal ??= startLocal().catch((error) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal() {
  const memory = process.env.NODE_ENV === 'production' || process.env.TEACHHUB_DB === 'memory';
  const db = new PGlite(memory ? undefined : path.join(root, '.pglite'));
  try {
    await db.exec(
      'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
    );
    const done = new Set(
      (await db.query('select name from schema_migrations')).rows.map((r) => r.name),
    );
    const migrationsDir = path.join(root, 'migrations');
    const files = (await readdir(migrationsDir).catch(() => []))
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(path.join(migrationsDir, file), 'utf8');
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query('insert into schema_migrations (name) values ($1)', [file]);
      });
      console.log(`[db] applied ${file}`);
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

/**
 * Run fn(txSql) inside one transaction.
 * txSql matches sql(text, params) and uses the locked connection.
 */
export async function withTransaction(fn) {
  if (databaseUrl !== '') {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await cache.dbPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(queryOn(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  const db = await localDb();
  return db.transaction(async (tx) => fn(queryOn(tx)));
}

export async function ensureDb() {
  await sql('select 1 as ok');
}

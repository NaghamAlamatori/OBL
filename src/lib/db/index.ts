import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
} from "mysql2/promise";
import { runMigrations } from "@/lib/db/schema";
import { seedInitialSalonDataIfEmpty } from "@/lib/db/seed";

export interface DbClient {
  readonly dialect: "mysql" | "sqlite";
  get<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T | null>;
  all<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
}

const globalForDb = globalThis as unknown as {
  __oliverDbClient?: DbClient;
  __oliverDbPromise?: Promise<DbClient>;
  __oliverDbKey?: string;
  __oliverSqliteRaw?: DatabaseSync;
  __oliverMysqlPool?: Pool;
};

export function resolveDatabasePath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
  }
  return path.join(process.cwd(), "data", "oliver-beauty-lounge.db");
}

function normalizeParams(params: unknown[] = []): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

/**
 * Node's built-in SQLite returns null-prototype objects.
 * Convert to plain objects so serialization works cleanly.
 */
export function toPlainRow<T extends Record<string, unknown>>(
  row: unknown
): T | null {
  if (!row || typeof row !== "object") return null;
  return { ...(row as T) };
}

export function toPlainRows<T extends Record<string, unknown>>(
  rows: unknown[]
): T[] {
  return rows.map((row) => ({ ...(row as T) }));
}

function createSqliteClient(db: DatabaseSync): DbClient {
  return {
    dialect: "sqlite",
    async get<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const row = db
        .prepare(sql)
        .get(...(normalizeParams(params) as SQLInputValue[]));
      return toPlainRow<T>(row);
    },
    async all<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const rows = db
        .prepare(sql)
        .all(...(normalizeParams(params) as SQLInputValue[]));
      return toPlainRows<T>(rows);
    },
    async run(
      sql: string,
      params: unknown[] = []
    ): Promise<{ changes: number }> {
      const res = db
        .prepare(sql)
        .run(...(normalizeParams(params) as SQLInputValue[]));
      return { changes: Number(res.changes ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },
  };
}

function createMysqlClient(executor: Pool | PoolConnection): DbClient {
  return {
    dialect: "mysql",
    async get<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const [rows] = await executor.query(sql, normalizeParams(params));
      if (!Array.isArray(rows) || rows.length === 0) return null;
      return toPlainRow<T>(rows[0]);
    },
    async all<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const [rows] = await executor.query(sql, normalizeParams(params));
      if (!Array.isArray(rows)) return [];
      return toPlainRows<T>(rows);
    },
    async run(
      sql: string,
      params: unknown[] = []
    ): Promise<{ changes: number }> {
      const [result] = await executor.query<ResultSetHeader>(
        sql,
        normalizeParams(params)
      );
      return { changes: Number(result?.affectedRows ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      await executor.query(sql);
    },
  };
}

async function initializeMysql(databaseUrl: string): Promise<DbClient> {
  const pool = mysql.createPool(databaseUrl);
  globalForDb.__oliverMysqlPool = pool;
  const client = createMysqlClient(pool);
  await runMigrations(client);
  if (process.env.OLIVER_SKIP_AUTO_SEED !== "1") {
    await seedInitialSalonDataIfEmpty(client);
  }
  return client;
}

async function initializeSqlite(dbPath: string): Promise<DbClient> {
  const { DatabaseSync } = await import("node:sqlite");
  if (dbPath !== ":memory:") {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA synchronous = NORMAL;
  `);

  globalForDb.__oliverSqliteRaw = db;
  const client = createSqliteClient(db);
  await runMigrations(client);
  if (process.env.OLIVER_SKIP_AUTO_SEED !== "1") {
    await seedInitialSalonDataIfEmpty(client);
  }
  return client;
}

export async function getDb(): Promise<DbClient> {
  if (typeof window !== "undefined") {
    throw new Error("لا يمكن الوصول إلى قاعدة البيانات من المتصفح مباشرة.");
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  const targetKey = databaseUrl
    ? `mysql:${databaseUrl}`
    : `sqlite:${resolveDatabasePath()}`;

  if (globalForDb.__oliverDbClient && globalForDb.__oliverDbKey === targetKey) {
    return globalForDb.__oliverDbClient;
  }

  if (globalForDb.__oliverDbPromise && globalForDb.__oliverDbKey === targetKey) {
    return globalForDb.__oliverDbPromise;
  }

  await resetDbForTesting();

  globalForDb.__oliverDbKey = targetKey;
  globalForDb.__oliverDbPromise = (
    databaseUrl
      ? initializeMysql(databaseUrl)
      : initializeSqlite(resolveDatabasePath())
  ).then((client) => {
    globalForDb.__oliverDbClient = client;
    return client;
  });

  return globalForDb.__oliverDbPromise;
}

export async function resetDbForTesting(): Promise<void> {
  if (globalForDb.__oliverSqliteRaw) {
    try {
      globalForDb.__oliverSqliteRaw.close();
    } catch {
      // Ignore close errors
    }
    globalForDb.__oliverSqliteRaw = undefined;
  }
  if (globalForDb.__oliverMysqlPool) {
    try {
      await globalForDb.__oliverMysqlPool.end();
    } catch {
      // Ignore close errors
    }
    globalForDb.__oliverMysqlPool = undefined;
  }
  globalForDb.__oliverDbClient = undefined;
  globalForDb.__oliverDbPromise = undefined;
  globalForDb.__oliverDbKey = undefined;
}

export async function withTransaction<T>(
  fn: (db: DbClient) => Promise<T>
): Promise<T> {
  const client = await getDb();

  if (client.dialect === "mysql" && globalForDb.__oliverMysqlPool) {
    const conn = await globalForDb.__oliverMysqlPool.getConnection();
    await conn.beginTransaction();
    try {
      const txClient = createMysqlClient(conn);
      const result = await fn(txClient);
      await conn.commit();
      return result;
    } catch (error) {
      try {
        await conn.rollback();
      } catch {
        // Ignore rollback failure
      }
      throw error;
    } finally {
      conn.release();
    }
  }

  await client.exec("BEGIN IMMEDIATE;");
  try {
    const result = await fn(client);
    await client.exec("COMMIT;");
    return result;
  } catch (error) {
    try {
      await client.exec("ROLLBACK;");
    } catch {
      // Ignore rollback failure if already rolled back
    }
    throw error;
  }
}

export async function isDatabaseReady(): Promise<boolean> {
  try {
    const db = await getDb();
    const row = await db.get<{ ok?: number }>(
      "SELECT 1 AS ok FROM salon_settings WHERE id = 1"
    );
    return Number(row?.ok) === 1;
  } catch {
    return false;
  }
}

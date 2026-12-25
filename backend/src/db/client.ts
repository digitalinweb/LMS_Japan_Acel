import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import path from 'path';
import { Pool, PoolClient, QueryResultRow } from 'pg';

export interface DbQueryResult<T extends QueryResultRow = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbQueryable {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<DbQueryResult<T>>;
}

export interface Database extends DbQueryable {
  kind: 'pg' | 'pglite';
  exec(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function wrapPgClient(client: PoolClient): DbQueryable {
  return {
    async query<T extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]) {
      const result = await client.query<T>(sql, params);
      return {
        rows: result.rows,
        rowCount: result.rowCount ?? result.rows.length,
      };
    },
  };
}

export async function createDatabase(databaseUrl: string): Promise<Database> {
  if (databaseUrl.startsWith('pglite://')) {
    const target = databaseUrl.slice('pglite://'.length);
    let pglite: PGlite;

    if (!target || target === 'memory') {
      pglite = new PGlite();
    } else {
      const resolvedDir = path.resolve(process.cwd(), target);
      fs.mkdirSync(resolvedDir, { recursive: true });
      pglite = new PGlite(resolvedDir);
    }

    await pglite.waitReady;

    const queryImpl = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params?: unknown[],
    ): Promise<DbQueryResult<T>> => {
      const result = await pglite.query<T>(sql, params);
      return {
        rows: result.rows,
        rowCount: result.affectedRows ?? result.rows.length,
      };
    };

    return {
      kind: 'pglite',
      query: queryImpl,
      async exec(sql: string) {
        await pglite.exec(sql);
      },
      async withTransaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T> {
        return pglite.transaction(async (tx) => {
          const wrapped: DbQueryable = {
            async query<R extends QueryResultRow = Record<string, unknown>>(
              sql: string,
              params?: unknown[],
            ) {
              const result = await tx.query<R>(sql, params);
              return {
                rows: result.rows,
                rowCount: result.affectedRows ?? result.rows.length,
              };
            },
          };
          return fn(wrapped);
        });
      },
      async close() {
        await pglite.close();
      },
    };
  }

  const pool = new Pool({ connectionString: databaseUrl });

  return {
    kind: 'pg',
    async query<T extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]) {
      const result = await pool.query<T>(sql, params);
      return {
        rows: result.rows,
        rowCount: result.rowCount ?? result.rows.length,
      };
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async withTransaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const value = await fn(wrapPgClient(client));
        await client.query('COMMIT');
        return value;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

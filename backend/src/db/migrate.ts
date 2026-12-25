import fs from 'fs';
import path from 'path';
import { Database } from './client';

export async function runMigrations(db: Database): Promise<void> {
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  await db.exec(schemaSql);
}

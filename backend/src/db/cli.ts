import { loadConfig } from '../config/env';
import { createDatabase } from './client';
import { runMigrations } from './migrate';
import { runSeed } from './seed';

async function main() {
  const command = process.argv[2] || 'setup';
  const config = loadConfig();
  const db = await createDatabase(config.databaseUrl);

  try {
    if (command === 'migrate') {
      await runMigrations(db);
      console.log('[DB] Migrasi skema selesai.');
    } else if (command === 'seed') {
      await runSeed(db);
      console.log('[DB] Seed data awal selesai.');
    } else if (command === 'setup') {
      await runMigrations(db);
      await runSeed(db);
      console.log('[DB] Migrasi + seed data awal selesai.');
    } else {
      throw new Error(`Perintah tidak dikenal: ${command}. Gunakan migrate | seed | setup.`);
    }
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('[DB] Gagal:', err);
  process.exit(1);
});

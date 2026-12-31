import { loadConfig } from '../config/env';
import { createDatabase } from './client';
import { runMigrations } from './migrate';
import { runSeed } from './seed';
import { runSeedSamplePdfs } from './seedPdfs';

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
      const pdfRes = await runSeedSamplePdfs(db);
      console.log(
        `[DB] Seed data awal selesai. (PDF sampel: Gakka=${pdfRes.gakkaCount}, Jitsugi=${pdfRes.jitsugiCount}, inserted=${pdfRes.insertedCount}, skipped=${pdfRes.skippedCount})`,
      );
    } else if (command === 'seed-pdfs') {
      const pdfRes = await runSeedSamplePdfs(db);
      console.log(
        `[DB] Seed PDF sampel selesai: Gakka=${pdfRes.gakkaCount}, Jitsugi=${pdfRes.jitsugiCount}, inserted=${pdfRes.insertedCount}, skipped=${pdfRes.skippedCount}.`,
      );
    } else if (command === 'setup') {
      await runMigrations(db);
      await runSeed(db);
      const pdfRes = await runSeedSamplePdfs(db);
      console.log(
        `[DB] Migrasi + seed data awal selesai. (PDF sampel: Gakka=${pdfRes.gakkaCount}, Jitsugi=${pdfRes.jitsugiCount}, inserted=${pdfRes.insertedCount}, skipped=${pdfRes.skippedCount})`,
      );
    } else {
      throw new Error(`Perintah tidak dikenal: ${command}. Gunakan migrate | seed | seed-pdfs | setup.`);
    }
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('[DB] Gagal:', err);
  process.exit(1);
});

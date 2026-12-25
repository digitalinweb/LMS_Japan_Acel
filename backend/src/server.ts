import { createApp } from './app';
import { loadConfig } from './config/env';
import { createDatabase } from './db/client';

async function bootstrap() {
  const config = loadConfig();
  const db = await createDatabase(config.databaseUrl);
  const app = createApp(db, config);

  const server = app.listen(config.port, () => {
    console.log(`[API] LMS Acel Chanel Backend berjalan di http://localhost:${config.port}`);
    console.log(`[API] Swagger UI: http://localhost:${config.port}/api/docs`);
    console.log(`[API] Database mode: ${db.kind}`);
  });

  const shutdown = async () => {
    console.log('\n[API] Menutup server...');
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[API] Gagal menjalankan server:', err);
  process.exit(1);
});

import fs from 'fs';
import path from 'path';
import { Database } from './client';
import { parseBulkQuestionsFile } from '../services/questionImport.service';

export interface SamplePdfSeedResult {
  gakkaCount: number;
  jitsugiCount: number;
  insertedCount: number;
  skippedCount: number;
}

const SAMPLE_PDF_SOURCES = [
  {
    filename: 'GAKKA_260706_083817.pdf',
    sourceLabel: 'Gakka (学科)',
    key: 'gakka' as const,
  },
  {
    filename: 'JITSUGI_260706_083808.pdf',
    sourceLabel: 'Jitsugi (実技)',
    key: 'jitsugi' as const,
  },
];

export async function runSeedSamplePdfs(
  db: Database,
  options: { pdfDir?: string } = {},
): Promise<SamplePdfSeedResult> {
  const pdfDir = options.pdfDir ?? path.resolve(__dirname, '../../../');

  const modRes = await db.query<{ id: number }>(
    `SELECT id FROM modules WHERE slug = $1`,
    ['tg2-kenchiku'],
  );
  if (modRes.rows.length === 0) {
    throw new Error('Modul tg2-kenchiku belum tersedia. Jalankan db:seed terlebih dahulu.');
  }
  const moduleId = modRes.rows[0].id;

  const existingRes = await db.query<{ text: string }>(
    `SELECT text FROM questions WHERE module_id = $1`,
    [moduleId],
  );
  const existingTexts = new Set(existingRes.rows.map((r) => r.text));

  let gakkaCount = 0;
  let jitsugiCount = 0;
  let insertedCount = 0;
  let skippedCount = 0;

  await db.withTransaction(async (tx) => {
    for (const source of SAMPLE_PDF_SOURCES) {
      const filePath = path.join(pdfDir, source.filename);
      if (!fs.existsSync(filePath)) {
        console.log(`[DB] Skip ${source.filename} (file tidak ditemukan di ${pdfDir}).`);
        continue;
      }

      const buffer = fs.readFileSync(filePath);
      const { questions } = await parseBulkQuestionsFile(source.filename, buffer, {
        sourceLabel: source.sourceLabel,
        defaultCorrectOption: 'A',
        strictAnswerKey: false,
      });

      if (source.key === 'gakka') gakkaCount = questions.length;
      if (source.key === 'jitsugi') jitsugiCount = questions.length;

      for (const q of questions) {
        if (existingTexts.has(q.text)) {
          skippedCount++;
          continue;
        }

        const inserted = await tx.query<{ id: number }>(
          `INSERT INTO questions (module_id, text, image_url, explanation)
           VALUES ($1, $2, $3, $4)
           RETURNING id`,
          [moduleId, q.text, q.image_url, q.explanation],
        );
        const qId = inserted.rows[0].id;
        for (let i = 0; i < 4; i++) {
          await tx.query(
            `INSERT INTO options (question_id, text, is_correct, sort_order)
             VALUES ($1, $2, $3, $4)`,
            [qId, q.options[i], i === q.correctIndex, i + 1],
          );
        }

        existingTexts.add(q.text);
        insertedCount++;
      }
    }
  });

  return { gakkaCount, jitsugiCount, insertedCount, skippedCount };
}

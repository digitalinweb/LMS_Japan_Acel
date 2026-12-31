import ExcelJS from 'exceljs';
import mammoth from 'mammoth';
import path from 'path';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { AppError } from '../utils/errors';

export type AnswerLetter = 'A' | 'B' | 'C' | 'D';
export type BulkImportFileType = 'xlsx' | 'docx' | 'pdf';

export interface ParsedImportQuestion {
  text: string;
  image_url: string | null;
  options: [string, string, string, string];
  correctIndex: number;
  hasExplicitKey: boolean;
  explanation: string;
  chapter?: string | null;
  number?: number;
}

export interface ParseImportOptions {
  sourceLabel?: string;
  defaultCorrectOption?: AnswerLetter;
  strictAnswerKey?: boolean;
}

const LETTER_TO_INDEX: Record<AnswerLetter, number> = { A: 0, B: 1, C: 2, D: 3 };

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text.trim();
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('').trim();
    }
    if ('result' in value && value.result !== undefined) return String(value.result).trim();
  }
  return '';
}

function normalizeMultilineText(lines: string[]): string {
  return lines
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

export async function parseQuestionsFromXlsx(buffer: Buffer): Promise<ParsedImportQuestion[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new AppError(400, 'INVALID_FILE', 'Workbook Excel kosong.');
  }

  const headerRow = sheet.getRow(1);
  const headers = new Map<string, number>();
  headerRow.eachCell((cell, colNumber) => {
    const key = cellToString(cell.value).toLowerCase();
    if (key) headers.set(key, colNumber);
  });

  const requiredHeaders = [
    'text',
    'option_a',
    'option_b',
    'option_c',
    'option_d',
    'correct_option',
  ];
  const missingHeaders = requiredHeaders.filter((h) => !headers.has(h));
  if (missingHeaders.length > 0) {
    throw new AppError(
      422,
      'IMPORT_VALIDATION_ERROR',
      `Kolom wajib tidak ditemukan: ${missingHeaders.join(', ')}`,
      { missing_headers: missingHeaders },
    );
  }

  const parsedRows: ParsedImportQuestion[] = [];
  const rowErrors: Array<{ row: number; message: string }> = [];

  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const text = cellToString(row.getCell(headers.get('text')!).value);
    const optA = cellToString(row.getCell(headers.get('option_a')!).value);
    const optB = cellToString(row.getCell(headers.get('option_b')!).value);
    const optC = cellToString(row.getCell(headers.get('option_c')!).value);
    const optD = cellToString(row.getCell(headers.get('option_d')!).value);
    const correctRaw = cellToString(row.getCell(headers.get('correct_option')!).value).toUpperCase();
    const imageUrl = headers.has('image_url')
      ? cellToString(row.getCell(headers.get('image_url')!).value)
      : '';
    const explanation = headers.has('explanation')
      ? cellToString(row.getCell(headers.get('explanation')!).value)
      : '';

    if (!text && !optA && !optB && !optC && !optD && !correctRaw) {
      continue;
    }

    if (!text) {
      rowErrors.push({ row: r, message: 'Kolom text tidak boleh kosong.' });
      continue;
    }
    if (!optA || !optB || !optC || !optD) {
      rowErrors.push({ row: r, message: 'Keempat opsi (option_a s.d. option_d) wajib diisi.' });
      continue;
    }
    if (!(correctRaw in LETTER_TO_INDEX)) {
      rowErrors.push({
        row: r,
        message: `Kolom correct_option harus A, B, C, atau D (diterima: "${correctRaw}").`,
      });
      continue;
    }

    parsedRows.push({
      text,
      image_url: imageUrl || null,
      options: [optA, optB, optC, optD],
      correctIndex: LETTER_TO_INDEX[correctRaw as AnswerLetter],
      hasExplicitKey: true,
      explanation,
    });
  }

  if (rowErrors.length > 0) {
    throw new AppError(
      422,
      'IMPORT_VALIDATION_ERROR',
      `Terdapat ${rowErrors.length} baris tidak valid. Tidak ada data yang diimpor.`,
      { errors: rowErrors },
    );
  }

  if (parsedRows.length === 0) {
    throw new AppError(400, 'INVALID_FILE', 'Tidak ada baris soal untuk diimpor.');
  }

  return parsedRows;
}

export async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value ?? '';
}

export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  // Pass a pure Uint8Array backed by an isolated ArrayBuffer because pdf-parse's bundled pdf.js
  // mishandles Node Buffer instances and pooled slabs on small PDFs.
  const isolated = new Uint8Array(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  );
  const result = await pdfParse(isolated);
  return result.text ?? '';
}

type BlockSection = 'question' | AnswerLetter | 'explanation';

interface DraftQuestionBlock {
  chapter: string | null;
  number: number;
  questionLines: string[];
  optionLines: Record<AnswerLetter, string[]>;
  currentSection: BlockSection;
  explicitKey: AnswerLetter | null;
  explanationLines: string[];
  imageUrl: string | null;
}

const NOISE_BANNER_RE = /^(Gakka\s*\(学科\)|Jitsugi\s*\(実技\)|Soal\s+Bidang\s+.+)$/i;
const STANDALONE_PAGE_NUM_RE = /^\d{1,3}$/;
const CHAPTER_RE = /^BAB\s*(\d+)\b(.*)$/i;
const ANSWER_KEY_RE = /^(?:Jawaban|Kunci(?:\s*Jawaban)?|Answer|正解|解答)\s*[:：=]\s*([A-Da-d])\b/i;
const EXPLANATION_RE = /^(?:Pembahasan|Penjelasan|Explanation|解説)\s*[:：]\s*(.*)$/i;
const IMAGE_URL_RE = /^(?:Gambar|Image(?:_url)?)\s*[:：]\s*(\S+)$/i;
const QUESTION_COLON_RE = /^(?:Soal\s*|No\.?\s*|Q\s*)?(\d{1,3})\s*[：:]\s*(.*)$/i;
const QUESTION_DOT_RE = /^(?:Soal\s*|No\.?\s*|Q\s*)?(\d{1,3})\s*[.)]\s+(.+)$/i;
const OPTION_STD_RE = /^(\*)?\s*([A-Da-d])\s*[.．、):：]\s*(.*)$/;
const OPTION_SPACE_RE = /^(\*)?\s*([A-D])\s+(.+)$/;
const TRAILING_CORRECT_RE = /\s*(?:\[(?:BENAR|KUNCI|CORRECT)\]|\((?:BENAR|KUNCI|CORRECT)\))\s*$/i;

function expectedOptionForSection(section: BlockSection): AnswerLetter | null {
  if (section === 'question') return 'A';
  if (section === 'A') return 'B';
  if (section === 'B') return 'C';
  if (section === 'C') return 'D';
  return null;
}

export function parseStructuredQuestionsFromText(
  rawText: string,
  options: ParseImportOptions = {},
): ParsedImportQuestion[] {
  const sourceLabel = options.sourceLabel?.trim() || '';
  const defaultCorrectOption: AnswerLetter = options.defaultCorrectOption ?? 'A';
  const strictAnswerKey = Boolean(options.strictAnswerKey);

  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\u00a0/g, ' ').trim());

  let currentChapter: string | null = null;
  let currentBlock: DraftQuestionBlock | null = null;
  const parsed: ParsedImportQuestion[] = [];
  const errors: Array<{ block: string; message: string }> = [];

  const formatLabel = (block: DraftQuestionBlock): string => {
    const parts: string[] = [];
    if (sourceLabel) parts.push(sourceLabel);
    if (block.chapter) parts.push(block.chapter);
    return parts.length > 0 ? `${parts.join(' - ')} #${block.number}` : `#${block.number}`;
  };

  const flushBlock = () => {
    if (!currentBlock) return;
    const block = currentBlock;
    currentBlock = null;

    const label = formatLabel(block);
    const questionBody = normalizeMultilineText(block.questionLines);
    const optA = normalizeMultilineText(block.optionLines.A);
    const optB = normalizeMultilineText(block.optionLines.B);
    const optC = normalizeMultilineText(block.optionLines.C);
    const optD = normalizeMultilineText(block.optionLines.D);
    const explanation = normalizeMultilineText(block.explanationLines);

    if (!questionBody) {
      errors.push({ block: label, message: 'Teks soal tidak boleh kosong.' });
      return;
    }

    const missingOpts: string[] = [];
    if (!optA) missingOpts.push('A');
    if (!optB) missingOpts.push('B');
    if (!optC) missingOpts.push('C');
    if (!optD) missingOpts.push('D');

    if (missingOpts.length > 0) {
      errors.push({
        block: label,
        message: `Opsi belum lengkap (kurang: ${missingOpts.join(', ')}).`,
      });
      return;
    }

    if (!block.explicitKey && strictAnswerKey) {
      errors.push({
        block: label,
        message: 'Kunci jawaban (Jawaban: A/B/C/D) tidak ditemukan.',
      });
      return;
    }

    const prefix = sourceLabel || block.chapter ? `[${label}] ` : '';
    const finalLetter: AnswerLetter = block.explicitKey ?? defaultCorrectOption;

    parsed.push({
      text: `${prefix}${questionBody}`,
      image_url: block.imageUrl,
      options: [optA, optB, optC, optD],
      correctIndex: LETTER_TO_INDEX[finalLetter],
      hasExplicitKey: block.explicitKey !== null,
      explanation,
      chapter: block.chapter,
      number: block.number,
    });
  };

  for (const line of lines) {
    if (!line) continue;
    if (NOISE_BANNER_RE.test(line)) continue;
    if (STANDALONE_PAGE_NUM_RE.test(line)) continue;

    // 1. Chapter header
    const chapterMatch = line.match(CHAPTER_RE);
    if (chapterMatch) {
      flushBlock();
      currentChapter = `BAB ${chapterMatch[1]}`;
      continue;
    }

    // 2. Answer key metadata line
    if (currentBlock) {
      const keyMatch = line.match(ANSWER_KEY_RE);
      if (keyMatch) {
        currentBlock.explicitKey = keyMatch[1].toUpperCase() as AnswerLetter;
        continue;
      }

      // 3. Explanation metadata line
      const expMatch = line.match(EXPLANATION_RE);
      if (expMatch) {
        currentBlock.currentSection = 'explanation';
        if (expMatch[1]?.trim()) {
          currentBlock.explanationLines.push(expMatch[1].trim());
        }
        continue;
      }

      // 4. Optional image URL line
      const imgMatch = line.match(IMAGE_URL_RE);
      if (imgMatch) {
        currentBlock.imageUrl = imgMatch[1].trim();
        continue;
      }
    }

    // 5. Question start
    const activeBlock: DraftQuestionBlock | null = currentBlock;
    const qColonMatch = line.match(QUESTION_COLON_RE);
    const canAllowDotQuestion: boolean =
      activeBlock === null ||
      activeBlock.currentSection === 'D' ||
      activeBlock.currentSection === 'explanation';
    const qDotMatch: RegExpMatchArray | null =
      !qColonMatch && canAllowDotQuestion ? line.match(QUESTION_DOT_RE) : null;

    if (qColonMatch || qDotMatch) {
      const match: RegExpMatchArray = (qColonMatch || qDotMatch)!;
      flushBlock();
      currentBlock = {
        chapter: currentChapter,
        number: Number(match[1]),
        questionLines: match[2]?.trim() ? [match[2].trim()] : [],
        optionLines: { A: [], B: [], C: [], D: [] },
        currentSection: 'question',
        explicitKey: null,
        explanationLines: [],
        imageUrl: null,
      };
      continue;
    }

    if (!activeBlock) {
      continue;
    }

    // 6. Option start (sequential A -> B -> C -> D)
    const expectedLetter = expectedOptionForSection(activeBlock.currentSection);
    if (expectedLetter) {
      const stdMatch = line.match(OPTION_STD_RE);
      let matchedLetter: AnswerLetter | null = null;
      let hasStar = false;
      let optText = '';

      if (stdMatch && stdMatch[2].toUpperCase() === expectedLetter) {
        matchedLetter = expectedLetter;
        hasStar = Boolean(stdMatch[1]);
        optText = stdMatch[3] ?? '';
      } else {
        const spaceMatch = line.match(OPTION_SPACE_RE);
        if (spaceMatch && spaceMatch[2] === expectedLetter) {
          matchedLetter = expectedLetter;
          hasStar = Boolean(spaceMatch[1]);
          optText = spaceMatch[3] ?? '';
        }
      }

      if (matchedLetter) {
        activeBlock.currentSection = matchedLetter;
        if (hasStar) {
          activeBlock.explicitKey = matchedLetter;
        }
        if (TRAILING_CORRECT_RE.test(optText)) {
          activeBlock.explicitKey = matchedLetter;
          optText = optText.replace(TRAILING_CORRECT_RE, '');
        }
        if (optText.trim()) {
          activeBlock.optionLines[matchedLetter].push(optText.trim());
        }
        continue;
      }
    }

    // 7. Continuation line
    if (activeBlock.currentSection === 'question') {
      activeBlock.questionLines.push(line);
    } else if (activeBlock.currentSection === 'explanation') {
      activeBlock.explanationLines.push(line);
    } else {
      activeBlock.optionLines[activeBlock.currentSection].push(line);
    }
  }

  flushBlock();

  if (errors.length > 0) {
    throw new AppError(
      422,
      'IMPORT_VALIDATION_ERROR',
      `Terdapat ${errors.length} soal tidak valid. Tidak ada data yang diimpor.`,
      { errors },
    );
  }

  if (parsed.length === 0) {
    throw new AppError(
      400,
      'INVALID_FILE',
      'Tidak ditemukan soal pilihan ganda yang valid di dalam file.',
    );
  }

  return parsed;
}

export function detectBulkFileType(filename: string): BulkImportFileType | null {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.xlsx') return 'xlsx';
  if (ext === '.docx') return 'docx';
  if (ext === '.pdf') return 'pdf';
  return null;
}

export async function parseBulkQuestionsFile(
  filename: string,
  buffer: Buffer,
  options: ParseImportOptions = {},
): Promise<{ fileType: BulkImportFileType; questions: ParsedImportQuestion[] }> {
  const fileType = detectBulkFileType(filename);
  if (!fileType) {
    throw new AppError(
      400,
      'INVALID_FILE',
      'Format file tidak didukung. Gunakan file .xlsx, .docx, atau .pdf.',
    );
  }

  if (fileType === 'xlsx') {
    const questions = await parseQuestionsFromXlsx(buffer);
    return { fileType, questions };
  }

  const rawText =
    fileType === 'docx' ? await extractTextFromDocx(buffer) : await extractTextFromPdf(buffer);
  const questions = parseStructuredQuestionsFromText(rawText, options);
  return { fileType, questions };
}

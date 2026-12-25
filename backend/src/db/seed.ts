import bcrypt from 'bcryptjs';
import { Database } from './client';

const HIRAGANA_DATA: Array<[string, string, string]> = [
  ['あ', 'a', 'a'], ['い', 'i', 'a'], ['う', 'u', 'a'], ['え', 'e', 'a'], ['お', 'o', 'a'],
  ['か', 'ka', 'ka'], ['き', 'ki', 'ka'], ['く', 'ku', 'ka'], ['け', 'ke', 'ka'], ['こ', 'ko', 'ka'],
  ['さ', 'sa', 'sa'], ['し', 'shi', 'sa'], ['す', 'su', 'sa'], ['せ', 'se', 'sa'], ['そ', 'so', 'sa'],
  ['た', 'ta', 'ta'], ['ち', 'chi', 'ta'], ['つ', 'tsu', 'ta'], ['て', 'te', 'ta'], ['と', 'to', 'ta'],
  ['な', 'na', 'na'], ['に', 'ni', 'na'], ['ぬ', 'nu', 'na'], ['ね', 'ne', 'na'], ['の', 'no', 'na'],
  ['は', 'ha', 'ha'], ['ひ', 'hi', 'ha'], ['ふ', 'fu', 'ha'], ['へ', 'he', 'ha'], ['ほ', 'ho', 'ha'],
  ['ま', 'ma', 'ma'], ['み', 'mi', 'ma'], ['む', 'mu', 'ma'], ['め', 'me', 'ma'], ['も', 'mo', 'ma'],
  ['や', 'ya', 'ya'], ['ゆ', 'yu', 'ya'], ['よ', 'yo', 'ya'],
  ['ら', 'ra', 'ra'], ['り', 'ri', 'ra'], ['る', 'ru', 'ra'], ['れ', 're', 'ra'], ['ろ', 'ro', 'ra'],
  ['わ', 'wa', 'wa'], ['を', 'wo', 'wa'], ['ん', 'n', 'n'],
];

const KATAKANA_DATA: Array<[string, string, string]> = [
  ['ア', 'a', 'a'], ['イ', 'i', 'a'], ['ウ', 'u', 'a'], ['エ', 'e', 'a'], ['オ', 'o', 'a'],
  ['カ', 'ka', 'ka'], ['キ', 'ki', 'ka'], ['ク', 'ku', 'ka'], ['ケ', 'ke', 'ka'], ['コ', 'ko', 'ka'],
  ['サ', 'sa', 'sa'], ['シ', 'shi', 'sa'], ['ス', 'su', 'sa'], ['セ', 'se', 'sa'], ['ソ', 'so', 'sa'],
  ['タ', 'ta', 'ta'], ['チ', 'chi', 'ta'], ['ツ', 'tsu', 'ta'], ['テ', 'te', 'ta'], ['ト', 'to', 'ta'],
  ['ナ', 'na', 'na'], ['ニ', 'ni', 'na'], ['ヌ', 'nu', 'na'], ['ネ', 'ne', 'na'], ['ノ', 'no', 'na'],
  ['ハ', 'ha', 'ha'], ['ヒ', 'hi', 'ha'], ['フ', 'fu', 'ha'], ['ヘ', 'he', 'ha'], ['ホ', 'ho', 'ha'],
  ['マ', 'ma', 'ma'], ['ミ', 'mi', 'ma'], ['ム', 'mu', 'ma'], ['メ', 'me', 'ma'], ['モ', 'mo', 'ma'],
  ['ヤ', 'ya', 'ya'], ['ユ', 'yu', 'ya'], ['ヨ', 'yo', 'ya'],
  ['ラ', 'ra', 'ra'], ['リ', 'ri', 'ra'], ['ル', 'ru', 'ra'], ['レ', 're', 'ra'], ['ロ', 'ro', 'ra'],
  ['ワ', 'wa', 'wa'], ['ヲ', 'wo', 'wa'], ['ン', 'n', 'n'],
];

const KENCHIKU_TERMS: Array<[string, string, string]> = [
  ['安全', 'あんぜん', 'Keselamatan'],
  ['足場', 'あしば', 'Perancah (scaffolding)'],
  ['型枠', 'かたわく', 'Bekisting cetakan beton'],
  ['鉄筋', 'てっきん', 'Tulangan besi beton'],
  ['基礎', 'きそ', 'Pondasi bangunan'],
  ['柱', 'はしら', 'Kolom / tiang struktur'],
  ['梁', 'はり', 'Balok struktur'],
  ['屋根', 'やね', 'Atap bangunan'],
  ['壁', 'かべ', 'Dinding'],
  ['床', 'ゆか', 'Lantai'],
  ['図面', 'ずめん', 'Gambar kerja / blueprint'],
  ['養生', 'ようじょう', 'Perawatan beton / proteksi area kerja'],
  ['点検', 'てんけん', 'Pemeriksaan / inspeksi'],
  ['保護具', 'ほごぐ', 'Alat pelindung diri (APD)'],
  ['安全帯', 'あんぜんたい', 'Sabuk pengaman kerja ketinggian'],
  ['ヘルメット', 'へるめっと', 'Helm keselamatan'],
  ['墨出し', 'すみだし', 'Penandaan garis ukur di lapangan'],
  ['左官', 'さかん', 'Pekerjaan plesteran'],
  ['塗装', 'とそう', 'Pekerjaan pengecatan'],
  ['防水', 'ぼうすい', 'Kedap air (waterproofing)'],
  ['内装', 'ないそう', 'Finishing interior'],
  ['外装', 'がいそう', 'Finishing eksterior'],
  ['断熱材', 'だんねつざい', 'Material insulasi panas'],
  ['施工管理', 'せこうかんり', 'Manajemen pelaksanaan konstruksi'],
  ['工程表', 'こうていひょう', 'Jadwal pelaksanaan proyek'],
  ['水平器', 'すいへいき', 'Waterpass (alat ukur kerataan)'],
  ['巻尺', 'まきじゃく', 'Meteran gulung'],
  ['コンクリート', 'こんくりーと', 'Beton'],
  ['合板', 'ごうはん', 'Kayu lapis (plywood)'],
  ['開口部', 'かいこうぶ', 'Bukaan (pintu / jendela / lubang lantai)'],
];

const DOBOKU_TERMS: Array<[string, string, string]> = [
  ['土木', 'どぼく', 'Teknik sipil'],
  ['掘削', 'くっさく', 'Penggalian tanah'],
  ['盛土', 'もりど', 'Timbunan tanah'],
  ['切土', 'きりど', 'Galian tebing / cut slope'],
  ['法面', 'のりめん', 'Lereng tanah buatan'],
  ['擁壁', 'ようへき', 'Dinding penahan tanah'],
  ['舗装', 'ほそう', 'Perkerasan jalan (aspal/beton)'],
  ['路盤', 'ろばん', 'Lapisan pondasi jalan'],
  ['排水溝', 'はいすいこう', 'Saluran drainase'],
  ['測量', 'そくりょう', 'Pengukuran / survei tanah'],
  ['地盤', 'じばん', 'Kondisi tanah dasar'],
  ['転圧', 'てんあつ', 'Pemadatan tanah'],
  ['重機', 'じゅうき', 'Alat berat'],
  ['バックホウ', 'ばっくほう', 'Ekskavator'],
  ['ダンプトラック', 'だんぷとらっく', 'Truk jungkit (dump truck)'],
  ['交通誘導', 'こうつうゆうどう', 'Pengaturan lalu lintas proyek'],
  ['埋戻し', 'うめもどし', 'Pengurukan kembali'],
  ['土留め', 'どどめ', 'Penahan dinding galian (shoring)'],
  ['橋梁', 'きょうりょう', 'Jembatan'],
  ['トンネル', 'とんねる', 'Terowongan'],
  ['護岸', 'ごがん', 'Pengaman tepi sungai / pantai'],
  ['堤防', 'ていぼう', 'Tanggul'],
  ['管路', 'かんろ', 'Jalur pipa bawah tanah'],
  ['砂防', 'さぼう', 'Pengendalian sedimentasi / erosi'],
  ['仮囲い', 'かりがこい', 'Pagar sementara proyek'],
  ['締固め', 'しめかため', 'Pemadatan agregat / tanah'],
  ['地下水位', 'ちかすいい', 'Muka air tanah'],
  ['品質管理', 'ひんしつかんり', 'Pengendalian mutu'],
  ['安全巡視', 'あんぜんじゅんし', 'Patroli keselamatan lapangan'],
  ['杭打ち', 'くいうち', 'Pemancangan tiang'],
];

function buildQuestionsFromTerms(
  terms: Array<[string, string, string]>,
  fieldLabel: string,
  targetCount: number,
): Array<{ text: string; options: string[]; correctIndex: number; explanation: string }> {
  const result: Array<{ text: string; options: string[]; correctIndex: number; explanation: string }> = [];

  for (let i = 0; i < targetCount; i++) {
    const term = terms[i % terms.length];
    const [kanji, furigana, meaning] = term;
    const isReadingMode = i >= terms.length;

    const distractors: string[] = [];
    let offset = 1;
    while (distractors.length < 3) {
      const candidate = terms[(i + offset * 3) % terms.length];
      const value = isReadingMode ? candidate[1] : candidate[2];
      const answer = isReadingMode ? furigana : meaning;
      if (value !== answer && !distractors.includes(value)) {
        distractors.push(value);
      }
      offset++;
    }

    const answer = isReadingMode ? furigana : meaning;
    const options = [answer, ...distractors];
    const correctIndex = i % 4;
    // Rotate correct answer position deterministically
    const rotated = options.map((_, idx) => options[(idx - correctIndex + 4) % 4]);

    result.push({
      text: isReadingMode
        ? `[${fieldLabel} #${i + 1}] Cara baca yang benar untuk istilah ${kanji} adalah …`
        : `[${fieldLabel} #${i + 1}] Arti dari istilah ${kanji} (${furigana}) adalah …`,
      options: rotated,
      correctIndex,
      explanation: isReadingMode
        ? `Istilah ${kanji} dibaca「${furigana}」dan berarti "${meaning}".`
        : `${kanji} (${furigana}) memiliki arti "${meaning}" dalam konteks ${fieldLabel}.`,
    });
  }

  return result;
}

export async function runSeed(db: Database): Promise<void> {
  // 1. Modules
  const ensureModule = async (slug: string, name: string, parentId: number | null, sortOrder: number) => {
    await db.query(
      `INSERT INTO modules (slug, name, parent_id, sort_order)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO UPDATE
       SET name = EXCLUDED.name, parent_id = EXCLUDED.parent_id, sort_order = EXCLUDED.sort_order`,
      [slug, name, parentId, sortOrder],
    );
    const res = await db.query<{ id: number }>(`SELECT id FROM modules WHERE slug = $1`, [slug]);
    return res.rows[0].id;
  };

  const hiraganaId = await ensureModule('hiragana', 'Hiragana', null, 1);
  const katakanaId = await ensureModule('katakana', 'Katakana', null, 2);
  const tg2Id = await ensureModule('tg2', 'Tokutei Ginou 2', null, 3);
  const kenchikuId = await ensureModule('tg2-kenchiku', 'Kenchiku (建築)', tg2Id, 1);
  const dobokuId = await ensureModule('tg2-doboku', 'Doboku (土木)', tg2Id, 2);

  // 2. Packages
  const ensurePackage = async (name: string, moduleIds: number[]) => {
    await db.query(
      `INSERT INTO packages (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
      [name],
    );
    const res = await db.query<{ id: number }>(`SELECT id FROM packages WHERE name = $1`, [name]);
    const packageId = res.rows[0].id;
    for (const moduleId of moduleIds) {
      await db.query(
        `INSERT INTO package_modules (package_id, module_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [packageId, moduleId],
      );
    }
    return packageId;
  };

  const pkgKanaId = await ensurePackage('Paket Kana', [hiraganaId, katakanaId]);
  const pkgTg2Id = await ensurePackage('Paket TG2 Konstruksi', [tg2Id]);
  const pkgFullId = await ensurePackage('Paket Lengkap', [hiraganaId, katakanaId, tg2Id]);

  // 3. Demo Users (7 accounts covering all FE & QA scenarios)
  const ensureUser = async (
    name: string,
    email: string,
    rawPassword: string,
    role: 'admin' | 'student',
    isActive = true,
  ) => {
    const existing = await db.query<{ id: number }>(`SELECT id FROM users WHERE email = $1`, [email]);
    if (existing.rows.length > 0) {
      return existing.rows[0].id;
    }
    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const inserted = await db.query<{ id: number }>(
      `INSERT INTO users (name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [name, email, passwordHash, role, isActive],
    );
    return inserted.rows[0].id;
  };

  await ensureUser('Admin Acel Chanel', 'admin@acelchanel.id', 'Admin123!', 'admin', true);
  const fullStudentId = await ensureUser('Siswa Lengkap', 'siswa@acelchanel.id', 'Siswa123!', 'student', true);
  const kanaStudentId = await ensureUser('Siswa Kana', 'kana@acelchanel.id', 'Siswa123!', 'student', true);
  const tg2StudentId = await ensureUser('Budi Santoso', 'tg2@acelchanel.id', 'Siswa123!', 'student', true);
  const sitiStudentId = await ensureUser('Siti Rahma', 'siti@acelchanel.id', 'Siswa123!', 'student', true);
  const expiredStudentId = await ensureUser('Rizky Pratama', 'expired@acelchanel.id', 'Siswa123!', 'student', true);
  await ensureUser('Andi Pratama', 'nonaktif@acelchanel.id', 'Siswa123!', 'student', false);

  const futureExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const pastExpiry = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  await db.query(
    `INSERT INTO user_packages (user_id, package_id, expired_at)
     VALUES ($1, $2, $3) ON CONFLICT (user_id, package_id) DO NOTHING`,
    [fullStudentId, pkgFullId, futureExpiry],
  );
  await db.query(
    `INSERT INTO user_packages (user_id, package_id, expired_at)
     VALUES ($1, $2, $3) ON CONFLICT (user_id, package_id) DO NOTHING`,
    [kanaStudentId, pkgKanaId, futureExpiry],
  );
  await db.query(
    `INSERT INTO user_packages (user_id, package_id, expired_at)
     VALUES ($1, $2, $3) ON CONFLICT (user_id, package_id) DO NOTHING`,
    [tg2StudentId, pkgTg2Id, futureExpiry],
  );
  await db.query(
    `INSERT INTO user_packages (user_id, package_id, expired_at)
     VALUES ($1, $2, $3) ON CONFLICT (user_id, package_id) DO NOTHING`,
    [sitiStudentId, pkgFullId, futureExpiry],
  );
  await db.query(
    `INSERT INTO user_packages (user_id, package_id, expired_at)
     VALUES ($1, $2, $3) ON CONFLICT (user_id, package_id) DO NOTHING`,
    [expiredStudentId, pkgFullId, pastExpiry],
  );

  // 4. Kana (46 Hiragana + 46 Katakana)
  for (let i = 0; i < HIRAGANA_DATA.length; i++) {
    const [char, romaji, rowGroup] = HIRAGANA_DATA[i];
    await db.query(
      `INSERT INTO kana (type, char, romaji, row_group, sort_order)
       VALUES ('hiragana', $1, $2, $3, $4)
       ON CONFLICT (type, char) DO UPDATE
       SET romaji = EXCLUDED.romaji, row_group = EXCLUDED.row_group, sort_order = EXCLUDED.sort_order`,
      [char, romaji, rowGroup, i + 1],
    );
  }

  for (let i = 0; i < KATAKANA_DATA.length; i++) {
    const [char, romaji, rowGroup] = KATAKANA_DATA[i];
    await db.query(
      `INSERT INTO kana (type, char, romaji, row_group, sort_order)
       VALUES ('katakana', $1, $2, $3, $4)
       ON CONFLICT (type, char) DO UPDATE
       SET romaji = EXCLUDED.romaji, row_group = EXCLUDED.row_group, sort_order = EXCLUDED.sort_order`,
      [char, romaji, rowGroup, i + 1],
    );
  }

  // 5. Sample Lessons & Furigana Vocabularies
  const seedLessonsIfEmpty = async (
    moduleId: number,
    lessons: Array<{
      title: string;
      content: string;
      vocabularies: Array<{ kanji: string; furigana: string; meaning: string }>;
    }>,
  ) => {
    const existing = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM lessons WHERE module_id = $1`,
      [moduleId],
    );
    if (Number(existing.rows[0].count) > 0) return;

    for (let i = 0; i < lessons.length; i++) {
      const lesson = lessons[i];
      const inserted = await db.query<{ id: number }>(
        `INSERT INTO lessons (module_id, title, content, sort_order)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [moduleId, lesson.title, lesson.content, i + 1],
      );
      const lessonId = inserted.rows[0].id;
      for (let v = 0; v < lesson.vocabularies.length; v++) {
        const vocab = lesson.vocabularies[v];
        await db.query(
          `INSERT INTO lesson_vocabularies (lesson_id, kanji, furigana, meaning, sort_order)
           VALUES ($1, $2, $3, $4, $5)`,
          [lessonId, vocab.kanji, vocab.furigana, vocab.meaning, v + 1],
        );
      }
    }
  };

  await seedLessonsIfEmpty(kenchikuId, [
    {
      title: 'Bab 1: Keselamatan Kerja di Proyek Gedung',
      content:
        'Sebelum memulai pekerjaan di lokasi Kenchiku (建築), setiap pekerja wajib memeriksa APD (保護具), memasang sabuk pengaman (安全帯) pada pekerjaan ketinggian, dan melakukan inspeksi perancah (足場).',
      vocabularies: [
        { kanji: '安全', furigana: 'あんぜん', meaning: 'Keselamatan' },
        { kanji: '足場', furigana: 'あしば', meaning: 'Perancah (scaffolding)' },
        { kanji: '保護具', furigana: 'ほごぐ', meaning: 'Alat pelindung diri (APD)' },
        { kanji: '安全帯', furigana: 'あんぜんたい', meaning: 'Sabuk pengaman ketinggian' },
        { kanji: '点検', furigana: 'てんけん', meaning: 'Pemeriksaan / inspeksi' },
      ],
    },
    {
      title: 'Bab 2: Struktur Dasar & Bekisting Beton',
      content:
        'Tahap pekerjaan struktur mencakup penandaan garis ukur (墨出し), pemasangan tulangan besi (鉄筋), bekisting (型枠), serta pengecoran dan perawatan beton (養生).',
      vocabularies: [
        { kanji: '型枠', furigana: 'かたわく', meaning: 'Bekisting' },
        { kanji: '鉄筋', furigana: 'てっきん', meaning: 'Tulangan besi' },
        { kanji: '基礎', furigana: 'きそ', meaning: 'Pondasi' },
        { kanji: '養生', furigana: 'ようじょう', meaning: 'Perawatan beton / proteksi area' },
        { kanji: '墨出し', furigana: 'すみだし', meaning: 'Penandaan garis ukur' },
      ],
    },
    {
      title: 'Bab 3: Komponen Bangunan & Gambar Kerja',
      content:
        'Pekerja konstruksi gedung harus memahami gambar kerja (図面) untuk memastikan pemasangan kolom (柱), balok (梁), dinding (壁), lantai (床), dan atap (屋根) sesuai spesifikasi.',
      vocabularies: [
        { kanji: '図面', furigana: 'ずめん', meaning: 'Gambar kerja / blueprint' },
        { kanji: '柱', furigana: 'はしら', meaning: 'Kolom / tiang struktur' },
        { kanji: '梁', furigana: 'はり', meaning: 'Balok struktur' },
        { kanji: '壁', furigana: 'かべ', meaning: 'Dinding' },
        { kanji: '屋根', furigana: 'やね', meaning: 'Atap bangunan' },
      ],
    },
    {
      title: 'Bab 4: Pekerjaan Finishing & Manajemen Proyek',
      content:
        'Pada tahap akhir, pekerjaan meliputi plesteran (左官), pengecatan (塗装), pelapis kedap air (防水), finishing interior (内装), serta pengawasan jadwal proyek (工程表).',
      vocabularies: [
        { kanji: '左官', furigana: 'さかん', meaning: 'Pekerjaan plesteran' },
        { kanji: '塗装', furigana: 'とそう', meaning: 'Pekerjaan pengecatan' },
        { kanji: '防水', furigana: 'ぼうすい', meaning: 'Kedap air (waterproofing)' },
        { kanji: '内装', furigana: 'ないそう', meaning: 'Finishing interior' },
        { kanji: '工程表', furigana: 'こうていひょう', meaning: 'Jadwal pelaksanaan proyek' },
      ],
    },
  ]);

  await seedLessonsIfEmpty(dobokuId, [
    {
      title: 'Bab 1: Pekerjaan Tanah & Penggalian',
      content:
        'Pekerjaan Doboku (土木) dimulai dari survei pengukuran (測量), penggalian (掘削), pemasangan penahan galian (土留め), timbunan (盛土), dan pemadatan tanah (転圧).',
      vocabularies: [
        { kanji: '掘削', furigana: 'くっさく', meaning: 'Penggalian tanah' },
        { kanji: '盛土', furigana: 'もりど', meaning: 'Timbunan tanah' },
        { kanji: '測量', furigana: 'そくりょう', meaning: 'Pengukuran / survei' },
        { kanji: '転圧', furigana: 'てんあつ', meaning: 'Pemadatan tanah' },
        { kanji: '土留め', furigana: 'どどめ', meaning: 'Penahan dinding galian' },
      ],
    },
    {
      title: 'Bab 2: Perkerasan Jalan & Drainase',
      content:
        'Kualitas jalan sangat bergantung pada kekuatan lapisan pondasi jalan (路盤), mutu perkerasan aspal (舗装), dan kelancaran aliran saluran drainase (排水溝).',
      vocabularies: [
        { kanji: '舗装', furigana: 'ほそう', meaning: 'Perkerasan jalan' },
        { kanji: '路盤', furigana: 'ろばん', meaning: 'Lapisan pondasi jalan' },
        { kanji: '排水溝', furigana: 'はいすいこう', meaning: 'Saluran drainase' },
        { kanji: '擁壁', furigana: 'ようへき', meaning: 'Dinding penahan tanah' },
        { kanji: '法面', furigana: 'のりめん', meaning: 'Lereng tanah buatan' },
      ],
    },
    {
      title: 'Bab 3: Alat Berat & Pengaturan Lalu Lintas',
      content:
        'Penggunaan alat berat (重機) seperti ekskavator (バックホウ) dan truk jungkit (ダンプトラック) wajib disertai pagar sementara (仮囲い) dan petugas pengatur lalu lintas (交通誘導).',
      vocabularies: [
        { kanji: '重機', furigana: 'じゅうき', meaning: 'Alat berat' },
        { kanji: 'バックホウ', furigana: 'ばっくほう', meaning: 'Ekskavator' },
        { kanji: 'ダンプトラック', furigana: 'だんぷとらっく', meaning: 'Truk jungkit' },
        { kanji: '交通誘導', furigana: 'こうつうゆうどう', meaning: 'Pengaturan lalu lintas proyek' },
        { kanji: '仮囲い', furigana: 'かりがこい', meaning: 'Pagar sementara proyek' },
      ],
    },
    {
      title: 'Bab 4: Infrastruktur Sipil & Pengendalian Mutu',
      content:
        'Proyek infrastruktur mencakup jembatan (橋梁), terowongan (トンネル), tanggul (堤防), dan pengaman tepi sungai (護岸) dengan pengendalian mutu (品質管理) yang ketat.',
      vocabularies: [
        { kanji: '橋梁', furigana: 'きょうりょう', meaning: 'Jembatan' },
        { kanji: 'トンネル', furigana: 'とんねる', meaning: 'Terowongan' },
        { kanji: '堤防', furigana: 'ていぼう', meaning: 'Tanggul' },
        { kanji: '護岸', furigana: 'ごがん', meaning: 'Pengaman tepi sungai / pantai' },
        { kanji: '品質管理', furigana: 'ひんしつかんり', meaning: 'Pengendalian mutu' },
      ],
    },
  ]);

  // 6. Exam Settings
  for (const moduleId of [kenchikuId, dobokuId]) {
    await db.query(
      `INSERT INTO exam_settings (module_id, duration_minutes, pass_score, question_count, allow_retake)
       VALUES ($1, 60, 65, 50, TRUE)
       ON CONFLICT (module_id) DO NOTHING`,
      [moduleId],
    );
  }

  // 7. Question Bank (55 questions each for Kenchiku & Doboku)
  const seedQuestionsIfEmpty = async (
    moduleId: number,
    questions: Array<{ text: string; options: string[]; correctIndex: number; explanation: string }>,
  ) => {
    const existing = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM questions WHERE module_id = $1`,
      [moduleId],
    );
    if (Number(existing.rows[0].count) > 0) return;

    for (const q of questions) {
      const inserted = await db.query<{ id: number }>(
        `INSERT INTO questions (module_id, text, explanation)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [moduleId, q.text, q.explanation],
      );
      const questionId = inserted.rows[0].id;
      for (let idx = 0; idx < q.options.length; idx++) {
        await db.query(
          `INSERT INTO options (question_id, text, is_correct, sort_order)
           VALUES ($1, $2, $3, $4)`,
          [questionId, q.options[idx], idx === q.correctIndex, idx + 1],
        );
      }
    }
  };

  await seedQuestionsIfEmpty(kenchikuId, buildQuestionsFromTerms(KENCHIKU_TERMS, 'Kenchiku', 55));
  await seedQuestionsIfEmpty(dobokuId, buildQuestionsFromTerms(DOBOKU_TERMS, 'Doboku', 55));

  // 8. Dummy Completed Exam Attempts & Answers (for History, Review, & Admin Results)
  const existingAttempts = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM exam_attempts`,
  );
  if (Number(existingAttempts.rows[0].count) === 0) {
    const seedAttempt = async (
      userId: number,
      moduleId: number,
      targetCorrect: number,
      daysAgo: number,
      durationMinutesSpent: number,
    ) => {
      const qRes = await db.query<{ id: number }>(
        `SELECT id FROM questions WHERE module_id = $1 ORDER BY id ASC LIMIT 50`,
        [moduleId],
      );
      if (qRes.rows.length < 50) return;

      const questionIds = qRes.rows.map((q) => q.id);
      const qPlaceholders = questionIds.map((_, i) => `$${i + 1}`).join(', ');
      const optRes = await db.query<{
        id: number;
        question_id: number;
        is_correct: boolean;
      }>(
        `SELECT id, question_id, is_correct
         FROM options
         WHERE question_id IN (${qPlaceholders})
         ORDER BY sort_order ASC, id ASC`,
        questionIds,
      );

      const optsByQ = new Map<number, Array<{ id: number; is_correct: boolean }>>();
      for (const o of optRes.rows) {
        const list = optsByQ.get(o.question_id) ?? [];
        list.push({ id: o.id, is_correct: o.is_correct });
        optsByQ.set(o.question_id, list);
      }

      const snapshot = questionIds.map((qId) => ({
        question_id: qId,
        option_ids: (optsByQ.get(qId) ?? []).map((o) => o.id),
      }));

      const totalQuestions = questionIds.length;
      const correctCount = Math.min(targetCorrect, totalQuestions);
      const score = Math.round((correctCount / totalQuestions) * 100);
      const passScore = 65;
      const passed = score >= passScore;

      const startedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000 - 60 * 60 * 1000);
      const expiresAt = new Date(startedAt.getTime() + 60 * 60 * 1000);
      const submittedAt = new Date(startedAt.getTime() + durationMinutesSpent * 60 * 1000);

      const inserted = await db.query<{ id: number }>(
        `INSERT INTO exam_attempts
           (user_id, module_id, started_at, expires_at, submitted_at, score, passed, correct_count, total_questions, pass_score_snapshot, question_snapshot)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          userId,
          moduleId,
          startedAt.toISOString(),
          expiresAt.toISOString(),
          submittedAt.toISOString(),
          score,
          passed,
          correctCount,
          totalQuestions,
          passScore,
          JSON.stringify(snapshot),
        ],
      );

      const attemptId = inserted.rows[0].id;
      for (let i = 0; i < questionIds.length; i++) {
        const qId = questionIds[i];
        const opts = optsByQ.get(qId) ?? [];
        const chosen =
          i < correctCount
            ? opts.find((o) => o.is_correct)
            : opts.find((o) => !o.is_correct);
        const isDoubtful = i % 9 === 0;

        await db.query(
          `INSERT INTO exam_answers (attempt_id, question_id, option_id, is_doubtful, updated_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [attemptId, qId, chosen?.id ?? null, isDoubtful, submittedAt.toISOString()],
        );
      }
    };

    // Note: Keep siswa@acelchanel.id without a Doboku attempt so integration test #6 remains green
    await seedAttempt(fullStudentId, kenchikuId, 36, 1, 42); // skor 72 (Lulus)
    await seedAttempt(tg2StudentId, kenchikuId, 40, 2, 38); // skor 80 (Lulus)
    await seedAttempt(tg2StudentId, dobokuId, 29, 4, 55); // skor 58 (Belum lulus)
    await seedAttempt(sitiStudentId, dobokuId, 44, 3, 47); // skor 88 (Lulus)
  }
}

-- Form Proyek sembilan tab: Riwayat Pekerjaan dan Kesiapan Pekerjaan (tiga
-- daftar) serta Tematik (semua centang), lihat
-- docs-planning/skema-form-proyek-9-tab.pdf halaman 4, 6, 12.
-- Kolom lama tabel proyek tidak dihapus, isinya disalin ke bentuk baru.
ALTER TABLE "form_item" ADD COLUMN "tagging" VARCHAR(50);
ALTER TABLE "form_item" ADD COLUMN "konfig" JSONB;
ALTER TABLE "kategori_proyek" ADD COLUMN "dokumenTeknis" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tagging_dinamis" ADD COLUMN "urutan" INTEGER NOT NULL DEFAULT 0;

UPDATE "kategori_proyek" SET "dokumenTeknis" = true
WHERE "kode" IN ('7691.K.13','7692.K.6','7693.K.6','7694.K.13');

-- Paket mana yang mencentang apa, sebelum kodenya diganti.
CREATE TEMP TABLE "x_centang" AS
SELECT v."id", k."proyekId", c.kode, c.urut
FROM "paket_form_value" v
JOIN "form_item" i ON i."id" = v."itemId" AND i."key" IN ('paketTagMasalah','paketTagDokumen','paketTagDasar','paketTagTematik')
JOIN "paket" k ON k."id" = v."paketId"
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN v."valueText" LIKE '[%' THEN v."valueText"::jsonb ELSE '[]'::jsonb END
) WITH ORDINALITY AS c(kode, urut);

-- ===== Tagging Dinamis: isi dan urutan mengikuti Excel =====
UPDATE "tagging_dinamis" SET "urutan" = 100;
INSERT INTO "tagging_dinamis" ("id","name","urutan")
SELECT gen_random_uuid()::text, v.nama, v.urut FROM (VALUES
  ('Sekolah Rakyat', 1),
  ('Perbatasan Negara', 2),
  ('Daerah Miskin Ekstrim', 3),
  ('Penanggulangan Terorisme', 4),
  ('Kawasan Wisata Nasional', 5),
  ('Kawasan Industri Nasional', 6),
  ('Kawasan swasembada pangan, energi, dan air nasional (KSPEAN)', 7),
  ('Kawasan lumbung pangan terintegrasi', 8),
  ('Kawasan rawan pangan', 9),
  ('Daerah irigasi waduk', 10),
  ('Modernisasi irigasi', 11),
  ('Kawasan Metropolitan atau Perkotaan Prioritas', 12),
  ('Kawasan 3T', 13),
  ('Kawasan Prioritas Penanganan Bencana', 14),
  ('Kawasan Rawan Bencana Banjir/Abrasi Pantai', 15),
  ('Kawasan Ekonomi Prioritas (KSPN, KEK, KI)', 16),
  ('Kawasan Pertumbuhan baru (DOB Papua, Kota Baru, dll)', 17),
  ('Kawasan konservasi air', 18),
  ('Kawasan rawan bencana kekeringan/sulit air', 19),
  ('Air baku bendungan', 20),
  ('Kawasan Transmigrasi', 21)
) AS v(nama, urut)
ON CONFLICT ("name") DO UPDATE SET "urutan" = EXCLUDED."urutan";

-- ===== Riwayat pekerjaan: Dokumen teknis, Pekerjaan konstruksi, Pengadaan tanah =====
CREATE TEMP TABLE "x_status" AS
SELECT i."id", i."key", i."label", i."sectionId", s."tabId", t."templateId", t."key" AS "tab", s."order" AS "urutBagian"
FROM "form_item" i JOIN "form_section" s ON s."id" = i."sectionId" JOIN "form_tab" t ON t."id" = s."tabId"
WHERE i."key" IN ('statusDed','statusDokumenLingkungan','statusLarap','statusStudiLayak');
-- Satu bagian per form: tempat isian statusnya selama ini.
CREATE TEMP TABLE "x_riwayat" AS
SELECT DISTINCT ON ("templateId") "templateId", "tabId", "sectionId"
FROM "x_status" ORDER BY "templateId", ("tab" = 'kesiapan') DESC, "urutBagian", "sectionId";

UPDATE "form_section" s SET "label" = 'Riwayat Pekerjaan' FROM "x_riwayat" x
WHERE s."id" = x."sectionId" AND s."label" = 'Kelengkapan Proyek';
UPDATE "form_tab" t SET "description" = 'Dokumen teknis, pekerjaan konstruksi, dan pengadaan tanah yang sudah ada atau masih rencana'
FROM "x_riwayat" x WHERE t."id" = x."tabId" AND t."description" = 'Kesiapan dokumen teknis proyek';
UPDATE "form_item" i SET "order" = i."order" + 20 FROM "x_riwayat" x WHERE i."sectionId" = x."sectionId";
INSERT INTO "form_item" ("id","sectionId","key","label","fieldType","order","width","lampiran","tagging","konfig")
SELECT gen_random_uuid()::text, x."sectionId", v.kunci, v.nama, 'DAFTAR', v.urut, 'FULL', true, v.tagging,
  '{"kolom":[{"key":"nama","label":"Nama","jenis":"TEKS"},{"key":"tahun","label":"Tahun","jenis":"TAHUN"},{"key":"anggaran","label":"Anggaran","jenis":"RUPIAH"},{"key":"volOutput","label":"Vol output","jenis":"TEKS"},{"key":"volOutcome","label":"Vol outcome","jenis":"TEKS"}]}'::jsonb
FROM "x_riwayat" x, (VALUES
  ('riwayatDokumen', 'Dokumen teknis', 0, 'paketTagDokumen'),
  ('riwayatKonstruksi', 'Pekerjaan konstruksi', 1, NULL),
  ('riwayatTanah', 'Pengadaan tanah', 2, 'paketTagDokumen')
) AS v(kunci, nama, urut, tagging);

-- Status "Sudah ada" jadi baris Dokumen teknis. "Rencana" hanya kalau
-- tahunnya terisi atau dicentang paket, karena itu isian bawaannya.
CREATE TEMP TABLE "x_baris" AS
SELECT p."id" AS "proyekId", n."id" AS "itemId", v.urut, v.baris,
       CASE WHEN v.status = 'RENCANA' THEN 'Rencana ' ELSE '' END || COALESCE(l."label", v.nama) AS nama,
       CASE WHEN v.tahun BETWEEN 1900 AND 2100 THEN v.tahun END AS tahun
FROM "proyek" p
JOIN "form_template" t ON t."kegiatanId" = p."kegiatanId"
JOIN "x_riwayat" x ON x."templateId" = t."id"
JOIN "form_item" n ON n."sectionId" = x."sectionId" AND n."key" = 'riwayatDokumen'
CROSS JOIN LATERAL (VALUES
  (0, 'statusStudiLayak', 'x-studi-layak', 'Studi Kelayakan', p."statusStudiLayak"::text, p."tahunStudiLayak"),
  (1, 'statusDed', 'x-ded', 'DED', p."statusDed"::text, p."tahunDed"),
  (2, 'statusDokumenLingkungan', 'x-dokumen-lingkungan', 'Dokumen Lingkungan', p."statusDokumenLingkungan"::text, p."tahunDokumenLingkungan"),
  (3, 'statusLarap', 'x-larap', 'LARAP', p."statusLarap"::text, p."tahunLarap")
) AS v(urut, kunci, baris, nama, status, tahun)
LEFT JOIN LATERAL (
  SELECT min(s."label") AS "label" FROM "x_status" s WHERE s."templateId" = t."id" AND s."key" = v.kunci
) l ON true
WHERE v.status = 'SUDAH_ADA'
   OR (v.status = 'RENCANA' AND v.tahun IS NOT NULL)
   OR EXISTS (SELECT 1 FROM "x_centang" c WHERE c."proyekId" = p."id" AND c.kode = v.kunci || '|');
INSERT INTO "proyek_form_value" ("id","proyekId","itemId","valueText","rincian","updatedAt")
SELECT gen_random_uuid()::text, b."proyekId", b."itemId",
       jsonb_agg(b.baris ORDER BY b.urut)::text,
       jsonb_object_agg(b.baris, jsonb_strip_nulls(jsonb_build_object(
         'nama', b.nama,
         'isi', CASE WHEN b.tahun IS NOT NULL THEN jsonb_build_object('tahun', b.tahun) END
       ))),
       now()
FROM "x_baris" b GROUP BY b."proyekId", b."itemId";

-- Isian lanjutan yang menunggu status jadi selalu tampil, isinya tetap ada.
UPDATE "form_item" a SET "conditionItemId" = NULL, "conditionValue" = NULL
FROM "x_status" x WHERE a."sectionId" = x."sectionId" AND a."conditionItemId" = x."key";
UPDATE "form_section" s SET "conditionItemId" = NULL, "conditionValue" = NULL
FROM "form_tab" t, "x_status" x
WHERE t."id" = s."tabId" AND t."templateId" = x."templateId" AND s."conditionItemId" = x."key";
DELETE FROM "form_item" i USING "x_status" x WHERE i."id" = x."id";
-- Tidak ada di Excel: disembunyikan, jawabannya tetap tersimpan.
UPDATE "form_item" i SET "isActive" = false FROM "x_riwayat" x
WHERE i."sectionId" = x."sectionId" AND i."key" IN ('kewenangan','kebutuhanTanah','peta-igt-lbs','peta');

-- ===== Tematik: isian lama diganti jenisnya, jadi pengaturan adminnya ikut =====
CREATE TEMP TABLE "x_lama" AS
SELECT i."id", i."key", i."sectionId", i."isActive", i."score", t."templateId", t."key" AS "tab", s."order" AS "urutBagian"
FROM "form_item" i JOIN "form_section" s ON s."id" = i."sectionId" JOIN "form_tab" t ON t."id" = s."tabId"
WHERE i."key" IN ('kegiatanPrioritasId','indikatorSasaranProgramId','indikatorSasaranKegiatanId','tematikRenjaId','pkpnId','fkb','fkw','mpa','taggingDinamis');
CREATE TEMP TABLE "x_tematik" AS
SELECT DISTINCT ON ("templateId") "templateId", "sectionId"
FROM "x_lama" ORDER BY "templateId", ("tab" = 'tematik') DESC, "urutBagian", "sectionId";
CREATE TEMP TABLE "x_tema" ("urut" INT, "kunci" TEXT, "lama" TEXT, "ikut" TEXT, "nama" TEXT, "lebar" TEXT, "sumber" TEXT);
INSERT INTO "x_tema" VALUES
  (0, 'temaPn', NULL, 'kegiatanPrioritasId', 'RPJMN · Prioritas Nasional (PN)', 'THIRD', 'prioritasNasional'),
  (1, 'temaPp', NULL, 'kegiatanPrioritasId', 'RPJMN · Program Prioritas (PP)', 'THIRD', 'programPrioritas'),
  (2, 'temaKp', 'kegiatanPrioritasId', NULL, 'RPJMN · Kegiatan Prioritas (KP)', 'THIRD', 'kegiatanPrioritas'),
  (3, 'temaSp', NULL, 'indikatorSasaranProgramId', 'RENSTRA · Sasaran Program (SP)', 'HALF', 'sasaranProgram'),
  (4, 'temaIsp', 'indikatorSasaranProgramId', NULL, 'RENSTRA · Indikator Sasaran Program (ISP)', 'HALF', 'isp'),
  (5, 'temaSk', NULL, 'indikatorSasaranKegiatanId', 'RENSTRA · Sasaran Kegiatan (SK)', 'HALF', 'sasaranKegiatan'),
  (6, 'temaIsk', 'indikatorSasaranKegiatanId', NULL, 'RENSTRA · Indikator Sasaran Kegiatan (ISK)', 'HALF', 'isk'),
  (7, 'temaRenja', 'tematikRenjaId', NULL, 'RENJA', 'THIRD', 'tematikRenja'),
  (8, 'temaPkpn', 'pkpnId', NULL, 'PKPN', 'THIRD', 'pkpn'),
  (9, 'temaSipro', NULL, 'fkb', 'SIPRO', 'THIRD', NULL),
  (10, 'temaDinamis', 'taggingDinamis', NULL, 'Tagging Dinamis', 'FULL', 'taggingDinamis');

UPDATE "form_item" i SET "order" = i."order" + 20 FROM "x_tematik" x WHERE i."sectionId" = x."sectionId";
UPDATE "form_item" i SET "sectionId" = x."sectionId", "key" = v."kunci", "label" = v."nama", "order" = v."urut",
  "fieldType" = 'CHECKBOX', "width" = v."lebar"::"FormFieldWidth", "optionSource" = v."sumber", "optionParentKey" = NULL,
  "conditionItemId" = NULL, "conditionValue" = NULL, "subLabels" = NULL
FROM "x_lama" l JOIN "x_tematik" x ON x."templateId" = l."templateId" JOIN "x_tema" v ON v."lama" = l."key"
WHERE i."id" = l."id";
INSERT INTO "form_item" ("id","sectionId","key","label","fieldType","order","width","optionSource","isActive")
SELECT gen_random_uuid()::text, x."sectionId", v."kunci", v."nama", 'CHECKBOX', v."urut", v."lebar"::"FormFieldWidth", v."sumber",
       COALESCE((
         SELECT bool_or(l."isActive") FROM "x_lama" l WHERE l."templateId" = x."templateId"
           AND (l."key" = v."ikut" OR (v."kunci" = 'temaSipro' AND l."key" IN ('fkw','mpa')))
       ), true)
FROM "x_tematik" x CROSS JOIN "x_tema" v
WHERE NOT EXISTS (SELECT 1 FROM "x_lama" l WHERE l."templateId" = x."templateId" AND l."key" = v."lama");
UPDATE "form_item" SET "tambahSendiri" = true, "subLabels" = '{"tambah":"Tulis tagging lain"}'::jsonb WHERE "key" = 'temaDinamis';
UPDATE "form_item" SET "subLabels" = '{"cari":"Cari indikator"}'::jsonb WHERE "key" IN ('temaIsp','temaIsk');
INSERT INTO "form_item_option" ("id","itemId","value","label","order","isActive","score")
SELECT gen_random_uuid()::text, n."id", v.nama, v.nama, v.urut, COALESCE(l."isActive", true) OR NOT n."isActive", l."score"
FROM "x_tematik" x JOIN "form_item" n ON n."sectionId" = x."sectionId" AND n."key" = 'temaSipro'
CROSS JOIN (VALUES ('MPA', 'mpa', 0), ('FKW', 'fkw', 1), ('FKB', 'fkb', 2)) AS v(nama, kunci, urut)
LEFT JOIN "x_lama" l ON l."templateId" = x."templateId" AND l."key" = v.kunci;
-- Pilihan Tagging Dinamis dulu dikenali dari namanya, sekarang dari id-nya.
UPDATE "form_item_option" o SET "value" = m."id"
FROM "form_item" i, "tagging_dinamis" m WHERE i."id" = o."itemId" AND i."key" = 'temaDinamis' AND m."name" = o."value";

-- Syarat tampil yang memakai isian lama.
UPDATE "form_item" a SET "conditionItemId" = v."kunci"
FROM "x_lama" l JOIN "x_tema" v ON v."lama" = l."key" AND v."kunci" <> 'temaDinamis'
WHERE a."sectionId" = l."sectionId" AND a."conditionItemId" = l."key";
UPDATE "form_section" s SET "conditionItemId" = v."kunci"
FROM "form_tab" t, "x_lama" l JOIN "x_tema" v ON v."lama" = l."key" AND v."kunci" <> 'temaDinamis'
WHERE t."id" = s."tabId" AND t."templateId" = l."templateId" AND s."conditionItemId" = l."key";
UPDATE "form_item" a SET "conditionItemId" = NULL, "conditionValue" = NULL
FROM "x_lama" l WHERE a."sectionId" = l."sectionId" AND a."conditionItemId" = l."key" AND l."key" IN ('fkb','fkw','mpa','taggingDinamis');
UPDATE "form_section" s SET "conditionItemId" = NULL, "conditionValue" = NULL
FROM "form_tab" t, "x_lama" l
WHERE t."id" = s."tabId" AND t."templateId" = l."templateId" AND s."conditionItemId" = l."key" AND l."key" IN ('fkb','fkw','mpa','taggingDinamis');
DELETE FROM "form_item" i USING "x_lama" l WHERE i."id" = l."id" AND l."key" IN ('fkb','fkw','mpa');

-- ===== Jawaban tematik lama ikut tercentang =====
CREATE TEMP TABLE "x_jawab" AS
SELECT p."id" AS "proyekId", p."kegiatanId", v.kunci, v.nilai, NULL::text AS nama, v.urut
FROM "proyek" p
LEFT JOIN "kegiatan_prioritas" kp ON kp."id" = p."kegiatanPrioritasId"
LEFT JOIN "program_prioritas" pp ON pp."id" = kp."programPrioritasId"
LEFT JOIN "indikator_sasaran_program" isp ON isp."id" = p."indikatorSasaranProgramId"
LEFT JOIN "indikator_sasaran_kegiatan" isk ON isk."id" = p."indikatorSasaranKegiatanId"
CROSS JOIN LATERAL (VALUES
  ('temaKp', kp."id", 0), ('temaPp', pp."id", 0), ('temaPn', pp."prioritasNasionalId", 0),
  ('temaIsp', isp."id", 0), ('temaSp', isp."sasaranProgramId", 0),
  ('temaIsk', isk."id", 0), ('temaSk', isk."sasaranKegiatanId", 0),
  ('temaRenja', p."tematikRenjaId", 0), ('temaPkpn', p."pkpnId", 0),
  ('temaSipro', CASE WHEN cardinality(p."mpa") > 0 THEN 'MPA' END, 0),
  ('temaSipro', CASE WHEN cardinality(p."fkw") > 0 THEN 'FKW' END, 1),
  ('temaSipro', CASE WHEN cardinality(p."fkb") > 0 THEN 'FKB' END, 2)
) AS v(kunci, nilai, urut)
WHERE v.nilai IS NOT NULL
UNION ALL
-- Tag yang sudah tidak ada di master tetap ada sebagai tambahan proyek itu.
SELECT p."id", p."kegiatanId", 'temaDinamis', COALESCE(m."id", 'x-' || left(md5(d.nama), 12)),
       CASE WHEN m."id" IS NULL THEN d.nama END, d.urut::int
FROM "proyek" p CROSS JOIN LATERAL unnest(p."taggingDinamis") WITH ORDINALITY AS d(nama, urut)
LEFT JOIN "tagging_dinamis" m ON m."name" = d.nama
WHERE btrim(d.nama) <> '';
INSERT INTO "proyek_form_value" ("id","proyekId","itemId","valueText","rincian","updatedAt")
SELECT gen_random_uuid()::text, j."proyekId", i."id", jsonb_agg(j.nilai ORDER BY j.urut)::text,
       jsonb_object_agg(j.nilai, jsonb_build_object('nama', j.nama)) FILTER (WHERE j.nama IS NOT NULL), now()
FROM (SELECT DISTINCT ON ("proyekId", kunci, nilai) * FROM "x_jawab" ORDER BY "proyekId", kunci, nilai, urut) j
JOIN "form_template" t ON t."kegiatanId" = j."kegiatanId"
JOIN "x_tematik" x ON x."templateId" = t."id"
JOIN "form_item" i ON i."sectionId" = x."sectionId" AND i."key" = j.kunci
GROUP BY j."proyekId", i."id"
ON CONFLICT ("proyekId","itemId") DO NOTHING;

-- ===== Tagging paket: kelompoknya jadi pengaturan isian, kodenya mengikuti isian baru =====
UPDATE "form_item" SET "tagging" = 'paketTagMasalah' WHERE "key" = 'pokokPermasalahan';
UPDATE "form_item" i SET "tagging" = CASE t."key" WHEN 'dasar' THEN 'paketTagDasar' ELSE 'paketTagTematik' END
FROM "form_section" s JOIN "form_tab" t ON t."id" = s."tabId"
WHERE s."id" = i."sectionId" AND t."key" IN ('dasar','tematik') AND i."fieldType" IN ('DROPDOWN','CHECKBOX') AND i."tagging" IS NULL;
UPDATE "form_item" i SET "tagging" = 'paketTagTematik' FROM "x_tematik" x, "x_tema" v
WHERE i."sectionId" = x."sectionId" AND i."key" = v."kunci";

UPDATE "paket_form_value" v SET "valueText" = b.isi
FROM (
  SELECT c."id", jsonb_agg(c.baru ORDER BY c.urut)::text AS isi
  FROM (
    SELECT DISTINCT ON (c."id", baru) c."id", c.urut, CASE split_part(c.kode, '|', 1)
      WHEN 'kegiatanPrioritasId' THEN 'temaKp|' || split_part(c.kode, '|', 2)
      WHEN 'indikatorSasaranProgramId' THEN 'temaIsp|' || split_part(c.kode, '|', 2)
      WHEN 'indikatorSasaranKegiatanId' THEN 'temaIsk|' || split_part(c.kode, '|', 2)
      WHEN 'tematikRenjaId' THEN 'temaRenja|' || split_part(c.kode, '|', 2)
      WHEN 'pkpnId' THEN 'temaPkpn|' || split_part(c.kode, '|', 2)
      WHEN 'mpa' THEN 'temaSipro|MPA'
      WHEN 'fkw' THEN 'temaSipro|FKW'
      WHEN 'fkb' THEN 'temaSipro|FKB'
      WHEN 'taggingDinamis' THEN 'temaDinamis|' || COALESCE(
        (SELECT m."id" FROM "tagging_dinamis" m WHERE m."name" = substr(c.kode, 16)), 'x-' || left(md5(substr(c.kode, 16)), 12))
      WHEN 'statusStudiLayak' THEN 'riwayatDokumen|x-studi-layak'
      WHEN 'statusDed' THEN 'riwayatDokumen|x-ded'
      WHEN 'statusDokumenLingkungan' THEN 'riwayatDokumen|x-dokumen-lingkungan'
      WHEN 'statusLarap' THEN 'riwayatDokumen|x-larap'
      ELSE c.kode END AS baru
    FROM "x_centang" c ORDER BY c."id", baru, c.urut
  ) c GROUP BY c."id"
) b
WHERE b."id" = v."id";

DROP TABLE "x_centang", "x_status", "x_riwayat", "x_baris", "x_lama", "x_tematik", "x_tema", "x_jawab";

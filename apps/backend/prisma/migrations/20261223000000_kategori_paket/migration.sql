-- Kategori Paket & Valuasi (docs-planning/flowchart-kategori-tagging-aset.pdf, bagian 1).
-- Kategori pindah dari proyek ke paket; tiap kategori punya status & 3 standar.
ALTER TABLE "kategori_proyek"
  ADD COLUMN "jenis" VARCHAR(10) NOT NULL DEFAULT 'UTAMA',
  ADD COLUMN "raro" DOUBLE PRECISION,
  ADD COLUMN "rairo" DOUBLE PRECISION,
  ADD COLUMN "rroiro" DOUBLE PRECISION;

ALTER TABLE "paket" ADD COLUMN "kategoriId" TEXT;
ALTER TABLE "paket" ADD CONSTRAINT "paket_kategoriId_fkey"
  FOREIGN KEY ("kategoriId") REFERENCES "kategori_proyek"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "paket_kategoriId_idx" ON "paket"("kategoriId");

-- Kategori lama (2 per kegiatan) diganti daftar sheet "Kategori Paket".
-- Standar 7691 dari form lama; kegiatan lain sengaja kosong (belum ada dasarnya).
DELETE FROM "kategori_proyek"
WHERE "kegiatanId" IN ('7691','7692','7693','7694')
  AND "kode" IN ('pembangunan_jaringan','rehabilitasi_peningkatan');

INSERT INTO "kategori_proyek" ("id","kegiatanId","kode","name","jenis","order","raro","rairo","rroiro","updatedAt")
SELECT gen_random_uuid()::text, v.keg, v.kode, v.nama, v.jenis, v.urut, v.raro, v.rairo, v.rroiro, now()
FROM (VALUES
  ('7691', '7691.K.1', 'Pembangunan Jaringan Irigasi (Km)', 'UTAMA', 0, 20, 1, 30),
  ('7691', '7691.K.2', 'Rehabilitasi Jaringan Irigasi (Km)', 'UTAMA', 1, 4.5, 0.1, 30),
  ('7691', '7691.K.3', 'Peningkatan Jaringan Irigasi (Km)', 'UTAMA', 2, 4.5, 0.1, 30),
  ('7691', '7691.K.4', 'Peningkatan dan Rehabilitasi Jaringan Irigasi (Km)', 'UTAMA', 3, 4.5, 0.1, 30),
  ('7691', '7691.K.5', 'Pembangunan Bendung Irigasi (Unit)', 'PENDUKUNG', 4, NULL, NULL, NULL),
  ('7691', '7691.K.6', 'Rehabilitasi Bendung Irigasi (Unit)', 'PENDUKUNG', 5, NULL, NULL, NULL),
  ('7691', '7691.K.7', 'Peningkatan Bendung Irigasi (Unit)', 'PENDUKUNG', 6, NULL, NULL, NULL),
  ('7691', '7691.K.8', 'Pembangunan Bangunan Irigasi (Unit)', 'PENDUKUNG', 7, NULL, NULL, NULL),
  ('7691', '7691.K.9', 'Rehabilitasi Bangunan Irigasi (Unit)', 'PENDUKUNG', 8, NULL, NULL, NULL),
  ('7691', '7691.K.10', 'Pembangunan Jaringan Pendukung Irigasi (Km)', 'PENDUKUNG', 9, NULL, NULL, NULL),
  ('7691', '7691.K.11', 'Rehabilitasi Jaringan Pendukung Irigasi (Km)', 'PENDUKUNG', 10, NULL, NULL, NULL),
  ('7691', '7691.K.12', 'Pembangunan Jaringan Tersier (Km)', 'PENDUKUNG', 11, NULL, NULL, NULL),
  ('7691', '7691.K.13', 'Dokumen Teknis (Dokumen)', 'PENDUKUNG', 12, NULL, NULL, NULL),
  ('7692', '7692.K.1', 'Pembangunan Prasarana Pengendali Banjir (Km)', 'UTAMA', 0, NULL, NULL, NULL),
  ('7692', '7692.K.2', 'Pembangunan Prasarana Pengendali Banjir (Unit)', 'UTAMA', 1, NULL, NULL, NULL),
  ('7692', '7692.K.3', 'Pembangunan Prasarana Pengaman Pantai/Pesisir (Km)', 'UTAMA', 2, NULL, NULL, NULL),
  ('7692', '7692.K.4', 'Pembangunan Prasarana Pengaman Pantai/Pesisir (Unit)', 'UTAMA', 3, NULL, NULL, NULL),
  ('7692', '7692.K.5', 'Pembangunan Prasarana Pengendali Lahar/Sedimen (Unit)', 'UTAMA', 4, NULL, NULL, NULL),
  ('7692', '7692.K.6', 'Dokumen Teknis (Dokumen)', 'PENDUKUNG', 5, NULL, NULL, NULL),
  ('7693', '7693.K.1', 'Pembangunan Bendungan (Unit)', 'UTAMA', 0, NULL, NULL, NULL),
  ('7693', '7693.K.2', 'Rehabilitasi Bendungan (Unit)', 'UTAMA', 1, NULL, NULL, NULL),
  ('7693', '7693.K.3', 'Peningkatan Bendungan (Unit)', 'PENDUKUNG', 2, NULL, NULL, NULL),
  ('7693', '7693.K.4', 'Revitalisasi Danau (Unit)', 'UTAMA', 3, NULL, NULL, NULL),
  ('7693', '7693.K.5', 'Revitalisasi Situ (Unit)', 'UTAMA', 4, NULL, NULL, NULL),
  ('7693', '7693.K.6', 'Dokumen Teknis (Dokumen)', 'PENDUKUNG', 5, NULL, NULL, NULL),
  ('7694', '7694.K.1', 'Pembangunan Prasarana Air Baku (Km)', 'UTAMA', 0, NULL, NULL, NULL),
  ('7694', '7694.K.2', 'Rehabilitasi Prasarana Air Baku (Km)', 'UTAMA', 1, NULL, NULL, NULL),
  ('7694', '7694.K.3', 'Peningkatan Prasarana Air Baku (Km)', 'UTAMA', 2, NULL, NULL, NULL),
  ('7694', '7694.K.4', 'Pembangunan Embung (Unit)', 'UTAMA', 3, NULL, NULL, NULL),
  ('7694', '7694.K.5', 'Rehabilitasi Embung (Unit)', 'UTAMA', 4, NULL, NULL, NULL),
  ('7694', '7694.K.6', 'Peningkatan Embung (Unit)', 'UTAMA', 5, NULL, NULL, NULL),
  ('7694', '7694.K.7', 'Pembangunan Prasarana JIAT (Km)', 'UTAMA', 6, NULL, NULL, NULL),
  ('7694', '7694.K.8', 'Rehabilitasi Prasarana JIAT (Km)', 'UTAMA', 7, NULL, NULL, NULL),
  ('7694', '7694.K.9', 'Peningkatan Prasarana JIAT (Km)', 'UTAMA', 8, NULL, NULL, NULL),
  ('7694', '7694.K.10', 'Pembangunan Prasarana Air Tanah untuk Air Baku (Unit)', 'UTAMA', 9, NULL, NULL, NULL),
  ('7694', '7694.K.11', 'Rehabilitasi Prasarana Air Tanah untuk Air Baku (Unit)', 'UTAMA', 10, NULL, NULL, NULL),
  ('7694', '7694.K.12', 'Peningkatan Prasarana Air Tanah untuk Air Baku (Unit)', 'UTAMA', 11, NULL, NULL, NULL),
  ('7694', '7694.K.13', 'Dukungan Teknis (Dokumen)', 'PENDUKUNG', 12, NULL, NULL, NULL)
) AS v(keg, kode, nama, jenis, urut, raro, rairo, rroiro)
JOIN "kegiatan" k ON k."id" = v.keg
ON CONFLICT ("kegiatanId","kode") DO NOTHING;

-- Bagian Kinerja "khusus kategori ..." kini mengikuti kategori paket: kategori
-- Utama berawalan Pembangunan -> bagian pembangunan, sisanya -> rehabilitasi.
UPDATE "form_section" s SET "conditionItemId" = 'paketKategori', "conditionValue" = m.kode
FROM (
  SELECT s2."id", jsonb_agg(k."kode" ORDER BY k."order")::text AS kode
  FROM "form_section" s2
  JOIN "form_tab" t ON t."id" = s2."tabId" AND t."key" = 'kinerja'
  JOIN "form_template" f ON f."id" = t."templateId"
  JOIN "kategori_proyek" k ON k."kegiatanId" = f."kegiatanId" AND k."jenis" = 'UTAMA'
   AND (k."name" ILIKE 'Pembangunan%') = (s2."conditionValue" LIKE '%"pembangunan_jaringan"%')
  WHERE s2."conditionItemId" = 'kategoriProyek'
  GROUP BY s2."id"
) m WHERE m."id" = s."id";

-- Tidak ada kategori yang cocok (7692 tidak punya rehabilitasi): tetap
-- tersembunyi, admin tinggal mencentang kategorinya di kanvas.
UPDATE "form_section" s SET "conditionItemId" = 'paketKategori'
FROM "form_tab" t
WHERE t."id" = s."tabId" AND t."key" = 'kinerja' AND s."conditionItemId" = 'kategoriProyek';

-- Valuasi: 2 bagian per kategori jadi 1 bagian; standar dibaca dari kategori.
DELETE FROM "form_section" s USING "form_tab" t
WHERE t."id" = s."tabId" AND t."key" = 'valuasi'
  AND s."conditionItemId" = 'kategoriProyek' AND s."conditionValue" LIKE '%rehabilitasi_peningkatan%';
UPDATE "form_section" s SET "conditionItemId" = NULL, "conditionValue" = NULL, "label" = 'Rasio per kategori paket'
FROM "form_tab" t
WHERE t."id" = s."tabId" AND t."key" = 'valuasi' AND s."conditionItemId" = 'kategoriProyek';
-- Standar dalam miliar; 3 rasio @2 poin dari 6 x bobot 10% = 3,3333%.
UPDATE "form_item" i SET "rasio" = i."rasio" || '{"satuan":"miliar"}'::jsonb, "score" = 3.3333,
  "label" = CASE i."key"
    WHEN 'rasioAnggaranOutput' THEN 'RARO · anggaran terhadap output'
    WHEN 'rasioAnggaranOutcome' THEN 'RAIRO · anggaran terhadap outcome'
    ELSE 'RROIRO · outcome terhadap output' END
WHERE i."key" IN ('rasioAnggaranOutput','rasioAnggaranOutcome','rasioOutputOutcome') AND i."fieldType" = 'RASIO';
UPDATE "form_tab" t SET "bobot" = 0.1 WHERE t."key" = 'valuasi' AND EXISTS (
  SELECT 1 FROM "form_section" s JOIN "form_item" i ON i."sectionId" = s."id"
  WHERE s."tabId" = t."id" AND i."key" = 'rasioAnggaranOutput');

-- Field kategori per proyek diganti kategori per paket (dibuat otomatis,
-- lihat pemaketan-baku.ts). Isian lama tidak disalin (disetujui di flowchart).
DELETE FROM "form_item" WHERE "key" = 'kategoriProyek';

-- Semua yang tampil di form bisa diatur dari Master Data > Form Proyek:
-- petunjuk isian, lebar per baris, isian Kegiatan, skor evaluasi, dan
-- keterangan tab pindah dari kode ke data.
ALTER TABLE "form_template" ADD COLUMN "tampilSkor" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "form_item" ADD COLUMN "petunjuk" TEXT;

-- Jenis baru, bukan ADD VALUE: nilainya langsung dipakai di transaksi yang sama.
ALTER TYPE "FormFieldWidth" RENAME TO "FormFieldWidth_lama";
CREATE TYPE "FormFieldWidth" AS ENUM ('FULL', 'HALF', 'THIRD', 'QUARTER');
ALTER TABLE "form_item" ALTER COLUMN "width" TYPE "FormFieldWidth" USING ("width"::text::"FormFieldWidth");
DROP TYPE "FormFieldWidth_lama";

-- ===== Lebar isian: aturan per tab di kode jadi lebar per isian =====
-- Tampilan sekarang tidak bergeser: tab Identitas tiga kolom, Kesiapan empat,
-- Aset dan Kinerja serta Evaluasi satu, sisanya dua.
UPDATE "form_item" i SET "width" = CASE
    WHEN t."key" IN ('kinerja','evaluasi')
      OR i."key" IN ('provinceId','latitude','daftarPaket','paketKategori','paketRo','paketIndikatorRo','paketAlokasi','paketLokasi','paketLokasiRo')
      OR (i."width" IS NULL AND (i."fieldType" IN ('FIELDBOX','UPLOAD','CHECKBOX') OR i."thresholdValue" IS NOT NULL))
      THEN 'FULL'
    WHEN t."key" = 'identitas' THEN 'THIRD'
    WHEN t."key" = 'kesiapan' THEN 'QUARTER'
    ELSE 'HALF' END::"FormFieldWidth"
FROM "form_section" s JOIN "form_tab" t ON t."id" = s."tabId"
WHERE s."id" = i."sectionId" AND (i."width" IS NULL OR i."width" = 'HALF');

-- ===== Petunjuk isian =====
UPDATE "form_item" i SET "petunjuk" = v.teks
FROM (VALUES
  ('projectName', 'Contoh: Pembangunan Sumur Air Tanah di Kota Palangkaraya'),
  ('justifikasiProyek', 'Jelaskan alasan/latar belakang pelaksanaan proyek ini'),
  ('paketName', 'Contoh: Pembangunan Bendungan A Paket I')
) AS v(kunci, teks)
WHERE i."key" = v.kunci;

-- ===== Keterangan tab =====
UPDATE "form_tab" t SET "description" = v.teks
FROM (VALUES
  ('identitas', 'Informasi, deskripsi, dan rumusan masalah proyek'),
  ('dasar', 'Sumber usulan proyek, keterangan, dan dokumennya'),
  ('kesiapan', 'Kesiapan dokumen teknis proyek'),
  ('kinerja', 'Kondisi eksisting, pengembangan dari paket, dan totalnya'),
  ('tematik', 'RPJMN, RENSTRA, RENJA, PKPN, dan tagging lainnya'),
  ('pemaketan', 'Paket pekerjaan proyek ini'),
  ('valuasi', 'Rasio anggaran, output, dan outcome per kategori paket. Dihitung otomatis dari Pemaketan'),
  ('evaluasi', 'Skor evaluasi serta catatan Pembina dan SSPSDA'),
  ('lokasi', 'Lokasi proyek di peta dan dokumen pendukung')
) AS v(kunci, teks)
WHERE t."key" = v.kunci AND COALESCE(btrim(t."description"), '') = '';

-- ===== Isian Kegiatan dan Skor evaluasi jadi isian template =====
INSERT INTO "form_section" ("id","tabId","key","label","order")
SELECT gen_random_uuid()::text, t."id", 'evaluasi', 'Evaluasi', 0
FROM "form_tab" t
WHERE t."key" = 'evaluasi' AND NOT EXISTS (SELECT 1 FROM "form_section" s WHERE s."tabId" = t."id");
UPDATE "form_section" s SET "label" = 'Evaluasi'
FROM "form_tab" t WHERE t."id" = s."tabId" AND t."key" = 'evaluasi' AND s."key" = 'catatan' AND s."label" = 'Catatan';

CREATE TEMP TABLE "x_baru" AS
SELECT i."sectionId", 'kegiatanId' AS kunci, 'Kegiatan' AS nama, 'DROPDOWN' AS jenis
FROM "form_item" i WHERE i."key" = 'projectName'
UNION ALL
SELECT p."id", 'skorEvaluasi', 'Skor evaluasi', 'TEXT' FROM (
  SELECT DISTINCT ON (s."tabId") s."id" FROM "form_section" s JOIN "form_tab" t ON t."id" = s."tabId"
  WHERE t."key" = 'evaluasi' ORDER BY s."tabId", s."order", s."id"
) p;
UPDATE "form_item" i SET "order" = i."order" + 1 FROM "x_baru" x WHERE i."sectionId" = x."sectionId";
INSERT INTO "form_item" ("id","sectionId","key","label","fieldType","order","required","width")
SELECT gen_random_uuid()::text, x."sectionId", x.kunci, x.nama, x.jenis::"FormFieldType", 0, x.kunci = 'kegiatanId', 'FULL'
FROM "x_baru" x;
DROP TABLE "x_baru";

-- Skor & bobot 40/30/10/10/10 (docs-planning/skema-skor-bobot.pdf), kegiatan
-- 7691-7694. Skor = bobot % langsung: skor / skor maksimal tab x bobot tab.
-- Rincian skor yang tersimpan; saat proyek disetujui nilainya dikunci.
ALTER TABLE "proyek" ADD COLUMN "rincianSkor" JSONB;

UPDATE "form_tab" t SET "bobot" = v.bobot
FROM "form_template" f, (VALUES ('dasar',0.4),('kesiapan',0.3),('tematik',0.1),('valuasi',0.1),('kinerja',0.1)) AS v(kunci, bobot)
WHERE f."id" = t."templateId" AND f."kegiatanId" IN ('7691','7692','7693','7694') AND t."key" = v.kunci;

-- Nama sumber usulan mengikuti Excel (gabungan 1 baris).
UPDATE "sumber_usulan_proyek" SET "name" = 'RPJMN / Renstra UPT/UNOR/KL' WHERE "name" = 'RENSTRA UPT/UNOR/KL';
UPDATE "sumber_usulan_proyek" SET "name" = 'Kajian Balai / Masterplan / FS' WHERE "name" = 'Kajian Balai / Masterplan';

-- Dasar Pelaksanaan: skor 1 atau 2 dari 11 (Excel); di luar daftar Excel = 0.
-- Label pilihan ikut disamakan dengan master (sebagian sudah usang).
UPDATE "form_item_option" o SET "label" = m."name", "score" = CASE
    WHEN m."name" ~* '^Direktif (Presiden|Menteri|DPR)' THEN 7.2727
    WHEN m."name" ~* '^(Pola dan Rencana|Kajian Balai|RPJMN|Direktif (Direktur Jenderal|Dirjen)|Usulan Pemerintah Daerah)' THEN 3.6364
    ELSE 0 END
FROM "form_item" i, "form_section" s, "form_tab" t, "form_template" f, "sumber_usulan_proyek" m
WHERE i."id" = o."itemId" AND s."id" = i."sectionId" AND t."id" = s."tabId" AND f."id" = t."templateId"
  AND f."kegiatanId" = '7691' AND t."key" = 'dasar' AND i."key" = 'sumber-usulan-proyek' AND m."id" = o."value";

-- Kesiapan Teknis: DED 2, lainnya 1, dari 7.
UPDATE "form_item_option" o SET "score" = CASE WHEN o."score" > 0 THEN CASE WHEN i."key" = 'statusDed' THEN 8.5714 ELSE 4.2857 END ELSE 0 END
FROM "form_item" i, "form_section" s, "form_tab" t, "form_template" f
WHERE i."id" = o."itemId" AND s."id" = i."sectionId" AND t."id" = s."tabId" AND f."id" = t."templateId"
  AND f."kegiatanId" = '7691' AND t."key" = 'kesiapan'
  AND i."key" IN ('statusDed','statusDokumenLingkungan','statusLarap','statusStudiLayak','kewenangan','kebutuhanTanah');

-- Tematik: 9 tagging sama rata.
UPDATE "form_item_option" o SET "score" = 1.1111
FROM "form_item" i, "form_section" s, "form_tab" t, "form_template" f
WHERE i."id" = o."itemId" AND s."id" = i."sectionId" AND t."id" = s."tabId" AND f."id" = t."templateId"
  AND f."kegiatanId" = '7691' AND t."key" = 'tematik'
  AND i."key" IN ('kegiatanPrioritasId','indikatorSasaranProgramId','indikatorSasaranKegiatanId','tematikRenjaId','pkpnId','taggingDinamis');
UPDATE "form_item" i SET "score" = 1.1111
FROM "form_section" s, "form_tab" t, "form_template" f
WHERE s."id" = i."sectionId" AND t."id" = s."tabId" AND f."id" = t."templateId"
  AND f."kegiatanId" = '7691' AND t."key" = 'tematik' AND i."key" IN ('fkb','fkw','mpa');

-- 7692-7694: isian Dasar, Kesiapan, Tematik disamakan dengan 7691. Daftar
-- centang lama DISEMBUNYIKAN (tidak dihapus).
UPDATE "form_section" s SET "isActive" = false, "order" = s."order" + 100
FROM "form_tab" t, "form_template" f
WHERE t."id" = s."tabId" AND f."id" = t."templateId" AND f."kegiatanId" IN ('7692','7693','7694')
  AND t."key" IN ('dasar','kesiapan','tematik') AND s."key" = 'kriteria';

CREATE TEMP TABLE salin_bagian ON COMMIT DROP AS
SELECT s."id" AS asal, gen_random_uuid()::text AS baru, t2."id" AS tab, s."key", s."label", s."order"
FROM "form_section" s
JOIN "form_tab" t ON t."id" = s."tabId" JOIN "form_template" f ON f."id" = t."templateId" AND f."kegiatanId" = '7691'
JOIN "form_template" f2 ON f2."kegiatanId" IN ('7692','7693','7694')
JOIN "form_tab" t2 ON t2."templateId" = f2."id" AND t2."key" = t."key"
WHERE (t."key", s."key") IN (('dasar','sumber-usulan'),('kesiapan','kelengkapan'),('tematik','tematik'))
  AND NOT EXISTS (SELECT 1 FROM "form_section" x WHERE x."tabId" = t2."id" AND x."key" = s."key");
INSERT INTO "form_section" ("id","tabId","key","label","order") SELECT baru, tab, "key", "label", "order" FROM salin_bagian;

CREATE TEMP TABLE salin_item ON COMMIT DROP AS
SELECT i."id" AS asal, gen_random_uuid()::text AS baru, b.baru AS bagian
FROM salin_bagian b JOIN "form_item" i ON i."sectionId" = b.asal AND i."isActive";
INSERT INTO "form_item" ("id","sectionId","key","label","fieldType","order","required","width","score","thresholdValue","conditionItemId","conditionValue","optionSource","optionParentKey","subLabels","rasio","indikator")
SELECT c.baru, c.bagian, i."key", i."label", i."fieldType", i."order", i."required", i."width", i."score", i."thresholdValue", i."conditionItemId", i."conditionValue", i."optionSource", i."optionParentKey", i."subLabels", i."rasio", i."indikator"
FROM salin_item c JOIN "form_item" i ON i."id" = c.asal;
INSERT INTO "form_item_option" ("id","itemId","value","label","order","isActive","score")
SELECT gen_random_uuid()::text, c.baru, o."value", o."label", o."order", o."isActive", o."score"
FROM salin_item c JOIN "form_item_option" o ON o."itemId" = c.asal;

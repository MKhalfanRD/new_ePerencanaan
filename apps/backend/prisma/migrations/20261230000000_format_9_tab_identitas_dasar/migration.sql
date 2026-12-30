-- Form Proyek sembilan tab, bagian 1a: susunan tab, Identitas Proyek, Dasar
-- Pelaksanaan (docs-planning/skema-form-proyek-9-tab.pdf halaman 2, 3, 12).
-- Isian proyek yang sudah ada tidak dihapus: dipindah atau disembunyikan.
ALTER TABLE "form_item" ADD COLUMN "tambahSendiri" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "form_item" ADD COLUMN "lampiran" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "proyek_form_value" ADD COLUMN "rincian" JSONB;
ALTER TABLE "dokumen_pendukung" ADD COLUMN "barisId" VARCHAR(255);
ALTER TABLE "sumber_usulan_proyek" ADD COLUMN "urutan" INTEGER NOT NULL DEFAULT 0;

-- ===== Dokumen dan Catatan dilebur: catatan ke Evaluasi, sisanya ke Visual dan Pelaporan =====
INSERT INTO "form_section" ("id","tabId","key","label","order")
SELECT gen_random_uuid()::text, e."id", 'catatan', 'Catatan',
       COALESCE((SELECT max(s."order") + 1 FROM "form_section" s WHERE s."tabId" = e."id"), 0)
FROM "form_tab" e
WHERE e."key" = 'evaluasi' AND EXISTS (
  SELECT 1 FROM "form_item" i JOIN "form_section" s ON s."id" = i."sectionId" JOIN "form_tab" d ON d."id" = s."tabId"
  WHERE d."templateId" = e."templateId" AND d."key" = 'dokumen' AND i."key" IN ('catatanPembina','catatanSspsda')
);
UPDATE "form_item" i SET "sectionId" = c."id"
FROM "form_section" s, "form_tab" d, "form_tab" e, "form_section" c
WHERE s."id" = i."sectionId" AND d."id" = s."tabId" AND d."key" = 'dokumen'
  AND i."key" IN ('catatanPembina','catatanSspsda')
  AND e."templateId" = d."templateId" AND e."key" = 'evaluasi' AND c."tabId" = e."id" AND c."key" = 'catatan';

UPDATE "form_section" s SET "tabId" = l."id", "order" = s."order" + 100,
  "label" = CASE WHEN EXISTS (SELECT 1 FROM "form_item" i WHERE i."sectionId" = s."id" AND i."key" = 'dokumenPendukung')
            THEN 'Dokumen Pendukung' ELSE s."label" END
FROM "form_tab" d, "form_tab" l
WHERE d."id" = s."tabId" AND d."key" = 'dokumen' AND l."templateId" = d."templateId" AND l."key" = 'lokasi'
  AND EXISTS (SELECT 1 FROM "form_item" i WHERE i."sectionId" = s."id");
DELETE FROM "form_tab" t WHERE t."key" = 'dokumen' AND NOT EXISTS (
  SELECT 1 FROM "form_section" s JOIN "form_item" i ON i."sectionId" = s."id" WHERE s."tabId" = t."id"
);

-- ===== Sembilan tab: urutan dan nama mengikuti Excel =====
UPDATE "form_tab" t SET "order" = v.urut, "label" = v.nama
FROM (VALUES
  ('identitas', 0, 'Identitas Proyek'),
  ('dasar', 1, 'Dasar Pelaksanaan'),
  ('kesiapan', 2, 'Riwayat Pekerjaan dan Kesiapan Pekerjaan'),
  ('kinerja', 3, 'Aset dan Kinerja'),
  ('tematik', 4, 'Tematik'),
  ('pemaketan', 5, 'Pemaketan'),
  ('valuasi', 6, 'Valuasi Proyek'),
  ('evaluasi', 7, 'Evaluasi Proyek'),
  ('lokasi', 8, 'Visual dan Pelaporan')
) AS v(kunci, urut, nama)
WHERE t."key" = v.kunci;

-- ===== Identitas Proyek: Informasi Proyek, Deskripsi Proyek, Rumusan Masalah =====
CREATE TEMP TABLE "x_identitas" AS
SELECT t."id" AS "tabId", t."templateId", s."id" AS "sectionId"
FROM "form_item" i JOIN "form_section" s ON s."id" = i."sectionId" JOIN "form_tab" t ON t."id" = s."tabId"
WHERE t."key" = 'identitas' AND i."key" = 'projectName';

UPDATE "form_section" s SET "order" = s."order" + 10 FROM "x_identitas" x WHERE s."tabId" = x."tabId";
UPDATE "form_section" s SET "order" = 0, "label" = 'Informasi Proyek' FROM "x_identitas" x WHERE s."id" = x."sectionId";
INSERT INTO "form_section" ("id","tabId","key","label","order")
SELECT gen_random_uuid()::text, x."tabId", v.kunci, v.nama, v.urut
FROM "x_identitas" x, (VALUES
  ('deskripsi-proyek', 'Deskripsi Proyek', 1),
  ('rumusan-masalah', 'Rumusan Masalah', 2)
) AS v(kunci, nama, urut);

UPDATE "form_item" i SET "order" = i."order" + 10 FROM "x_identitas" x WHERE i."sectionId" = x."sectionId";
UPDATE "form_item" i SET "order" = v.urut, "label" = COALESCE(v.nama, i."label")
FROM "x_identitas" x, (VALUES ('balaiId', 0, 'Unit Kerja'), ('projectName', 1, NULL), ('wilayahSungaiId', 2, NULL)) AS v(kunci, urut, nama)
WHERE i."sectionId" = x."sectionId" AND i."key" = v.kunci;

INSERT INTO "form_item" ("id","sectionId","key","label","fieldType","order","width")
SELECT gen_random_uuid()::text, s."id", v.kunci, v.nama, 'FIELDBOX', v.urut, 'FULL'
FROM "x_identitas" x
JOIN "form_section" s ON s."tabId" = x."tabId" AND s."key" = 'deskripsi-proyek'
CROSS JOIN (VALUES ('latarBelakang', 'Latar Belakang', 0), ('tujuanProyek', 'Tujuan Proyek', 1)) AS v(kunci, nama, urut);

UPDATE "form_item" i SET "sectionId" = r."id", "order" = 0, "tambahSendiri" = true
FROM "x_identitas" x, "form_section" r, "form_section" s
WHERE i."key" = 'pokokPermasalahan' AND s."id" = i."sectionId" AND s."tabId" = x."tabId"
  AND r."tabId" = x."tabId" AND r."key" = 'rumusan-masalah';

-- Periode terisi otomatis dari tahun paket (proyek.periodeId tetap dipakai).
DELETE FROM "form_item" i USING "form_section" s, "x_identitas" x
WHERE s."id" = i."sectionId" AND s."tabId" = x."tabId" AND i."key" = 'periodeId';
-- Tahun Pelaksanaan Proyek (sudah diisi di paket) & persetujuan (pindah ke tab 8).
UPDATE "form_item" i SET "isActive" = false FROM "form_section" s, "x_identitas" x
WHERE s."id" = i."sectionId" AND s."tabId" = x."tabId"
  AND (i."key" = 'durasi' OR i."label" ILIKE 'Tahun Pelaksanaan Proyek%');
UPDATE "form_section" s SET "isActive" = false FROM "x_identitas" x
WHERE s."tabId" = x."tabId" AND (s."key" = 'persetujuan-proyek' OR s."label" ILIKE 'Persetujuan Proyek%');
DROP TABLE "x_identitas";

-- ===== Dasar Pelaksanaan: centang sumber usulan + keterangan + dokumen per sumber =====
UPDATE "form_item" i SET "isActive" = false FROM "form_section" s, "form_tab" t
WHERE s."id" = i."sectionId" AND t."id" = s."tabId" AND t."key" = 'dasar'
  AND i."key" IN ('justifikasiProyek','sumberUsulanProyek','sumberUsulanLainnya');

CREATE TEMP TABLE "x_sumber" AS
SELECT i."id", i."key", i."sectionId"
FROM "form_item" i JOIN "form_section" s ON s."id" = i."sectionId" JOIN "form_tab" t ON t."id" = s."tabId"
WHERE t."key" = 'dasar' AND i."fieldType" = 'CHECKBOX' AND i."optionSource" = 'sumberUsulan';
UPDATE "form_item" i SET "tambahSendiri" = true, "lampiran" = true, "order" = 0, "width" = 'FULL'
FROM "x_sumber" x WHERE x."id" = i."id";

-- Kolom tambahan per sumber (unggah/teks) diganti keterangan + dokumen bawaan.
CREATE TEMP TABLE "x_anak" AS
SELECT a."id", x."id" AS "induk",
       CASE WHEN a."conditionValue" LIKE '[%' THEN a."conditionValue"::jsonb ->> 0 ELSE a."conditionValue" END AS "pilihan"
FROM "form_item" a JOIN "x_sumber" x ON x."sectionId" = a."sectionId" AND x."key" = a."conditionItemId"
WHERE a."fieldType" IN ('UPLOAD','TEXT','FIELDBOX') AND a."conditionValue" IS NOT NULL
  AND CASE WHEN a."conditionValue" LIKE '[%' THEN jsonb_array_length(a."conditionValue"::jsonb) ELSE 1 END = 1;
UPDATE "dokumen_pendukung" d SET "formItemId" = a."induk", "barisId" = a."pilihan"
FROM "x_anak" a WHERE d."formItemId" = a."id";
UPDATE "proyek_form_value" v SET "rincian" = COALESCE(v."rincian", '{}'::jsonb) || k."isi"
FROM (
  SELECT f."proyekId", a."induk", jsonb_object_agg(a."pilihan", jsonb_build_object('ket', f."valueText")) AS "isi"
  FROM "proyek_form_value" f JOIN "x_anak" a ON a."id" = f."itemId"
  WHERE btrim(COALESCE(f."valueText", '')) <> '' GROUP BY 1, 2
) k
WHERE v."proyekId" = k."proyekId" AND v."itemId" = k."induk";
DELETE FROM "proyek_form_value" f USING "x_anak" a, "proyek_form_value" v
WHERE f."itemId" = a."id" AND v."itemId" = a."induk" AND v."proyekId" = f."proyekId";
DELETE FROM "form_item" i USING "x_anak" a
WHERE i."id" = a."id" AND NOT EXISTS (SELECT 1 FROM "proyek_form_value" f WHERE f."itemId" = a."id");
UPDATE "form_item" i SET "isActive" = false FROM "x_anak" a WHERE i."id" = a."id";
DROP TABLE "x_anak";

-- Nama & urutan sumber mengikuti Excel. Kolom lama proyek menyimpan namanya.
CREATE TEMP TABLE "x_nama" ("lama" TEXT, "baru" TEXT);
INSERT INTO "x_nama" VALUES
  ('Direktif Direktur Jenderal Sumber Daya Air', 'Direktif Dirjen SDA'),
  ('Pola dan Rencana PSDA Wilayah Sungai', 'Pola dan Rencana PSDA');
UPDATE "proyek" p SET "sumberUsulanProyek" = n."baru" FROM "x_nama" n WHERE p."sumberUsulanProyek" = n."lama";
UPDATE "form_item_option" o SET "value" = n."baru", "label" = n."baru"
FROM "x_nama" n, "form_item" i WHERE i."id" = o."itemId" AND i."key" = 'sumberUsulanProyek' AND o."value" = n."lama";
UPDATE "sumber_usulan_proyek" m SET "name" = n."baru" FROM "x_nama" n
WHERE m."name" = n."lama" AND NOT EXISTS (SELECT 1 FROM "sumber_usulan_proyek" z WHERE z."name" = n."baru");
DROP TABLE "x_nama";
UPDATE "sumber_usulan_proyek" SET "urutan" = 100;
INSERT INTO "sumber_usulan_proyek" ("id","name","urutan")
SELECT gen_random_uuid()::text, v.nama, v.urut FROM (VALUES
  ('Pola dan Rencana PSDA', 1),
  ('Kajian Balai / Masterplan / FS', 2),
  ('RPJMN / Renstra UPT/UNOR/KL', 3),
  ('Direktif Dirjen SDA', 4),
  ('Usulan Pemerintah Daerah / DPRD', 5),
  ('Direktif DPR RI', 6),
  ('Direktif Menteri PU', 7),
  ('Direktif Presiden / Program Prioritas Presiden', 8)
) AS v(nama, urut)
ON CONFLICT ("name") DO UPDATE SET "urutan" = EXCLUDED."urutan";
UPDATE "form_item_option" o SET "label" = m."name"
FROM "x_sumber" x, "sumber_usulan_proyek" m WHERE o."itemId" = x."id" AND o."value" = m."id";

-- Masyarakat bukan pilihan lagi; proyek yang sudah mencentangnya menyimpannya
-- sebagai sumber tambahan sendiri (id sama, jadi tagging paket tetap cocok).
UPDATE "proyek_form_value" v SET "rincian" = COALESCE(v."rincian", '{}'::jsonb) || k."isi"
FROM (
  SELECT f."id", jsonb_object_agg(m."id", COALESCE(f."rincian" -> m."id", '{}'::jsonb) || jsonb_build_object('nama', m."name")) AS "isi"
  FROM "proyek_form_value" f JOIN "x_sumber" x ON x."id" = f."itemId"
  JOIN "sumber_usulan_proyek" m ON m."name" ILIKE 'Masyarakat%'
  WHERE CASE WHEN f."valueText" LIKE '[%' THEN f."valueText"::jsonb @> to_jsonb(m."id") ELSE false END
  GROUP BY f."id"
) k
WHERE k."id" = v."id";
DELETE FROM "form_item_option" o USING "x_sumber" x, "sumber_usulan_proyek" m
WHERE o."itemId" = x."id" AND o."value" = m."id" AND m."name" ILIKE 'Masyarakat%';
DELETE FROM "sumber_usulan_proyek" WHERE "name" ILIKE 'Masyarakat%';
DROP TABLE "x_sumber";

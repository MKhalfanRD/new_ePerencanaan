-- Tab Pemaketan: KRO, RO, indikator RO, dan komponen dipilih per tahun, lokasi
-- diisi di paket, dan kotak saldo tidak dipakai lagi. Lihat
-- docs-planning/skema-form-proyek-9-tab.pdf halaman 7, 8, 12.
ALTER TABLE "alokasi"
  ADD COLUMN "roId" VARCHAR(20),
  ADD COLUMN "indikatorRoId" TEXT,
  ADD COLUMN "satuanIro" VARCHAR(50),
  ALTER COLUMN "outputTarget" TYPE DECIMAL(18,4),
  ALTER COLUMN "outcomeTarget" TYPE DECIMAL(18,4);
ALTER TABLE "histori_alokasi"
  ALTER COLUMN "outputTarget" TYPE DECIMAL(18,4),
  ALTER COLUMN "outcomeTarget" TYPE DECIMAL(18,4);
ALTER TABLE "alokasi" ADD CONSTRAINT "alokasi_roId_fkey"
  FOREIGN KEY ("roId") REFERENCES "ro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "alokasi" ADD CONSTRAINT "alokasi_indikatorRoId_fkey"
  FOREIGN KEY ("indikatorRoId") REFERENCES "indikator_ro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "alokasi_roId_idx" ON "alokasi"("roId");
ALTER TABLE "paket" ALTER COLUMN "roId" DROP NOT NULL;

-- ===== Tiap tahun paket punya barisnya sendiri =====
-- Juga tahun yang anggarannya belum diisi, atau yang baru ada realisasinya.
INSERT INTO "alokasi" ("id","paketId","tahun","status","updatedAt")
SELECT gen_random_uuid()::text, x."paketId", x."tahun", 'RENCANA', now()
FROM (
  SELECT "id" AS "paketId",
         generate_series(COALESCE("tahunMulai","tahunSelesai")::int, COALESCE("tahunSelesai","tahunMulai")::int)::smallint AS "tahun"
  FROM "paket"
  UNION
  SELECT "paketId", "tahun" FROM "alokasi"
) x
ON CONFLICT DO NOTHING;

-- RO dan indikator paket disalin ke semua tahunnya.
CREATE TEMP TABLE "x_iro" AS
SELECT DISTINCT ON ("paketId") "id", "paketId", "indikatorRoId", "satuan"
FROM "paket_indikator_ro" ORDER BY "paketId", "order", "id";
UPDATE "alokasi" a SET "roId" = k."roId", "indikatorRoId" = i."indikatorRoId",
  "satuanIro" = COALESCE(i."satuan", NULLIF(a."outcomeUnit", ''))
FROM "paket" k LEFT JOIN "x_iro" i ON i."paketId" = k."id"
WHERE a."paketId" = k."id" AND a."status" = 'RENCANA';
UPDATE "paket" k SET "tahunMulai" = t.awal, "tahunSelesai" = t.akhir, "roId" = NULL
FROM (
  SELECT "paketId", min("tahun") AS awal, max("tahun") AS akhir
  FROM "alokasi" WHERE "status" = 'RENCANA' GROUP BY "paketId"
) t
WHERE t."paketId" = k."id";
DELETE FROM "paket_indikator_ro" i USING "x_iro" x, "paket" k
WHERE i."id" = x."id" AND k."id" = x."paketId" AND k."roId" IS NULL;

-- ===== Lokasi: yang mengikuti proyek mendapat salinannya =====
-- Proyek tanpa lokasi: dipakai lokasi alokasi format lama, kalau ada.
UPDATE "paket" k SET
  "tipeKoordinat" = l."tipeKoordinat",
  "latitude" = CASE WHEN l."tipeKoordinat" = 'TITIK' THEN l."latitude" END,
  "longitude" = CASE WHEN l."tipeKoordinat" = 'TITIK' THEN l."longitude" END,
  "coordinates" = CASE WHEN l."tipeKoordinat" <> 'TITIK' THEN l."coordinates" END,
  "provinceId" = l."provinceId", "provinceName" = l."provinceName",
  "cityId" = l."cityId", "cityName" = l."cityName",
  "districtId" = l."districtId", "districtName" = l."districtName",
  "villageId" = l."villageId", "villageName" = l."villageName"
FROM (
  SELECT DISTINCT ON (x."paketId") x.*
  FROM (
    SELECT k."id" AS "paketId", 0 AS urut, p."tipeKoordinat", p."latitude", p."longitude", p."coordinates",
           p."provinceId", p."provinceName", p."cityId", p."cityName",
           p."districtId", p."districtName", p."villageId", p."villageName"
    FROM "paket" k JOIN "proyek" p ON p."id" = k."proyekId"
    UNION ALL
    SELECT a."paketId", a."tahun", l."tipeKoordinat", l."latitude", l."longitude", l."coordinates",
           l."provinceId", l."provinceName", l."cityId", l."cityName",
           l."districtId", l."districtName", l."villageId", l."villageName"
    FROM "lokasi_alokasi" l JOIN "alokasi" a ON a."id" = l."alokasiId"
  ) x
  WHERE x."latitude" IS NOT NULL
     OR CASE WHEN jsonb_typeof(x."coordinates") = 'array' THEN jsonb_array_length(x."coordinates") > 0 END
     OR COALESCE(x."provinceName", x."cityName", x."districtName", x."villageName") IS NOT NULL
  ORDER BY x."paketId", x.urut
) l
WHERE l."paketId" = k."id" AND k."lokasiSamaProyek";
ALTER TABLE "paket" DROP COLUMN "lokasiSamaProyek";

-- ===== Form: isian per tahun di bagiannya sendiri =====
-- Isian yang belum ada (komponen, volume, sumber dana) dibuat aplikasi saat
-- form dibuka, lihat src/master/isian-baku.ts.
CREATE TEMP TABLE "x_item" AS
SELECT i."id", i."key", i."sectionId", s."tabId", s."key" AS "bagian", s."order" AS "urutBagian"
FROM "form_item" i JOIN "form_section" s ON s."id" = i."sectionId" JOIN "form_tab" t ON t."id" = s."tabId"
WHERE t."key" = 'pemaketan';

UPDATE "form_section" s SET "order" = s."order" + 1 FROM "x_item" x
WHERE x."key" = 'paketRo' AND s."tabId" = x."tabId" AND s."order" > x."urutBagian";
INSERT INTO "form_section" ("id","tabId","key","label","order","perPaket")
SELECT gen_random_uuid()::text, "tabId", 'tahun-paket', '2. Informasi pelaksanaan tahunan', "urutBagian" + 1, true
FROM "x_item" WHERE "key" = 'paketRo';
UPDATE "form_item" i SET "sectionId" = s."id", "conditionItemId" = NULL, "conditionValue" = NULL
FROM "x_item" x JOIN "form_section" s ON s."tabId" = x."tabId" AND s."key" = 'tahun-paket'
WHERE i."id" = x."id" AND x."key" IN ('paketRo','paketIndikatorRo');

UPDATE "form_item" i SET "sectionId" = d."sectionId", "order" = -1
FROM "x_item" x JOIN "x_item" d ON d."tabId" = x."tabId" AND d."key" = 'daftarPaket'
WHERE i."id" = x."id" AND x."key" = 'satkerBolehUbahPaket' AND x."bagian" = 'saldo-proyek';
DELETE FROM "form_item" i USING "x_item" x
WHERE i."id" = x."id" AND x."key" IN ('paketTahun','paketAlokasi','saldoVolumeRo','saldoVolumeIro');
DELETE FROM "form_section" s USING "form_tab" t
WHERE t."id" = s."tabId" AND t."key" = 'pemaketan' AND s."key" = 'saldo-proyek'
  AND NOT EXISTS (SELECT 1 FROM "form_item" i WHERE i."sectionId" = s."id");

-- Nama, lebar, dan urutan yang masih bawaan mengikuti susunan yang baru.
UPDATE "form_section" s SET "label" = '1. Usulan paket' FROM "form_tab" t
WHERE t."id" = s."tabId" AND t."key" = 'pemaketan' AND s."key" = 'data-paket' AND lower(s."label") = 'data paket';
UPDATE "form_item" i SET "label" = v.baru
FROM "x_item" x, (VALUES
  ('satkerBolehUbahPaket', 'Satker boleh membuat & mengubah paket', 'Satker boleh membuat dan mengubah paket'),
  ('paketName', 'Nama paket', 'Nama Paket'),
  ('paketKategori', 'Kategori paket', 'Kategori Paket'),
  ('paketLokasi', 'Lokasi paket', 'Lokasi Paket'),
  ('paketRo', 'RO (Rincian Output)', 'RO'),
  ('paketRo', 'KRO / RO', 'RO'),
  ('paketIndikatorRo', 'Indikator RO (IRO)', 'Indikator RO'),
  ('paketTagMasalah', 'Pokok permasalahan', 'Pokok Permasalahan'),
  ('paketTagDokumen', 'Dokumen teknis', 'Dokumen Teknis'),
  ('paketTagDasar', 'Dasar pelaksanaan', 'Dasar Pelaksanaan')
) AS v(kunci, lama, baru)
WHERE i."id" = x."id" AND x."key" = v.kunci AND i."label" = v.lama;
UPDATE "form_item" i SET "order" = v.urut, "width" = 'HALF'
FROM "x_item" x, (VALUES
  ('data-paket', 'paketName', 0), ('data-paket', 'paketSatker', 1), ('data-paket', 'paketKategori', 2), ('data-paket', 'paketLokasi', 3),
  ('tagging-paket', 'paketTagMasalah', 0), ('tagging-paket', 'paketTagDasar', 1), ('tagging-paket', 'paketTagDokumen', 2), ('tagging-paket', 'paketTagTematik', 3)
) AS v(bagian, kunci, urut)
WHERE i."id" = x."id" AND x."bagian" = v.bagian AND x."key" = v.kunci;
UPDATE "form_item" i SET "width" = 'HALF' FROM "x_item" x WHERE i."id" = x."id" AND x."key" = 'paketIndikatorRo';
UPDATE "form_item" i SET "isActive" = false FROM "x_item" x WHERE i."id" = x."id" AND x."key" = 'paketLokasiRo';

DROP TABLE "x_iro", "x_item";

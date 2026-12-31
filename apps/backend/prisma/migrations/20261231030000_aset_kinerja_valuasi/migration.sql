-- Tab "Aset dan Kinerja" dan "Valuasi Proyek" mengikuti Excel terbaru dan
-- jawaban penyusunnya (docs-planning/skema-form-proyek-9-tab.pdf hal. 5 dan 9).
-- Hanya nilai yang masih bawaan yang diganti; setelan admin dibiarkan.

-- Nama bagian dan isian kegiatan 7691.
UPDATE "form_section" s SET "label" = v.baru
FROM "form_tab" t, "form_template" f, (VALUES
  ('Aset · Rehabilitasi jaringan irigasi', 'Aset · Rehabilitasi daerah irigasi'),
  ('Kinerja · Kinerja infrastruktur', 'Kinerja infrastruktur'),
  ('Kinerja · Indeks pertanaman', 'Indeks pertanaman')
) AS v(lama, baru)
WHERE t."id" = s."tabId" AND t."key" = 'kinerja' AND f."id" = t."templateId" AND f."kegiatanId" = '7691' AND s."label" = v.lama;

UPDATE "form_tab" t SET "description" = 'Kondisi eksisting, angka dari paket, dan totalnya'
FROM "form_template" f
WHERE f."id" = t."templateId" AND t."key" = 'kinerja' AND t."description" = 'Kondisi eksisting, pengembangan dari paket, dan totalnya';

CREATE TEMP TABLE "x_indikator" AS
SELECT i."id", i."key", i."label", i."indikator" AS cfg, f."kegiatanId" AS keg
FROM "form_item" i
JOIN "form_section" s ON s."id" = i."sectionId"
JOIN "form_tab" t ON t."id" = s."tabId" AND t."key" = 'kinerja'
JOIN "form_template" f ON f."id" = t."templateId" AND f."kegiatanId" IN ('7691','7692','7693','7694')
WHERE i."fieldType" = 'INDIKATOR' AND i."indikator" IS NOT NULL;

UPDATE "form_item" i SET "label" = v.baru
FROM "x_indikator" x, (VALUES
  ('indikator21', 'IKSI (rehabilitasi irigasi)', 'IKSI (Rehabilitasi irigasi)'),
  ('indikator23', 'IP padi saja', 'IP Padi only'),
  ('indikator24', 'IP campuran', 'IP Campuran')
) AS v(kunci, lama, baru)
WHERE i."id" = x."id" AND x.keg = '7691' AND x."key" = v.kunci AND x."label" = v.lama;

-- Kategori paket yang mengisi: Luas Baku dari K.1, bendung direhabilitasi dari K.6 dan K.7.
UPDATE "form_item" i SET "indikator" = jsonb_set(i."indikator", '{kategori}', v.baru::jsonb)
FROM "x_indikator" x, (VALUES
  ('indikator01', '[]', '["7691.K.1"]'),
  ('indikator15', '["7691.K.6"]', '["7691.K.6", "7691.K.7"]')
) AS v(kunci, lama, baru)
WHERE i."id" = x."id" AND x.keg = '7691' AND x."key" = v.kunci AND i."indikator"->'kategori' = v.lama::jsonb;

-- Persen dan indeks: totalnya nilai dari paket paling akhir. Sisanya dijumlahkan
-- dari paket; tidak ada lagi tambahan yang diketik di proyek.
UPDATE "form_item" i SET "indikator" = jsonb_set(i."indikator", '{gabung}', to_jsonb(v.baru))
FROM "x_indikator" x, (VALUES
  ('7691', 'indikator20', 'AKHIR'), ('7691', 'indikator21', 'AKHIR'), ('7691', 'indikator22', 'AKHIR'),
  ('7691', 'indikator23', 'AKHIR'), ('7691', 'indikator24', 'AKHIR'),
  ('7692', 'indikator14', 'JUMLAH'), ('7692', 'indikator15', 'JUMLAH'), ('7692', 'indikator16', 'JUMLAH'),
  ('7693', 'indikator06', 'AKHIR'), ('7693', 'indikator08', 'JUMLAH'), ('7693', 'indikator11', 'AKHIR'),
  ('7693', 'indikator12', 'AKHIR'), ('7693', 'indikator13', 'AKHIR'), ('7693', 'indikator14', 'AKHIR'),
  ('7694', 'indikator17', 'AKHIR'), ('7694', 'indikator18', 'AKHIR'), ('7694', 'indikator21', 'AKHIR')
) AS v(keg, kunci, baru)
WHERE i."id" = x."id" AND x.keg = v.keg AND x."key" = v.kunci AND x.cfg->>'gabung' = 'PROYEK';

-- Satuan belum final: dikosongkan, admin mengisinya di Form Proyek.
UPDATE "form_item" i SET "indikator" = jsonb_set(i."indikator", '{satuan}', '""')
FROM "x_indikator" x
WHERE i."id" = x."id" AND x.cfg->>'satuan' IN
  ('Ha','Unit','Km','%','Tahun','m³','Jam','m/tahun','m³/detik','Rp miliar','Juta m³','L/detik','MW');

DROP TABLE "x_indikator";

-- Standar rasio Valuasi: nilai dan satuannya ("miliar/Km", "Ha/Km") per kategori.
ALTER TABLE "kategori_proyek"
  ADD COLUMN "raroSatuan" VARCHAR(60),
  ADD COLUMN "rairoSatuan" VARCHAR(60),
  ADD COLUMN "rroiroSatuan" VARCHAR(60);

-- Standar bawaan belum resmi: dikosongkan, admin mengisinya di Kategori Paket.
UPDATE "kategori_proyek" k SET "raro" = NULL, "rairo" = NULL, "rroiro" = NULL
FROM (VALUES ('7691.K.1', 20, 1), ('7691.K.2', 4.5, 0.1), ('7691.K.3', 4.5, 0.1), ('7691.K.4', 4.5, 0.1)) AS v(kode, raro, rairo)
WHERE k."kode" = v.kode AND k."raro" = v.raro AND k."rairo" = v.rairo AND k."rroiro" = 30;

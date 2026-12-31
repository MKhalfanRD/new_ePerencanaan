-- Tab Visual dan Pelaporan: lokasi semua paket di satu peta, unduhan data, dan
-- dokumen pendukung. Lihat docs-planning/skema-form-proyek-9-tab.pdf halaman
-- 10 dan 12. Isian barunya dibuat aplikasi saat form dibuka, lihat
-- src/master/isian-baku.ts.

-- Lokasi diisi di tiap paket (disalin di 20261231020000_paket_per_tahun).
-- Isian lokasi proyek disembunyikan, datanya tetap ada.
UPDATE "form_item" SET "isActive" = false WHERE "key" IN ('latitude', 'provinceId');

-- Nama yang masih bawaan mengikuti susunan baru.
UPDATE "form_tab" SET "description" = 'Lokasi semua paket, unduhan data, dan dokumen pendukung'
WHERE "key" = 'lokasi' AND "description" = 'Lokasi proyek di peta dan dokumen pendukung';
UPDATE "form_section" s SET "label" = v.baru
FROM "form_tab" t, (VALUES
  ('lokasi', 'lokasi proyek', 'Lokasi'),
  ('dokumen', 'dokumen pendukung', 'Dokumen pendukung')
) AS v(kunci, lama, baru)
WHERE t."id" = s."tabId" AND t."key" = 'lokasi' AND s."key" = v.kunci AND lower(s."label") = v.lama;
UPDATE "form_item" SET "label" = 'Dokumen pendukung'
WHERE "key" = 'dokumenPendukung' AND "label" = 'Dokumen Pendukung';

-- Bagian tab Evaluasi yang dibuat dengan kunci lain, supaya isian persetujuan
-- yang belum ada dibuat di bagian yang sama.
UPDATE "form_section" s SET "key" = 'catatan'
FROM "form_tab" t
WHERE t."id" = s."tabId" AND t."key" = 'evaluasi' AND s."key" = 'evaluasi'
  AND NOT EXISTS (SELECT 1 FROM "form_section" x WHERE x."tabId" = s."tabId" AND x."key" = 'catatan');

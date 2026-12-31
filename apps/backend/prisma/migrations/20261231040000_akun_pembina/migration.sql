-- Role Pembina untuk setiap kegiatan: mengisi proyek di kegiatannya dan
-- memeriksanya (docs-planning/skema-form-proyek-9-tab.pdf hal. 10 dan 13).
-- Penggunanya dibuat admin di menu Pengguna.
INSERT INTO "roles" ("id", "code", "name", "baseRole", "kegiatanId", "updatedAt")
SELECT 'pembina-' || k."id", 'PEMBINA_' || k."id", 'Pembina ' || k."id", 'PEMBINA', k."id", CURRENT_TIMESTAMP
FROM "kegiatan" k
ON CONFLICT DO NOTHING;

-- Tab Evaluasi: catatan sekarang datang dari hasil pemeriksaan. Nama yang sudah
-- diganti admin dibiarkan.
UPDATE "form_item" SET "label" = 'Catatan dan persetujuan Pembina' WHERE "key" = 'catatanPembina' AND "label" = 'Catatan Pembina';
UPDATE "form_item" SET "label" = 'Catatan dan persetujuan SSPSDA' WHERE "key" = 'catatanSspsda' AND "label" = 'Catatan SSPSDA';
UPDATE "form_item" SET "required" = false WHERE "key" IN ('catatanPembina', 'catatanSspsda');
UPDATE "form_tab" SET "description" = 'Skor evaluasi serta persetujuan Pembina dan SSPSDA'
WHERE "key" = 'evaluasi' AND "description" = 'Skor evaluasi serta catatan Pembina dan SSPSDA';

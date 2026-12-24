-- Tagging Paket (docs-planning/flowchart-kategori-tagging-aset.pdf, bagian 2).
-- Isian "Pokok Permasalahan" di tab Identitas, pilihannya dari sheet PROYEK
-- 7691-7694. Field biasa: label, pilihan & urutan bisa diubah dari kanvas.
-- Field centang di paket dibuat otomatis saat template dimuat (pemaketan-baku.ts).
INSERT INTO "form_item" ("id","sectionId","key","label","fieldType","order","width")
SELECT gen_random_uuid()::text, s."id", 'pokokPermasalahan', 'Pokok Permasalahan', 'CHECKBOX',
       COALESCE((SELECT max(i."order") + 1 FROM "form_item" i WHERE i."sectionId" = s."id"), 0), 'FULL'
FROM "form_template" f
JOIN "form_tab" t ON t."templateId" = f."id" AND t."key" = 'identitas'
JOIN LATERAL (
  SELECT x."id" FROM "form_section" x WHERE x."tabId" = t."id" ORDER BY x."order", x."id" LIMIT 1
) s ON true
WHERE f."kegiatanId" IN ('7691','7692','7693','7694')
  AND NOT EXISTS (
    SELECT 1 FROM "form_item" i JOIN "form_section" s2 ON s2."id" = i."sectionId"
    JOIN "form_tab" t2 ON t2."id" = s2."tabId"
    WHERE t2."templateId" = f."id" AND i."key" = 'pokokPermasalahan'
  );

INSERT INTO "form_item_option" ("id","itemId","value","label","order")
SELECT gen_random_uuid()::text, i."id", v.nama, v.nama, v.urut
FROM (VALUES
  ('7691', 'Penurunan kinerja pengairan (efisiensi irigasi)', 0),
  ('7691', 'Belum tercapainya layanan luas baku sawah (ekstensifikasi)', 1),
  ('7691', 'Indeks pertanaman yang belum optimal', 2),
  ('7691', 'Tata kelola air irigasi', 3),
  ('7692', 'Bahaya dari luas genangan banjir', 0),
  ('7692', 'Penurunan kapasitas drainase sungai atau saluran drainase', 1),
  ('7692', 'Kerusakan badan sungai', 2),
  ('7692', 'Tingkat prediksi kejadian banjir', 3),
  ('7693', 'Keandalan ketersediaan air', 0),
  ('7693', 'Pengendalian aliran sungai', 1),
  ('7694', 'Pemenuhan kebutuhan air baku', 0),
  ('7694', 'Pemerataan penyediaan air baku', 1),
  ('7694', 'Keandalan ketersediaan air baku', 2),
  ('7694', 'Keberlanjutan sumber-sumber air baku', 3)
) AS v(keg, nama, urut)
JOIN "form_template" f ON f."kegiatanId" = v.keg
JOIN "form_tab" t ON t."templateId" = f."id" AND t."key" = 'identitas'
JOIN "form_section" s ON s."tabId" = t."id"
JOIN "form_item" i ON i."sectionId" = s."id" AND i."key" = 'pokokPermasalahan'
WHERE NOT EXISTS (SELECT 1 FROM "form_item_option" o WHERE o."itemId" = i."id" AND o."value" = v.nama);

-- Tab "Aset dan Kinerja" (docs-planning/flowchart-kategori-tagging-aset.pdf,
-- bagian 3): indikator dari sheet PROYEK 7691-7694, kategori sesuai kolom
-- "Kategori". Satuan tidak disebut di Excel; diisi satuan yang lazim dan bisa
-- diubah di kanvas. Kriteria centang lama DISEMBUNYIKAN (isian tidak dihapus).
UPDATE "form_section" s SET "isActive" = false, "order" = s."order" + 100
FROM "form_tab" t JOIN "form_template" f ON f."id" = t."templateId"
WHERE s."tabId" = t."id" AND t."key" = 'kinerja' AND f."kegiatanId" IN ('7691','7692','7693','7694');

UPDATE "form_tab" t SET "label" = 'Aset dan Kinerja', "description" = NULL
FROM "form_template" f
WHERE f."id" = t."templateId" AND t."key" = 'kinerja' AND f."kegiatanId" IN ('7691','7692','7693','7694');

INSERT INTO "form_section" ("id","tabId","key","label","order")
SELECT gen_random_uuid()::text, t."id", 'indikator-' || v.urut, v.label, v.urut
FROM (VALUES
  ('7691', 0, 'Aset · Luas kawasan pertanian'),
  ('7691', 1, 'Aset · Bendung dan suplesi'),
  ('7691', 2, 'Aset · Pembangunan jaringan irigasi'),
  ('7691', 3, 'Aset · Rehabilitasi jaringan irigasi'),
  ('7691', 4, 'Kinerja · Kinerja infrastruktur'),
  ('7691', 5, 'Kinerja · Indeks pertanaman'),
  ('7692', 0, 'Aset · Panjang infrastruktur pengendalian daya rusak air'),
  ('7692', 1, 'Aset · Unit infrastruktur pengendalian daya rusak air'),
  ('7692', 2, 'Kinerja · Penurunan luas kawasan terdampak daya rusak air'),
  ('7692', 3, 'Kinerja · Efektivitas pengendalian daya rusak air'),
  ('7692', 4, 'Kinerja · Peningkatan nilai kawasan terlindungi daya rusak air'),
  ('7693', 0, 'Aset · Bendungan'),
  ('7693', 1, 'Aset · Tampungan alami'),
  ('7693', 2, 'Kinerja · Potensi pemanfaatan bendungan'),
  ('7693', 3, 'Kinerja · Kinerja bendungan'),
  ('7693', 4, 'Kinerja · Konservasi tampungan air alami'),
  ('7694', 0, 'Aset · Prasarana air baku'),
  ('7694', 1, 'Aset · Prasarana air tanah'),
  ('7694', 2, 'Aset · Rehabilitasi air tanah dan air baku'),
  ('7694', 3, 'Kinerja · Layanan air tanah dan air baku'),
  ('7694', 4, 'Kinerja · Layanan air tanah untuk irigasi (JIAT)')
) AS v(keg, urut, label)
JOIN "form_template" f ON f."kegiatanId" = v.keg
JOIN "form_tab" t ON t."templateId" = f."id" AND t."key" = 'kinerja';

INSERT INTO "form_item" ("id","sectionId","key","label","fieldType","order","width","indikator")
SELECT gen_random_uuid()::text, s."id", v.kunci, v.label, 'INDIKATOR', v.urut, 'FULL', v.cfg::jsonb
FROM (VALUES
  ('7691', 0, 0, 'indikator01', 'Luas Baku', '{"satuan": "Ha", "kategori": [], "gabung": "JUMLAH"}'),
  ('7691', 0, 1, 'indikator02', 'Luas Potensial', '{"satuan": "Ha", "kategori": ["7691.K.1"], "gabung": "JUMLAH"}'),
  ('7691', 0, 2, 'indikator03', 'Luas Fungsional', '{"satuan": "Ha", "kategori": ["7691.K.12"], "gabung": "JUMLAH"}'),
  ('7691', 0, 3, 'indikator04', 'Luas Baku Sawah', '{"satuan": "Ha", "kategori": ["7691.K.1"], "gabung": "JUMLAH"}'),
  ('7691', 1, 0, 'indikator05', 'Jumlah Bendung Irigasi', '{"satuan": "Unit", "kategori": ["7691.K.5"], "gabung": "JUMLAH"}'),
  ('7691', 1, 1, 'indikator06', 'Jumlah Jaringan Suplesi', '{"satuan": "Unit", "kategori": ["7691.K.8", "7691.K.10"], "gabung": "JUMLAH"}'),
  ('7691', 1, 2, 'indikator07', 'Jumlah Jaringan Drainase/Pembuang', '{"satuan": "Unit", "kategori": ["7691.K.8", "7691.K.10"], "gabung": "JUMLAH"}'),
  ('7691', 1, 3, 'indikator08', 'Jumlah Embung Pertanian', '{"satuan": "Unit", "kategori": ["7691.K.8", "7691.K.10"], "gabung": "JUMLAH"}'),
  ('7691', 1, 4, 'indikator09', 'Jumlah Sumur dan Pompa', '{"satuan": "Unit", "kategori": ["7691.K.8", "7691.K.10"], "gabung": "JUMLAH"}'),
  ('7691', 2, 0, 'indikator10', 'Panjang Saluran Primer', '{"satuan": "Km", "kategori": ["7691.K.1"], "gabung": "JUMLAH"}'),
  ('7691', 2, 1, 'indikator11', 'Panjang Saluran Sekunder', '{"satuan": "Km", "kategori": ["7691.K.1"], "gabung": "JUMLAH"}'),
  ('7691', 2, 2, 'indikator12', 'Panjang Saluran Tersier', '{"satuan": "Km", "kategori": ["7691.K.12"], "gabung": "JUMLAH"}'),
  ('7691', 3, 0, 'indikator13', 'Panjang Saluran Primer', '{"satuan": "Km", "kategori": ["7691.K.2", "7691.K.3", "7691.K.4"], "gabung": "JUMLAH"}'),
  ('7691', 3, 1, 'indikator14', 'Panjang Saluran Sekunder', '{"satuan": "Km", "kategori": ["7691.K.2", "7691.K.3", "7691.K.4"], "gabung": "JUMLAH"}'),
  ('7691', 3, 2, 'indikator15', 'Jumlah Bendung Irigasi', '{"satuan": "Unit", "kategori": ["7691.K.6"], "gabung": "JUMLAH"}'),
  ('7691', 3, 3, 'indikator16', 'Jumlah Jaringan Suplesi', '{"satuan": "Unit", "kategori": ["7691.K.9", "7691.K.11"], "gabung": "JUMLAH"}'),
  ('7691', 3, 4, 'indikator17', 'Jumlah Jaringan Drainase/Pembuang', '{"satuan": "Unit", "kategori": ["7691.K.9", "7691.K.11"], "gabung": "JUMLAH"}'),
  ('7691', 3, 5, 'indikator18', 'Jumlah Embung Pertanian', '{"satuan": "Unit", "kategori": ["7691.K.9", "7691.K.11"], "gabung": "JUMLAH"}'),
  ('7691', 3, 6, 'indikator19', 'Jumlah Sumur dan Pompa', '{"satuan": "Unit", "kategori": ["7691.K.9", "7691.K.11"], "gabung": "JUMLAH"}'),
  ('7691', 4, 0, 'indikator20', 'Efisiensi irigasi', '{"satuan": "%", "kategori": ["7691.K.2", "7691.K.3", "7691.K.4"], "gabung": "PROYEK"}'),
  ('7691', 4, 1, 'indikator21', 'IKSI (rehabilitasi irigasi)', '{"satuan": "%", "kategori": ["7691.K.2", "7691.K.3", "7691.K.4"], "gabung": "PROYEK"}'),
  ('7691', 4, 2, 'indikator22', 'Tingkat usia layanan', '{"satuan": "Tahun", "kategori": ["7691.K.2", "7691.K.3", "7691.K.4"], "gabung": "PROYEK"}'),
  ('7691', 5, 0, 'indikator23', 'IP padi saja', '{"satuan": "%", "kategori": ["7691.K.2", "7691.K.3", "7691.K.4"], "gabung": "PROYEK"}'),
  ('7691', 5, 1, 'indikator24', 'IP campuran', '{"satuan": "%", "kategori": ["7691.K.2", "7691.K.3", "7691.K.4"], "gabung": "PROYEK"}'),
  ('7692', 0, 0, 'indikator01', 'Panjang pengendali banjir di sungai', '{"satuan": "Km", "kategori": ["7692.K.1"], "gabung": "JUMLAH"}'),
  ('7692', 0, 1, 'indikator02', 'Panjang kanal/sodetan pengendali banjir (saluran buatan)', '{"satuan": "Km", "kategori": ["7692.K.1"], "gabung": "JUMLAH"}'),
  ('7692', 0, 2, 'indikator03', 'Panjang pengaman pantai', '{"satuan": "Km", "kategori": ["7692.K.3"], "gabung": "JUMLAH"}'),
  ('7692', 1, 0, 'indikator04', 'Jumlah Kolam Retensi', '{"satuan": "Unit", "kategori": ["7692.K.2"], "gabung": "JUMLAH"}'),
  ('7692', 1, 1, 'indikator05', 'Jumlah Pompa Banjir', '{"satuan": "Unit", "kategori": ["7692.K.2"], "gabung": "JUMLAH"}'),
  ('7692', 1, 2, 'indikator06', 'Jumlah Bendung Gerak dan Pintu Air', '{"satuan": "Unit", "kategori": ["7692.K.2"], "gabung": "JUMLAH"}'),
  ('7692', 1, 3, 'indikator07', 'Jumlah Sabo Dam', '{"satuan": "Unit", "kategori": ["7692.K.5"], "gabung": "JUMLAH"}'),
  ('7692', 1, 4, 'indikator08', 'Jumlah Check Dam atau Groundsill', '{"satuan": "Unit", "kategori": ["7692.K.5"], "gabung": "JUMLAH"}'),
  ('7692', 2, 0, 'indikator09', 'Luas kawasan terdampak banjir kala ulang < 20 tahunan', '{"satuan": "Ha", "kategori": ["7692.K.1", "7692.K.2"], "gabung": "JUMLAH", "turun": true}'),
  ('7692', 2, 1, 'indikator10', 'Luas kawasan terdampak banjir kala ulang > 20 tahunan', '{"satuan": "Ha", "kategori": ["7692.K.1", "7692.K.2"], "gabung": "JUMLAH", "turun": true}'),
  ('7692', 2, 2, 'indikator11', 'Luas kawasan terdampak gelombang laut kala ulang < 20 tahunan', '{"satuan": "Ha", "kategori": ["7692.K.3", "7692.K.4"], "gabung": "JUMLAH", "turun": true}'),
  ('7692', 2, 3, 'indikator12', 'Luas kawasan terdampak gelombang laut kala ulang > 20 tahunan', '{"satuan": "Ha", "kategori": ["7692.K.3", "7692.K.4"], "gabung": "JUMLAH", "turun": true}'),
  ('7692', 2, 4, 'indikator13', 'Volume pengendalian lahar dan sedimen', '{"satuan": "m³", "kategori": ["7692.K.5"], "gabung": "JUMLAH"}'),
  ('7692', 3, 0, 'indikator14', 'Waktu surut banjir', '{"satuan": "Jam", "kategori": ["7692.K.1", "7692.K.2", "7692.K.3", "7692.K.4"], "gabung": "PROYEK", "turun": true}'),
  ('7692', 3, 1, 'indikator15', 'Tingkat erosi sungai/pantai', '{"satuan": "m/tahun", "kategori": ["7692.K.1", "7692.K.2", "7692.K.3", "7692.K.4", "7692.K.5"], "gabung": "PROYEK", "turun": true}'),
  ('7692', 3, 2, 'indikator16', 'Kapasitas drainase (alami/buatan) terhadap banjir kala ulang 20 tahunan', '{"satuan": "m³/detik", "kategori": ["7692.K.1", "7692.K.2", "7692.K.3", "7692.K.4"], "gabung": "PROYEK"}'),
  ('7692', 4, 0, 'indikator17', 'Land value capture (nilai tambah harga tanah)', '{"satuan": "Rp miliar", "kategori": ["7692.K.1", "7692.K.2", "7692.K.3", "7692.K.4", "7692.K.5"], "gabung": "JUMLAH"}'),
  ('7692', 4, 1, 'indikator18', 'Avoidance cost (nilai kerugian yang dihindari)', '{"satuan": "Rp miliar", "kategori": ["7692.K.1", "7692.K.2", "7692.K.3", "7692.K.4", "7692.K.5"], "gabung": "JUMLAH"}'),
  ('7692', 4, 2, 'indikator19', 'Perlindungan ekosistem / nature based solution', '{"satuan": "Ha", "kategori": ["7692.K.1", "7692.K.2", "7692.K.3", "7692.K.4", "7692.K.5"], "gabung": "JUMLAH"}'),
  ('7693', 0, 0, 'indikator01', 'Jumlah Bendungan yang ditangani', '{"satuan": "Unit", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "JUMLAH"}'),
  ('7693', 0, 1, 'indikator02', 'Total kapasitas tampung air', '{"satuan": "Juta m³", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "JUMLAH"}'),
  ('7693', 1, 0, 'indikator03', 'Jumlah Danau yang ditangani', '{"satuan": "Unit", "kategori": ["7693.K.4"], "gabung": "JUMLAH"}'),
  ('7693', 1, 1, 'indikator04', 'Jumlah Situ atau tampungan skala kecil alami yang ditangani', '{"satuan": "Unit", "kategori": ["7693.K.5"], "gabung": "JUMLAH"}'),
  ('7693', 2, 0, 'indikator05', 'Potensi luas layanan irigasi', '{"satuan": "Ha", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "JUMLAH", "tanpaEksisting": true}'),
  ('7693', 2, 1, 'indikator06', 'Potensi peningkatan indeks pertanaman (IP)', '{"satuan": "%", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "PROYEK", "tanpaEksisting": true}'),
  ('7693', 2, 2, 'indikator07', 'Potensi kapasitas air baku', '{"satuan": "L/detik", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "JUMLAH", "tanpaEksisting": true}'),
  ('7693', 2, 3, 'indikator08', 'Potensi reduksi banjir', '{"satuan": "m³/detik", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "PROYEK", "tanpaEksisting": true}'),
  ('7693', 2, 4, 'indikator09', 'Potensi pembangkitan energi', '{"satuan": "MW", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "JUMLAH", "tanpaEksisting": true}'),
  ('7693', 2, 5, 'indikator10', 'Potensi tambahan ekonomi lainnya', '{"satuan": "Rp miliar", "kategori": ["7693.K.1", "7693.K.2", "7693.K.3"], "gabung": "JUMLAH", "tanpaEksisting": true}'),
  ('7693', 3, 0, 'indikator11', 'Tingkat keamanan bendungan', '{"satuan": "%", "kategori": ["7693.K.2", "7693.K.3"], "gabung": "PROYEK"}'),
  ('7693', 3, 1, 'indikator12', 'Tingkat layanan bendungan', '{"satuan": "%", "kategori": ["7693.K.2", "7693.K.3"], "gabung": "PROYEK"}'),
  ('7693', 4, 0, 'indikator13', 'Tingkat keberlangsungan tampungan air alami', '{"satuan": "%", "kategori": ["7693.K.4", "7693.K.5"], "gabung": "PROYEK"}'),
  ('7693', 4, 1, 'indikator14', 'Tingkat penetapan batas tampungan air alami', '{"satuan": "%", "kategori": ["7693.K.4", "7693.K.5"], "gabung": "PROYEK"}'),
  ('7694', 0, 0, 'indikator01', 'Jumlah intake sistem penyediaan air baku', '{"satuan": "Unit", "kategori": ["7694.K.1"], "gabung": "JUMLAH"}'),
  ('7694', 0, 1, 'indikator02', 'Panjang jaringan transmisi air baku', '{"satuan": "Km", "kategori": ["7694.K.1"], "gabung": "JUMLAH"}'),
  ('7694', 0, 2, 'indikator03', 'Jumlah embung air baku', '{"satuan": "Unit", "kategori": ["7694.K.4"], "gabung": "JUMLAH"}'),
  ('7694', 1, 0, 'indikator04', 'Jumlah sumur air tanah untuk air baku', '{"satuan": "Unit", "kategori": ["7694.K.10"], "gabung": "JUMLAH"}'),
  ('7694', 1, 1, 'indikator05', 'Jumlah sumur air tanah untuk JIAT', '{"satuan": "Unit", "kategori": ["7694.K.7"], "gabung": "JUMLAH"}'),
  ('7694', 1, 2, 'indikator06', 'Panjang jaringan irigasi air tanah (JIAT)', '{"satuan": "Km", "kategori": ["7694.K.7"], "gabung": "JUMLAH"}'),
  ('7694', 2, 0, 'indikator07', 'Jumlah intake sistem penyediaan air baku', '{"satuan": "Unit", "kategori": ["7694.K.2", "7694.K.3"], "gabung": "JUMLAH"}'),
  ('7694', 2, 1, 'indikator08', 'Panjang jaringan transmisi air baku', '{"satuan": "Km", "kategori": ["7694.K.2", "7694.K.3"], "gabung": "JUMLAH"}'),
  ('7694', 2, 2, 'indikator09', 'Jumlah embung air baku', '{"satuan": "Unit", "kategori": ["7694.K.5", "7694.K.6"], "gabung": "JUMLAH"}'),
  ('7694', 2, 3, 'indikator10', 'Jumlah sumur air tanah untuk air baku', '{"satuan": "Unit", "kategori": ["7694.K.11", "7694.K.12"], "gabung": "JUMLAH"}'),
  ('7694', 2, 4, 'indikator11', 'Jumlah sumur air tanah untuk JIAT', '{"satuan": "Unit", "kategori": ["7694.K.8", "7694.K.9"], "gabung": "JUMLAH"}'),
  ('7694', 2, 5, 'indikator12', 'Panjang jaringan irigasi air tanah (JIAT)', '{"satuan": "Km", "kategori": ["7694.K.8", "7694.K.9"], "gabung": "JUMLAH"}'),
  ('7694', 3, 0, 'indikator13', 'Kapasitas air baku terbangun', '{"satuan": "L/detik", "kategori": ["7694.K.1", "7694.K.10"], "gabung": "JUMLAH"}'),
  ('7694', 3, 1, 'indikator14', 'Kapasitas air baku terpakai (rated)', '{"satuan": "L/detik", "kategori": ["7694.K.1", "7694.K.2", "7694.K.3", "7694.K.4", "7694.K.5", "7694.K.6", "7694.K.10", "7694.K.11", "7694.K.12"], "gabung": "JUMLAH"}'),
  ('7694', 3, 2, 'indikator15', 'Kapasitas cadangan air baku (reserve)', '{"satuan": "L/detik", "kategori": ["7694.K.1", "7694.K.2", "7694.K.3", "7694.K.4", "7694.K.5", "7694.K.6", "7694.K.10", "7694.K.11", "7694.K.12"], "gabung": "JUMLAH"}'),
  ('7694', 3, 3, 'indikator16', 'Kapasitas air baku tidak terpakai (idle)', '{"satuan": "L/detik", "kategori": ["7694.K.1", "7694.K.2", "7694.K.3", "7694.K.4", "7694.K.5", "7694.K.6", "7694.K.10", "7694.K.11", "7694.K.12"], "gabung": "JUMLAH"}'),
  ('7694', 3, 4, 'indikator17', 'Tingkat keandalan penyediaan air baku', '{"satuan": "%", "kategori": ["7694.K.1", "7694.K.2", "7694.K.3", "7694.K.4", "7694.K.5", "7694.K.6", "7694.K.10", "7694.K.11", "7694.K.12"], "gabung": "PROYEK"}'),
  ('7694', 3, 5, 'indikator18', 'Tingkat efisiensi jaringan air baku', '{"satuan": "%", "kategori": ["7694.K.1", "7694.K.2", "7694.K.3", "7694.K.4", "7694.K.5", "7694.K.6", "7694.K.10", "7694.K.11", "7694.K.12"], "gabung": "PROYEK"}'),
  ('7694', 4, 0, 'indikator19', 'Kapasitas air tanah untuk irigasi', '{"satuan": "L/detik", "kategori": ["7694.K.7", "7694.K.8", "7694.K.9"], "gabung": "JUMLAH"}'),
  ('7694', 4, 1, 'indikator20', 'Luas layanan irigasi dari JIAT', '{"satuan": "Ha", "kategori": ["7694.K.7", "7694.K.8", "7694.K.9"], "gabung": "JUMLAH"}'),
  ('7694', 4, 2, 'indikator21', 'Tingkat dukungan air tanah dalam luas baku sawah', '{"satuan": "%", "kategori": ["7694.K.7", "7694.K.8", "7694.K.9"], "gabung": "PROYEK"}')
) AS v(keg, bagian, urut, kunci, label, cfg)
JOIN "form_template" f ON f."kegiatanId" = v.keg
JOIN "form_tab" t ON t."templateId" = f."id" AND t."key" = 'kinerja'
JOIN "form_section" s ON s."tabId" = t."id" AND s."key" = 'indikator-' || v.bagian;

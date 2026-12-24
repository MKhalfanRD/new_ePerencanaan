-- Tipe field INDIKATOR (tab Aset dan Kinerja). Dipisah dari migrasi yang
-- memakainya karena nilai enum baru belum bisa dipakai di transaksi yang sama.
ALTER TYPE "FormFieldType" ADD VALUE IF NOT EXISTS 'INDIKATOR';
ALTER TABLE "form_item" ADD COLUMN "indikator" JSONB;

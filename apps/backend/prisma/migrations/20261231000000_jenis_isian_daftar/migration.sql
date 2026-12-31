-- Dipisah dari migrasi berikutnya: nilai enum baru tidak boleh dipakai di
-- transaksi yang sama dengan penambahannya.
ALTER TYPE "FormFieldType" ADD VALUE 'DAFTAR';
ALTER TYPE "FormFieldWidth" ADD VALUE 'SIXTH';

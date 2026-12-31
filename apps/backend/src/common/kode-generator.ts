import { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * Kode berikutnya untuk tiap awalan: awalan + nomor urut 4 angka, melanjutkan
 * nomor terbesar (bukan COUNT, supaya nomor yang dihapus tidak dipakai ulang).
 * Kode dari file Import yang bentuknya lain tidak ikut dihitung.
 *
 * Yang menyimpan bersamaan menunggu giliran supaya nomornya tidak kembar.
 * Berlaku sampai transaksi selesai: buat kode & simpan datanya di transaksi
 * yang sama.
 */
async function kodeBerikutnya(tx: Tx, tabel: 'proyek' | 'paket', minta: [awalan: string, n: number][]) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'kode:' + tabel}))`;
  const kolom = Prisma.raw(tabel === 'proyek' ? 't."kodeProyek"' : 't."kodePaket"');
  // Lebih dari 9.999 proyek setahun = 5 angka; paket per proyek selalu 4.
  const bentuk = tabel === 'proyek' ? '^[0-9]{4,5}$' : '^[0-9]{4}$';
  const nomor = Prisma.sql`substr(${kolom}, length(a.awalan) + 1)`;
  const terakhir = await tx.$queryRaw<{ awalan: string; akhir: number }[]>`
    SELECT a.awalan, (
      SELECT COALESCE(MAX(${nomor}::int), 0)::int FROM ${Prisma.raw(tabel)} t
      WHERE ${kolom} BETWEEN a.awalan || '0000' AND a.awalan || '99999' -- supaya lewat indeks
        AND starts_with(${kolom}, a.awalan) AND ${nomor} ~ ${bentuk}
    ) AS akhir
    FROM unnest(${minta.map(([awalan]) => awalan)}::text[]) AS a(awalan)`;
  return minta.map(([awalan, n]) => {
    const { akhir } = terakhir.find((t) => t.awalan === awalan)!;
    return Array.from({ length: n }, (_, i) => awalan + String(akhir + 1 + i).padStart(4, '0'));
  });
}

/** `n` Kode Proyek: PR + tahun 2 angka + nomor urut, mis. "PR260001". */
export async function kodeProyekBaru(tx: Tx, n = 1): Promise<string[]> {
  if (!n) return [];
  const [kode] = await kodeBerikutnya(tx, 'proyek', [[`PR${String(new Date().getFullYear() % 100).padStart(2, '0')}`, n]]);
  return kode;
}

/** Kode Paket tiap proyek: PA + angka Kode Proyek-nya + nomor urut, mis. paket
 * pertama proyek "PR260001" = "PA2600010001". */
export const kodePaketBaru = (tx: Tx, minta: [kodeProyek: string, n: number][]): Promise<string[][]> =>
  kodeBerikutnya(tx, 'paket', minta.map(([kode, n]) => [`PA${kode.slice(2)}`, n]));

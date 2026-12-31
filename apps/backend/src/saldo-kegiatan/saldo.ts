import { Prisma } from '@prisma/client';

/**
 * Saldo anggaran kegiatan per tahun (menu Anggaran Kegiatan). Terpakai = Σ
 * alokasi RENCANA semua paket aktif semua proyek kegiatan itu, termasuk Draft.
 * Hanya informasi: menyimpan paket tidak ditolak walau melebihi saldo.
 */
export const SUMBER = ['rm', 'rmp', 'pln', 'sbsn', 'kpbu'] as const;
export type Sumber = (typeof SUMBER)[number];
export type BarisDana = { tahun: number } & Partial<Record<Sumber, unknown>>;
export type Dana = Record<Sumber | 'total', number>;

const nol = (): Dana => ({ rm: 0, rmp: 0, pln: 0, sbsn: 0, kpbu: 0, total: 0 });

/** Jumlah per tahun (& per sumber dana) dari baris alokasi. */
export function jumlahPerTahun(rows: BarisDana[]): Map<number, Dana> {
  const m = new Map<number, Dana>();
  for (const r of rows) {
    const d = m.get(r.tahun) ?? nol();
    for (const k of SUMBER) {
      d[k] += Number(r[k] ?? 0);
      d.total += Number(r[k] ?? 0);
    }
    m.set(r.tahun, d);
  }
  return m;
}

/** Pemakaian kegiatan per tahun: per paket per tahun realisasi bila sudah diisi, kalau belum rencana. */
export async function pemakaianKegiatan(
  tx: Prisma.TransactionClient,
  kegiatanId: string,
  tahun: number[],
): Promise<Map<number, Dana>> {
  if (!tahun.length) return new Map();
  const rows = await tx.$queryRaw<BarisDana[]>`
    SELECT a.tahun::int AS tahun, SUM(COALESCE(r.rm, a.rm)) AS rm, SUM(COALESCE(r.rmp, a.rmp)) AS rmp,
           SUM(COALESCE(r.pln, a.pln)) AS pln, SUM(COALESCE(r.sbsn, a.sbsn)) AS sbsn,
           SUM(COALESCE(r.kpbu, a.kpbu)) AS kpbu
    FROM alokasi a
    LEFT JOIN alokasi r ON r."paketId" = a."paketId" AND r.tahun = a.tahun AND r.status = 'REALISASI'
    JOIN paket k ON k.id = a."paketId"
    JOIN proyek p ON p.id = k."proyekId"
    WHERE a.status = 'RENCANA' AND k."deletedAt" IS NULL
      AND p."kegiatanId" = ${kegiatanId} AND a.tahun = ANY(${tahun})
    GROUP BY a.tahun`;
  return jumlahPerTahun(rows);
}

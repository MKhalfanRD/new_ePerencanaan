import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { strictEqual } from 'assert';

interface Periode {
  id: number;
  startYear: number;
  endYear: number;
  isActive: boolean;
}

/** Periode proyek mengikuti tahun paket paling awal. Tanpa paket, atau
 * tahunnya di luar semua periode = periode aktif. Sama persis dengan
 * frontend lib/periode.ts. */
export function pilihPeriode<T extends Periode>(
  periodes: T[],
  tahun: (number | null | undefined)[],
): T | undefined {
  const awal = Math.min(...tahun.filter((t): t is number => !!t));
  const memuat = periodes.filter((p) => p.startYear <= awal && awal <= p.endYear);
  return [...(memuat.length ? memuat : periodes)].sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || b.startYear - a.startYear,
  )[0];
}

export async function periodeOtomatis(
  tx: Prisma.TransactionClient,
  tahun: (number | null | undefined)[],
): Promise<number> {
  const periode = pilihPeriode(await tx.periode.findMany(), tahun);
  if (!periode) throw new BadRequestException('Belum ada periode di Master Data');
  return periode.id;
}

/** Samakan periode proyek dengan tahun paketnya — dipanggil tiap paket berubah. */
export async function selaraskanPeriode(tx: Prisma.TransactionClient, proyekId: string) {
  const paket = await tx.paket.findMany({
    where: { proyekId, deletedAt: null },
    select: { tahunMulai: true },
  });
  const periodeId = await periodeOtomatis(tx, paket.map((p) => p.tahunMulai));
  await tx.proyek.updateMany({
    where: { id: proyekId, periodeId: { not: periodeId } },
    data: { periodeId },
  });
}

// npx ts-node src/proyek/periode.ts
if (require.main === module) {
  const p = (id: number, startYear: number, isActive = false) => ({ id, startYear, endYear: startYear + 4, isActive });
  const master = [p(1, 2020), p(2, 2025, true), p(3, 2030)];
  const id = (...tahun: (number | null)[]) => pilihPeriode(master, tahun)?.id;
  strictEqual(id(), 2); // belum ada paket
  strictEqual(id(null), 2);
  strictEqual(id(2027, 2024), 1); // paling awal yang menentukan
  strictEqual(id(2031), 3);
  strictEqual(id(2050), 2); // di luar semua periode
  strictEqual(pilihPeriode([p(1, 2020), p(3, 2030)], [])?.id, 3); // tidak ada yang aktif: terbaru
  strictEqual(pilihPeriode([], [2025]), undefined);
  console.log('periode OK');
}

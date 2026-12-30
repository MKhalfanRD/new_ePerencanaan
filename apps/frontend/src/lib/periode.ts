import type { Periode } from "@/types";

/** Periode proyek mengikuti tahun paket paling awal. Tanpa paket, atau
 * tahunnya di luar semua periode = periode aktif. Sama persis dengan backend
 * src/proyek/periode.ts (ujinya di sana). */
export function pilihPeriode(
  periodes: Periode[],
  tahun: (number | null | undefined)[],
): Periode | undefined {
  const awal = Math.min(...tahun.filter((t): t is number => !!t));
  const memuat = periodes.filter((p) => p.startYear <= awal && awal <= p.endYear);
  return [...(memuat.length ? memuat : periodes)].sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || b.startYear - a.startYear,
  )[0];
}

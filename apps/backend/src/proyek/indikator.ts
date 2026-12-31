import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { strictEqual } from 'assert';
import type { FormValueDto } from './dto/preview-skor.dto';

/**
 * Field INDIKATOR (tab Aset dan Kinerja): angkanya diisi di PAKET (angka,
 * paket_form_value), proyek mengisi [eksisting, tambahan] (proyek_form_value).
 * Tambahan proyek hanya terpakai untuk indikator yang tidak diambil dari
 * paket. Totalnya dihitung di frontend lib/indikator.ts.
 */
export interface KonfigIndikator {
  satuan?: string;
  /** Kode Kategori Paket yang mengisi indikator ini; kosong = diisi di proyek saja. */
  kategori?: string[];
  /** AKHIR = totalnya nilai dari paket paling akhir; PROYEK = tambahannya diketik di proyek. */
  gabung?: 'JUMLAH' | 'AKHIR' | 'PROYEK';
  tanpaEksisting?: boolean;
  /** Angka dari paket mengurangi eksisting (mis. luas terdampak banjir). */
  turun?: boolean;
}

const angkaSah = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export const isianProyekSah = (v: unknown) =>
  Array.isArray(v) && v.length === 2 && v.every((x) => x === null || angkaSah(x));

const indikatorAktif = (tx: Prisma.TransactionClient, kegiatanId: string) =>
  tx.formItem.findMany({
    where: {
      fieldType: 'INDIKATOR',
      isActive: true,
      section: { isActive: true, tab: { isActive: true, template: { kegiatanId } } },
    },
    select: { key: true, label: true, indikator: true },
  });

/** Volume indikator paket: angka >= 0 & hanya indikator milik kategori paketnya. */
export async function cekIndikatorPaket(
  tx: Prisma.TransactionClient,
  kegiatanId: string | null | undefined,
  paket: { name: string; kategoriId?: string; formValues?: FormValueDto[] },
) {
  if (!kegiatanId || !paket.formValues?.length) return;
  const isian = new Map(paket.formValues.map((f) => [f.key, f.value]));
  const diisi = (await indikatorAktif(tx, kegiatanId)).filter((i) => isian.get(i.key) != null);
  if (!diisi.length) return;
  const kategori = paket.kategoriId
    ? await tx.kategoriProyek.findUnique({ where: { id: paket.kategoriId }, select: { kode: true } })
    : null;
  for (const i of diisi) {
    if (!angkaSah(isian.get(i.key)))
      throw new BadRequestException(`Paket "${paket.name}": ${i.label} harus angka 0 atau lebih`);
    if (!kategori || !(i.indikator as KonfigIndikator | null)?.kategori?.includes(kategori.kode))
      throw new BadRequestException(`Paket "${paket.name}": ${i.label} bukan indikator untuk kategori paket ini`);
  }
}

export async function cekIndikatorProyek(
  tx: Prisma.TransactionClient,
  kegiatanId: string | null | undefined,
  formValues: FormValueDto[] | undefined,
) {
  if (!kegiatanId || !formValues?.length) return;
  const isian = new Map(formValues.map((f) => [f.key, f.value]));
  for (const i of await indikatorAktif(tx, kegiatanId)) {
    const v = isian.get(i.key);
    if (v != null && !isianProyekSah(v))
      throw new BadRequestException(`${i.label}: eksisting dan tambahan harus angka 0 atau lebih`);
  }
}

/** Isian paket yang dibutuhkan skor Aset dan Kinerja. */
export interface PaketSkor {
  kategori?: { kode: string; jenis: string } | null;
  nilai: Record<string, unknown>;
}
/**
 * Bagian (0..1) KELOMPOK indikator yang tercapai = ada angka > 0 dari paket.
 * Hanya kelompok yang cocok dengan kategori paket UTAMA; indikator tanpa
 * kategori tidak ikut.
 */
export function porsiKelompok(
  kelompok: { key: string; indikator: KonfigIndikator | null }[][],
  paket: PaketSkor[],
  isianProyek: (key: string) => unknown,
): number {
  const utama = paket.filter((p) => p.kategori?.jenis === 'UTAMA');
  const cocok = (i: { indikator: KonfigIndikator | null }, p: PaketSkor) =>
    !!i.indikator?.kategori?.includes(p.kategori!.kode);
  const dinilai = kelompok
    .map((items) => items.filter((i) => utama.some((p) => cocok(i, p))))
    .filter((items) => items.length);
  if (!dinilai.length) return 0;
  const tercapai = dinilai.filter((items) =>
    items.some((i) => {
      if (i.indikator?.gabung !== 'PROYEK')
        return utama.some((p) => cocok(i, p) && Number(p.nilai[i.key]) > 0);
      const v = isianProyek(i.key);
      return Array.isArray(v) && Number(v[1]) > 0;
    }),
  );
  return tercapai.length / dinilai.length;
}

/** Teks riwayat, mis. "Eksisting 20 Km · Tambahan 5 Km" atau "6 Km". */
export function teksIndikator(cfg: KonfigIndikator | null | undefined, v: unknown): string {
  const teks = (n: unknown) =>
    `${Number(n).toLocaleString('id-ID', { maximumFractionDigits: 4 })} ${cfg?.satuan ?? ''}`.trim();
  if (!Array.isArray(v)) return v == null ? '' : teks(v);
  return [
    v[0] != null && `Eksisting ${teks(v[0])}`,
    v[1] != null && `Tambahan ${teks(v[1])}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// npx ts-node -T src/proyek/indikator.ts
if (require.main === module) {
  strictEqual(isianProyekSah([20, null]), true);
  for (const x of [[1], [1, 'a'], [-1, 0], [NaN, 0], 5, 'x']) strictEqual(isianProyekSah(x), false);
  strictEqual(teksIndikator({ satuan: 'Km' }, [20, 5.5]), 'Eksisting 20 Km · Tambahan 5,5 Km');
  strictEqual(teksIndikator({ satuan: '' }, [null, 5]), 'Tambahan 5');
  strictEqual(teksIndikator({ satuan: 'Km' }, 6), '6 Km');
  const kel = [
    [{ key: 'primer', indikator: { kategori: ['K.3'] } }, { key: 'sekunder', indikator: { kategori: ['K.3'] } }],
    [{ key: 'efisiensi', indikator: { kategori: ['K.3'], gabung: 'PROYEK' as const } }],
    [{ key: 'ip', indikator: { kategori: ['K.3'], gabung: 'AKHIR' as const } }],
    [{ key: 'luasBaku', indikator: { kategori: [] } }],
    [{ key: 'bendung', indikator: { kategori: ['K.5'] } }],
  ];
  const pk = (kode: string, jenis: string, nilai: Record<string, unknown>) => ({ kategori: { kode, jenis }, nilai });
  const isian = (k: string) => (k === 'efisiensi' ? [60, 10] : null);
  strictEqual(porsiKelompok(kel, [pk('K.3', 'UTAMA', { primer: 6.5 })], isian), 2 / 3);
  strictEqual(porsiKelompok(kel, [pk('K.3', 'UTAMA', { primer: 6.5, ip: 9 })], isian), 1);
  strictEqual(porsiKelompok(kel, [pk('K.3', 'UTAMA', {}), pk('K.5', 'PENDUKUNG', { bendung: 1 })], isian), 1 / 3);
  strictEqual(porsiKelompok(kel, [pk('K.5', 'PENDUKUNG', { bendung: 1 })], isian), 0);
  strictEqual(porsiKelompok(kel, [], isian), 0);
  console.log('indikator OK');
}

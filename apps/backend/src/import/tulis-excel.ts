import { Prisma } from '@prisma/client';
import { strictEqual } from 'assert';
import { teksBaris } from '../common/daftar-isian';
import { Rincian } from '../common/form-value-rows';
import { LABEL_STATUS } from '../proyek/alur-status';
import { SUMBER } from '../saldo-kegiatan/saldo';
import { KOLOM, Kolom, pisah } from './baca-excel';

/**
 * Isi file Export Excel: satu baris = satu tahun satu paket, kolomnya sama
 * dengan template import. Jadi filenya bisa ditambah baris tahun atau paket,
 * lalu diimport lagi. Kolom `info` hanya untuk dibaca orang.
 */
const RO = { include: { kro: true, satuan: { select: { name: true } } } } satisfies Prisma.RODefaultArgs;
export const INCLUDE_EXPORT = {
  balai: { select: { name: true } },
  wilayahSungai: { select: { name: true } },
  formValues: true,
  paket: {
    where: { deletedAt: null },
    orderBy: [{ kodePaket: 'asc' }, { createdAt: 'asc' }],
    include: {
      ro: RO,
      satker: { select: { name: true } },
      kategori: { select: { kode: true, name: true } },
      formValues: true,
      alokasi: {
        include: { ro: RO, komponen: { select: { code: true, name: true } }, indikatorRo: { select: { nama: true } } },
        orderBy: { tahun: 'asc' },
      },
    },
  },
} satisfies Prisma.ProyekInclude;
export type ProyekExport = Prisma.ProyekGetPayload<{ include: typeof INCLUDE_EXPORT }>;
type PaketExport = ProyekExport['paket'][number];
type AlokasiExport = PaketExport['alokasi'][number];

interface BarisExport {
  p: ProyekExport;
  pk?: PaketExport;
  a?: AlokasiExport;
  real?: AlokasiExport;
  /** Isian form (id isian -> isi sel) dan kolom info. */
  sel: Map<string, unknown>;
}
export interface KolomExport {
  label: string;
  isi: (b: BarisExport) => unknown;
  /** Hanya untuk dibaca orang, tidak dibaca saat diimport. */
  info?: boolean;
  rupiah?: boolean;
  /** Isinya satu pilihan: di Excel jadi daftar pilihan. */
  daftar?: boolean;
  /** Tidak ditulis kalau semua barisnya kosong. */
  opsional?: boolean;
}

const tetap = (k: Kolom, isi: KolomExport['isi'], lain: Partial<KolomExport> = {}): KolomExport => ({
  label: KOLOM[k].label,
  isi,
  ...lain,
});
const info = (label: string, isi: KolomExport['isi'], lain: Partial<KolomExport> = {}): KolomExport => ({
  label,
  isi,
  info: true,
  ...lain,
});
const PILIHAN = { daftar: true };
const angka = (v: unknown) => (v == null ? null : Number(v));
/** RO tahun itu. Paket lama yang belum punya tahun: RO paketnya. */
const ro = ({ pk, a }: BarisExport) => (a ? a.ro : pk?.ro);

export const KOLOM_PROYEK: KolomExport[] = [
  tetap('kodeProyek', ({ p }) => p.kodeProyek),
  tetap('namaProyek', ({ p }) => p.projectName),
  info('Status Proyek', ({ p }) => LABEL_STATUS[p.status]),
  tetap('balai', ({ p }) => p.balai.name, PILIHAN),
  tetap('kegiatan', ({ p }) => Number(p.kegiatanId) || p.kegiatanId),
  tetap('ws', ({ p }) => p.wilayahSungai?.name),
];
export const KOLOM_PAKET: KolomExport[] = [
  tetap('kodePaket', ({ pk }) => pk?.kodePaket),
  tetap('namaPaket', ({ pk }) => pk?.name),
  tetap('kategori', ({ pk }) => pk?.kategori && `${pk.kategori.kode} ${pk.kategori.name}`, PILIHAN),
  tetap('satker', ({ pk }) => pk?.satker?.name, PILIHAN),
  tetap('provinsi', ({ pk }) => pk?.provinceName),
  tetap('kota', ({ pk }) => pk?.cityName),
  tetap('kecamatan', ({ pk }) => pk?.districtName),
  tetap('desa', ({ pk }) => pk?.villageName),
  tetap('lat', ({ pk }) => pk?.latitude),
  tetap('long', ({ pk }) => pk?.longitude),
  info(
    'Bentuk Lokasi',
    ({ pk }) =>
      Array.isArray(pk?.coordinates)
        ? `${pk.tipeKoordinat === 'GARIS' ? 'Garis' : 'Area'}, ${pk.coordinates.length} titik`
        : null,
    { opsional: true },
  ),
];
export const KOLOM_TAHUN: KolomExport[] = [
  tetap('tahun', ({ a }) => a?.tahun, PILIHAN),
  tetap('kro', (b) => ro(b)?.kro.code, PILIHAN),
  info('Nama KRO', (b) => ro(b)?.kro.name),
  tetap('ro', (b) => ro(b)?.code, PILIHAN),
  info('Nama RO', (b) => ro(b)?.name),
  tetap('kdKomponen', ({ a }) => a?.komponen?.code),
  tetap('nmKomponen', ({ a }) => a?.komponen?.name),
  tetap('iro', ({ a }) => a?.indikatorRo?.nama),
  tetap('satuanIro', ({ a }) => a?.satuanIro),
  tetap('volRo', ({ a }) => angka(a?.outputTarget)),
  tetap('satuanRo', (b) => ro(b)?.satuan?.name),
  tetap('volIro', ({ a }) => angka(a?.outcomeTarget)),
  ...SUMBER.map((k) => tetap(k, ({ a }) => Number(a?.[k]) || null, { rupiah: true, opsional: k === 'kpbu' })),
  tetap('total', ({ a }) => angka(a?.total), { rupiah: true }),
  info('Realisasi', ({ real }) => angka(real?.total), { rupiah: true }),
];
/** Kolom info: tiga yang pertama disusun dari isian form (ImportService.export). */
export const HANYA_EXPORT = [
  'Aset dan Kinerja Proyek',
  'Tagging Paket',
  'Aset dan Kinerja Paket',
  ...[...KOLOM_PROYEK, ...KOLOM_PAKET, ...KOLOM_TAHUN].filter((k) => k.info).map((k) => k.label),
];

/** Nilai isian -> isi sel, kebalikan bacaSel. Titik koma memisah pilihan, jadi
 * diganti koma kalau ada di dalam isinya. */
export function tulisSel(
  item: { fieldType: string; konfig?: unknown },
  nilai: unknown,
  rincian: Rincian | undefined,
  nama: (id: string) => string,
): string | number | null {
  if (nilai == null || nilai === '' || nilai === false) return null;
  if (item.fieldType === 'CHECKBOX' && !Array.isArray(nilai)) return 'Ya';
  if (item.fieldType === 'DROPDOWN') return nama(String(nilai));
  if (item.fieldType === 'DATE') return String(nilai).slice(0, 10).split('-').reverse().join('/');
  if (!Array.isArray(nilai)) return nilai as string | number;
  return nilai
    .map(String)
    .map((id) => {
      if (item.fieldType === 'DAFTAR') return teksBaris(item.konfig, rincian?.[id]);
      // Keterangan dalam kurung di belakang nama pilihannya.
      const ket = rincian?.[id]?.ket?.replace(/\(/g, '[').replace(/\)/g, ']');
      return ket ? `${nama(id)} (${ket})` : nama(id);
    })
    .map((x) => x.replace(/\s*[;\n]+\s*/g, ', '))
    .filter(Boolean)
    .join('; ');
}

// npx ts-node -T src/import/tulis-excel.ts
if (require.main === module) {
  const nama = (id: string) => ({ a: 'Usulan Pemda', b: 'Renaksi; tahap 2' })[id] ?? id;
  const isi = tulisSel({ fieldType: 'CHECKBOX' }, ['a', 'b'], { a: { ket: 'Surat (rev) 5;\n2017' } }, nama);
  strictEqual(isi, 'Usulan Pemda (Surat [rev] 5, 2017); Renaksi, tahap 2');
  strictEqual(pisah(isi).length, 2);
  strictEqual(tulisSel({ fieldType: 'CHECKBOX' }, true, undefined, nama), 'Ya');
  strictEqual(tulisSel({ fieldType: 'CHECKBOX' }, [], undefined, nama), '');
  strictEqual(tulisSel({ fieldType: 'DATE' }, '2026-12-31', undefined, nama), '31/12/2026');
  strictEqual(tulisSel({ fieldType: 'DROPDOWN' }, 'a', undefined, nama), 'Usulan Pemda');
  strictEqual(tulisSel({ fieldType: 'NUMBER' }, 0, undefined, nama), 0);
  console.log('tulis Excel OK');
}

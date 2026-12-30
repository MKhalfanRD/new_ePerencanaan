import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { strictEqual, deepStrictEqual } from 'assert';
import { pilihanTambahan, storedValue } from '../common/form-value-rows';
import type { FormValueDto } from '../proyek/dto/preview-skor.dto';

/**
 * Tagging Paket: paket mencentang dari isian PROYEK, bukan dari semua master.
 * Yang disimpan di paket_form_value = daftar kode "keyField|nilai".
 * Aturan pilihan sama dengan frontend lib/tagging-paket.ts.
 */
export const KEY_TAGGING = ['paketTagMasalah', 'paketTagDokumen', 'paketTagDasar', 'paketTagTematik'];
const DOKUMEN = ['statusDed', 'statusDokumenLingkungan', 'statusLarap', 'statusStudiLayak'];

export interface FieldTagging {
  key: string;
  tab: string;
  label: string;
  fieldType: string;
  options: { value: string; label: string }[];
}

/** Kelompok tagging sebuah field proyek; null = bukan sumber tagging. */
function kelompok(f: FieldTagging): string | null {
  if (f.key === 'pokokPermasalahan') return 'paketTagMasalah';
  if (DOKUMEN.includes(f.key)) return 'paketTagDokumen';
  if (!['DROPDOWN', 'CHECKBOX'].includes(f.fieldType)) return null;
  return f.tab === 'dasar' ? 'paketTagDasar' : f.tab === 'tematik' ? 'paketTagTematik' : null;
}

/** Isian proyek -> kode yang boleh dicentang paket, per kelompok. */
export function pilihanTagging(
  fields: FieldTagging[],
  nilai: (key: string) => unknown,
): Record<string, string[]> {
  const out: Record<string, string[]> = Object.fromEntries(KEY_TAGGING.map((k) => [k, []]));
  for (const f of fields) {
    const grup = kelompok(f);
    if (!grup) continue;
    const v = nilai(f.key);
    if (v == null || v === '' || v === false || v === 'TIDAK_PERLU') continue;
    if (Array.isArray(v)) {
      // Penanda per tahun (FKB/FKW/MPA) = satu pilihan, bukan per tahun.
      if (v.some((x) => typeof x === 'number')) out[grup].push(`${f.key}|`);
      else out[grup].push(...v.map((x) => `${f.key}|${x}`));
    } else out[grup].push(v === true || DOKUMEN.includes(f.key) ? `${f.key}|` : `${f.key}|${v}`);
  }
  return out;
}

/** Field aktif form kegiatan yang bisa jadi sumber tagging. */
export async function fieldTagging(
  tx: Prisma.TransactionClient,
  kegiatanId: string | null | undefined,
): Promise<FieldTagging[]> {
  if (!kegiatanId) return [];
  const items = await tx.formItem.findMany({
    where: {
      isActive: true,
      section: { isActive: true, tab: { isActive: true, template: { kegiatanId } } },
    },
    include: { options: true, section: { include: { tab: { select: { key: true } } } } },
  });
  return items.map((i) => ({ ...i, tab: i.section.tab.key }));
}

/** Nilai isian proyek (kolom tetap atau isian tambahan) per key field. */
export const nilaiProyek =
  (proyek: object, formValues: { key: string; value?: unknown }[] | undefined) =>
  (key: string): unknown =>
    key in proyek
      ? (proyek as Record<string, unknown>)[key]
      : formValues?.find((f) => f.key === key)?.value;

type BarisNilai = Parameters<typeof storedValue>[0] & { item: { key: string }; rincian?: unknown };
export const isianTersimpan = (rows: BarisNilai[]) =>
  rows.map((r) => ({
    key: r.item.key,
    // Centang tunggal tanpa pilihan: keberadaan barisnya = dicentang.
    value: storedValue(r) ?? (r.item.fieldType === 'CHECKBOX' ? true : undefined),
    rincian: r.rincian,
  }));

/** Nama pilihan yang ditambah sendiri di proyek ikut jadi label field-nya. */
export const denganTambahan = <T extends Pick<FieldTagging, 'key' | 'options'>>(
  fields: T[],
  isian: { key: string; rincian?: unknown }[] | undefined,
): T[] =>
  fields.map((f) => ({
    ...f,
    options: [...f.options, ...pilihanTambahan(isian?.find((i) => i.key === f.key)?.rincian)],
  }));

/** Label kode tagging, mis. "PKPN: Giant Sea Wall". */
export async function labelTagging(
  tx: Prisma.TransactionClient,
  kode: string[],
  fields: Pick<FieldTagging, 'key' | 'label' | 'options'>[],
): Promise<Map<string, string>> {
  const pisah = [...new Set(kode)].map((k) => {
    const i = k.indexOf('|');
    return { kode: k, key: k.slice(0, i), nilai: k.slice(i + 1) };
  });
  const id = pisah.map((p) => p.nilai).filter(Boolean);
  const q = { where: { id: { in: id } }, select: { id: true, name: true } };
  const master = id.length
    ? (
        await Promise.all([
          tx.sumberUsulanProyek.findMany(q),
          tx.pkpn.findMany(q),
          tx.tematikRenja.findMany(q),
          tx.taggingDinamis.findMany(q),
          tx.kegiatanPrioritas.findMany(q),
          tx.indikatorSasaranProgram.findMany(q),
          tx.indikatorSasaranKegiatan.findMany(q),
        ])
      ).flat()
    : [];
  const nama = new Map(master.map((m) => [m.id, m.name]));
  return new Map(
    pisah.map((p) => {
      const f = fields.find((x) => x.key === p.key);
      const isi = f?.options.find((o) => o.value === p.nilai)?.label ?? nama.get(p.nilai) ?? p.nilai;
      return [p.kode, [f?.label ?? p.key, isi].filter(Boolean).join(': ')];
    }),
  );
}

const centang = (formValues: { key: string; value?: unknown }[] | undefined, key: string): string[] => {
  const v = formValues?.find((f) => f.key === key)?.value;
  if (v == null || v === '') return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string'))
    throw new BadRequestException('Format tagging paket tidak valid');
  return v as string[];
};

/** Paket hanya boleh mencentang yang terisi di proyek. `lama` = centang yang
 * sudah tersimpan (tetap boleh walau admin menonaktifkan field-nya). */
export async function cekTaggingPaket(
  tx: Prisma.TransactionClient,
  fields: FieldTagging[],
  nilai: (key: string) => unknown,
  paket: { name: string; formValues?: FormValueDto[] },
  lama: { key: string; value?: unknown }[] = [],
) {
  const pilihan = pilihanTagging(fields, nilai);
  const asing = KEY_TAGGING.flatMap((k) => {
    const boleh = new Set([...pilihan[k], ...centang(lama, k)]);
    return centang(paket.formValues, k).filter((x) => !boleh.has(x));
  });
  if (!asing.length) return;
  const label = await labelTagging(tx, asing, fields);
  throw new BadRequestException(
    `Tagging paket "${paket.name}" tidak ada di isian proyek: ${asing.map((k) => label.get(k)).join(', ')}. Isi dulu di proyek, atau lepas centangnya di paket.`,
  );
}

/** Isian proyek yang masih dicentang paket tidak boleh dihapus. */
export async function cekTaggingDihapus(
  tx: Prisma.TransactionClient,
  fields: FieldTagging[],
  sebelum: (key: string) => unknown,
  sesudah: (key: string) => unknown,
  paket: { name: string; formValues: BarisNilai[] }[],
) {
  const lama = pilihanTagging(fields, sebelum);
  const baru = pilihanTagging(fields, sesudah);
  const dipakai = new Map<string, string[]>();
  for (const k of KEY_TAGGING) {
    const hilang = lama[k].filter((x) => !baru[k].includes(x));
    if (!hilang.length) continue;
    for (const p of paket)
      for (const x of centang(isianTersimpan(p.formValues), k))
        if (hilang.includes(x)) dipakai.set(x, [...(dipakai.get(x) ?? []), p.name]);
  }
  if (!dipakai.size) return;
  const label = await labelTagging(tx, [...dipakai.keys()], fields);
  throw new BadRequestException(
    `Tidak bisa dihapus dari proyek: ${[...dipakai]
      .map(([k, nama]) => `${label.get(k)} (masih dipakai ${nama.join(', ')})`)
      .join('; ')}. Lepas centangnya di paket itu dulu.`,
  );
}

// npx ts-node src/paket/tagging.ts
if (require.main === module) {
  const f = (key: string, tab: string, fieldType = 'DROPDOWN'): FieldTagging => ({ key, tab, fieldType, label: key, options: [] });
  const fields = [
    f('pokokPermasalahan', 'identitas', 'CHECKBOX'),
    f('balaiId', 'identitas'),
    f('statusDed', 'kesiapan'),
    f('statusLarap', 'kesiapan'),
    f('sumber', 'dasar', 'CHECKBOX'),
    f('justifikasiProyek', 'dasar', 'FIELDBOX'),
    f('pkpnId', 'tematik'),
    f('fkb', 'tematik', 'CHECKBOX'),
    f('fkw', 'tematik', 'CHECKBOX'),
    f('taggingDinamis', 'tematik', 'CHECKBOX'),
  ];
  const isi: Record<string, unknown> = {
    pokokPermasalahan: ['a', 'b'], balaiId: 1, statusDed: 'SUDAH_ADA', statusLarap: 'TIDAK_PERLU',
    sumber: ['s1'], justifikasiProyek: 'x', pkpnId: 'p1', fkb: [2026, 2027], fkw: [], taggingDinamis: ['t'],
  };
  const p = pilihanTagging(fields, (k) => isi[k]);
  deepStrictEqual(p.paketTagMasalah, ['pokokPermasalahan|a', 'pokokPermasalahan|b']);
  deepStrictEqual(p.paketTagDokumen, ['statusDed|']);
  deepStrictEqual(p.paketTagDasar, ['sumber|s1']);
  deepStrictEqual(p.paketTagTematik, ['pkpnId|p1', 'fkb|', 'taggingDinamis|t']);
  strictEqual(pilihanTagging(fields, () => null).paketTagTematik.length, 0);
  // Pilihan tambahan sendiri: labelnya dari rincian proyek, keterangan bukan nama.
  const [masalah, , , , sumber] = denganTambahan(fields, [
    { key: 'pokokPermasalahan', rincian: { 'x-1': { nama: 'Suplai air berkurang' } } },
    { key: 'sumber', rincian: { s1: { ket: 'Masterplan 2024' } } },
  ]);
  deepStrictEqual(masalah.options, [{ value: 'x-1', label: 'Suplai air berkurang' }]);
  deepStrictEqual(sumber.options, []);
  console.log('tagging OK');
}

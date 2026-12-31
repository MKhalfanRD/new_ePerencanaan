import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { strictEqual, deepStrictEqual } from 'assert';
import { randomUUID } from 'crypto';
import { namaMaster } from '../common/nama-master';
import { pilihanTambahan, storedValue } from '../common/form-value-rows';
import type { FormValueDto } from '../proyek/dto/preview-skor.dto';

/**
 * Tagging Paket: paket mencentang dari isian PROYEK, bukan dari semua master.
 * Isian mana masuk ke kelompok mana diatur admin (FormItem.tagging).
 * Yang disimpan di paket_form_value = daftar kode "keyField|nilai".
 * Aturan pilihan sama dengan frontend lib/tagging-paket.ts.
 */
export const KEY_TAGGING = ['paketTagMasalah', 'paketTagDokumen', 'paketTagDasar', 'paketTagTematik'];
/** Jenis isian yang isinya bisa dicentang satu per satu di paket. */
export const JENIS_TAGGING = ['DROPDOWN', 'CHECKBOX', 'DAFTAR'];

export interface FieldTagging {
  key: string;
  label: string;
  fieldType: string;
  tagging: string | null;
  konfig?: unknown;
  options: { value: string; label: string }[];
}

/** Paket lain di proyek ikut jadi pilihan lewat field semu ini; nilainya =
 * pilihannya sendiri. Key-nya kolom Proyek, jadi tidak bentrok dengan isian admin. */
export const KEY_PAKET = 'paket';
interface PaketPilihan {
  id: string;
  name: string;
  tahunMulai?: number | null;
  tahunSelesai?: number | null;
  kategori?: { dokumenTeknis: boolean } | null;
}
/** Label paket di tagging & riwayat, mis. "DED jaringan ekstensi (2027)". */
export const pilihanPaket = (paket: PaketPilihan[]) =>
  paket.map(({ id, name, tahunMulai: a, tahunSelesai: b }) => ({
    value: id,
    label: a ? `${name} (${a === b ? a : `${a}–${b}`})` : name,
  }));
/** Paket lain yang kategorinya menghasilkan Dokumen Teknis. */
export const fieldPaket = (paket: PaketPilihan[], kecuali?: string): FieldTagging => ({
  key: KEY_PAKET,
  label: 'Paket',
  fieldType: 'CHECKBOX',
  tagging: 'paketTagDokumen',
  options: pilihanPaket(paket.filter((p) => p.id !== kecuali && p.kategori?.dokumenTeknis)),
});

/** Paket di form Buat Proyek baru punya penanda sementara dari form: diganti
 * id aslinya, termasuk di tagging paket lain yang menunjuknya. */
export function beriIdPaket(paket: { id?: string; formValues?: { value?: unknown }[] }[]) {
  const kode = new Map<unknown, string>();
  for (const p of paket) {
    const id = randomUUID();
    if (p.id) kode.set(`${KEY_PAKET}|${p.id}`, `${KEY_PAKET}|${id}`);
    p.id = id;
  }
  for (const f of paket.flatMap((p) => p.formValues ?? []))
    if (Array.isArray(f.value)) f.value = f.value.map((v) => kode.get(v) ?? v);
}

/** Isian proyek -> kode yang boleh dicentang paket, per kelompok. */
export function pilihanTagging(
  fields: FieldTagging[],
  nilai: (key: string) => unknown,
): Record<string, string[]> {
  const out: Record<string, string[]> = Object.fromEntries(KEY_TAGGING.map((k) => [k, []]));
  for (const f of fields) {
    if (!f.tagging || !out[f.tagging] || !JENIS_TAGGING.includes(f.fieldType)) continue;
    const v = f.key === KEY_PAKET ? f.options.map((o) => o.value) : nilai(f.key);
    if (v == null || v === '' || v === false) continue;
    // Centang tunggal (ya/tidak): isiannya sendiri yang jadi pilihan.
    out[f.tagging].push(...[v === true ? '' : v].flat().map((x) => `${f.key}|${x}`));
  }
  return out;
}

/** Field aktif form kegiatan yang bisa jadi sumber tagging. */
export async function fieldTagging(
  tx: Prisma.TransactionClient,
  kegiatanId: string | null | undefined,
): Promise<FieldTagging[]> {
  if (!kegiatanId) return [];
  return tx.formItem.findMany({
    where: {
      isActive: true,
      tagging: { not: null },
      section: { isActive: true, tab: { isActive: true, template: { kegiatanId } } },
    },
    include: { options: true },
  });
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
export const denganTambahan = <T extends Pick<FieldTagging, 'key' | 'options' | 'konfig'>>(
  fields: T[],
  isian: { key: string; rincian?: unknown }[] | undefined,
): T[] =>
  fields.map((f) => ({
    ...f,
    options: [...f.options, ...pilihanTambahan(isian?.find((i) => i.key === f.key)?.rincian, f.konfig)],
  }));

/** Label kode tagging, mis. "PKPN · Giant Sea Wall". */
export async function labelTagging(
  tx: Prisma.TransactionClient,
  kode: string[],
  fields: Pick<FieldTagging, 'key' | 'label' | 'options'>[],
): Promise<Map<string, string>> {
  const pisah = [...new Set(kode)].map((k) => {
    const i = k.indexOf('|');
    return { kode: k, key: k.slice(0, i), nilai: k.slice(i + 1) };
  });
  const nama = await namaMaster(tx, pisah.map((p) => p.nilai));
  return new Map(
    pisah.map((p) => {
      const f = fields.find((x) => x.key === p.key);
      const isi = f?.options.find((o) => o.value === p.nilai)?.label ?? nama.get(p.nilai) ?? p.nilai;
      return [p.kode, [f?.label ?? p.key, isi].filter(Boolean).join(' · ')];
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

/** Paket yang masih dipilih paket lain tidak boleh dihapus atau pindah ke
 * kategori yang bukan Dokumen Teknis. */
export async function cekPaketDipakai(
  tx: Prisma.TransactionClient,
  paket: { id: string; name: string },
  tindakan: string,
) {
  const pemakai = await tx.paket.findMany({
    where: {
      deletedAt: null,
      id: { not: paket.id },
      formValues: {
        some: { item: { key: 'paketTagDokumen' }, valueText: { contains: `"${KEY_PAKET}|${paket.id}"` } },
      },
    },
    select: { name: true },
  });
  if (pemakai.length)
    throw new BadRequestException(
      `Paket "${paket.name}" tidak bisa ${tindakan} karena masih dipilih sebagai dokumen teknis di ${pemakai.map((p) => `"${p.name}"`).join(', ')}. Lepas dulu pilihannya di sana.`,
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
  const f = (key: string, tagging: string | null, fieldType = 'CHECKBOX', konfig?: unknown): FieldTagging => ({
    key, tagging, fieldType, konfig, label: key, options: [],
  });
  const kolom = [{ key: 'nama', label: 'Nama', jenis: 'TEKS' }, { key: 'tahun', label: 'Tahun', jenis: 'TAHUN' }];
  const fields = [
    f('pokokPermasalahan', 'paketTagMasalah'),
    f('balaiId', null, 'DROPDOWN'),
    f('riwayatDokumen', 'paketTagDokumen', 'DAFTAR', { kolom }),
    f('riwayatKonstruksi', null, 'DAFTAR', { kolom }),
    f('sumber', 'paketTagDasar'),
    f('catatan', 'paketTagDasar', 'FIELDBOX'),
    f('temaPkpn', 'paketTagTematik', 'DROPDOWN'),
    f('temaSipro', 'paketTagTematik'),
    f('mendesak', 'paketTagTematik'),
    f('salah', 'bukanTagging'),
  ];
  const isi: Record<string, unknown> = {
    pokokPermasalahan: ['a', 'b'], balaiId: 1, riwayatDokumen: ['x-1'], riwayatKonstruksi: ['x-2'],
    sumber: ['s1'], catatan: 'x', temaPkpn: 'p1', temaSipro: ['FKW', 'FKB'], mendesak: true, salah: ['z'],
  };
  const p = pilihanTagging(fields, (k) => isi[k]);
  deepStrictEqual(p, {
    paketTagMasalah: ['pokokPermasalahan|a', 'pokokPermasalahan|b'],
    paketTagDokumen: ['riwayatDokumen|x-1'],
    paketTagDasar: ['sumber|s1'],
    paketTagTematik: ['temaPkpn|p1', 'temaSipro|FKW', 'temaSipro|FKB', 'mendesak|'],
  });
  strictEqual(pilihanTagging(fields, () => null).paketTagTematik.length, 0);
  // Label dari rincian proyek: nama tambahan, atau nama baris + tahunnya.
  const [masalah, , dokumen, , sumber] = denganTambahan(fields, [
    { key: 'pokokPermasalahan', rincian: { 'x-1': { nama: 'Suplai air berkurang' } } },
    { key: 'riwayatDokumen', rincian: { 'x-1': { nama: 'DED bendung', isi: { tahun: 2000 } } } },
    { key: 'sumber', rincian: { s1: { ket: 'Masterplan 2024' } } },
  ]);
  deepStrictEqual(masalah.options, [{ value: 'x-1', label: 'Suplai air berkurang' }]);
  deepStrictEqual(dokumen.options, [{ value: 'x-1', label: 'DED bendung (2000)' }]);
  deepStrictEqual(sumber.options, []);
  // Paket Dokumen Teknis lain di proyek yang sama; dirinya sendiri tidak.
  const paket = [
    { id: 'p1', name: 'DED jaringan', tahunMulai: 2027, tahunSelesai: 2027, kategori: { dokumenTeknis: true } },
    { id: 'p2', name: 'Masterplan', tahunMulai: 2026, tahunSelesai: 2028, kategori: { dokumenTeknis: true } },
    { id: 'p3', name: 'Konstruksi', kategori: { dokumenTeknis: false } },
  ];
  deepStrictEqual(pilihanTagging([fieldPaket(paket, 'p2')], () => undefined).paketTagDokumen, ['paket|p1']);
  deepStrictEqual(pilihanPaket(paket).map((o) => o.label), ['DED jaringan (2027)', 'Masterplan (2026–2028)', 'Konstruksi']);
  const baru = [{ id: 'baru-1' }, { formValues: [{ value: ['paket|baru-1', 'sumber|s1'] }, { value: 5 }] }];
  beriIdPaket(baru);
  deepStrictEqual(baru[1].formValues, [{ value: [`paket|${baru[0].id}`, 'sumber|s1'] }, { value: 5 }]);
  strictEqual(baru[0].id === 'baru-1', false);
  console.log('tagging OK');
}

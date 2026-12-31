import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { FormValueDto } from '../proyek/dto/preview-skor.dto';
import { IsiBaris, namaBaris, rapikanBaris } from './daftar-isian';

type ItemWithOptions = {
  id: string;
  key: string;
  label: string;
  fieldType: string;
  konfig?: unknown;
  options: { id: string; value: string }[];
};
/** Rincian centang ber-pilihan, per nilai pilihan: nama (pilihan yang
 * ditambah sendiri di proyek itu) & keterangan pengisi. Isian DAFTAR: per id
 * baris, lihat daftar-isian.ts. */
export type Rincian = Record<string, IsiBaris>;
export type FormValueRow = {
  itemId: string;
  optionId?: string;
  valueText?: string;
  valueNumber?: number;
  rincian?: Rincian;
};

/** Rincian kiriman: teks dipangkas, yang kosong dibuang. */
export function rapikanRincian(r: unknown): Rincian | undefined {
  const teks = (v: unknown, maks: number) => (typeof v === 'string' ? v.trim().slice(0, maks) : '');
  const isi = Object.entries((r ?? {}) as Rincian).flatMap(([id, v]) => {
    const nama = teks(v?.nama, 255);
    const ket = teks(v?.ket, 1000);
    return nama || ket ? [[id, { ...(nama && { nama }), ...(ket && { ket }) }] as const] : [];
  });
  return isi.length ? Object.fromEntries(isi) : undefined;
}

/** Pilihan yang ditambah sendiri di proyek (atau baris DAFTAR), sebentuk
 * dengan opsi field. */
export const pilihanTambahan = (r: unknown, konfig?: unknown): { value: string; label: string }[] =>
  Object.entries((r ?? {}) as Rincian).flatMap(([value, x]) =>
    x?.nama ? [{ value, label: namaBaris(konfig, x) }] : [],
  );

/** Baris DAFTAR kiriman, urut seperti di form; yang kosong dibuang. */
function daftarRows(item: ItemWithOptions, f: FormValueDto): FormValueRow[] {
  const ids = [...new Set((f.value as unknown[]).map(String))];
  if (ids.length > 300 || ids.some((id) => !/^[\w-]{1,60}$/.test(id)))
    throw new BadRequestException(`${item.label}: barisnya tidak valid atau lebih dari 300`);
  const isi = ids.flatMap((id) => {
    const b = rapikanBaris(item.label, item.konfig, f.rincian?.[id] ?? {});
    return b ? [[id, b] as const] : [];
  });
  return isi.length
    ? [{ itemId: item.id, valueText: JSON.stringify(isi.map(([id]) => id)), rincian: Object.fromEntries(isi) }]
    : [];
}

/**
 * Isian form dinamis (dicocokkan by FormItem.key) -> baris *_form_value.
 * Dipakai proyek_form_value & paket_form_value supaya format simpannya sama.
 */
export function toFormValueRows(
  items: ItemWithOptions[],
  formValues: FormValueDto[] | undefined,
): FormValueRow[] {
  const rows: FormValueRow[] = [];
  for (const f of formValues ?? []) {
    const item = items.find((i) => i.key === f.key);
    if (!item) continue;
    // Checkbox tanpa opsi yang tidak dicentang (value === false, tanpa
    // catatan) tidak perlu baris sama sekali — konsisten dengan "tidak ada
    // baris = tidak dicentang" yang dipakai form-skor.ts & hidrasi
    // formValuesMap di frontend.
    if (!item.options.length && f.value === false && !f.note) continue;
    if (item.fieldType === 'DAFTAR') {
      if (Array.isArray(f.value)) rows.push(...daftarRows(item, f));
      continue;
    }
    // Checkbox multi-pilih (sumber master) -> array nilai, disimpan sebagai
    // JSON di valueText (1 baris per item, lihat storedValue()).
    if (Array.isArray(f.value)) {
      const rincian = rapikanRincian(f.rincian);
      if (f.value.length || rincian)
        rows.push({
          itemId: item.id,
          valueText: JSON.stringify(f.value),
          ...(rincian && { rincian }),
        });
      continue;
    }
    const option = item.options.find((o) => o.value === String(f.value));
    rows.push({
      itemId: item.id,
      optionId: option?.id,
      valueText: option
        ? f.note
        : typeof f.value === 'string'
          ? f.value
          : f.note,
      valueNumber: typeof f.value === 'number' ? f.value : undefined,
    });
  }
  return rows;
}

/** Nilai tersimpan *_form_value -> nilai isian (kebalikan toFormValueRows). */
export function storedValue(fv: {
  item: { fieldType: string; optionSource: string | null };
  option?: { value: string } | null;
  valueText?: string | null;
  valueNumber?: number | null;
  valueDate?: Date | null;
}): unknown {
  // Centang multi-pilih (master ATAU pilihan ketik sendiri) = JSON array;
  // INDIKATOR di proyek = [eksisting, pengembangan]; DAFTAR = id barisnya.
  if (['CHECKBOX', 'INDIKATOR', 'DAFTAR'].includes(fv.item.fieldType) && fv.valueText?.startsWith('[')) {
    try {
      return JSON.parse(fv.valueText);
    } catch {
      return [fv.valueText];
    }
  }
  return (
    fv.option?.value ??
    fv.valueText ??
    fv.valueNumber ??
    fv.valueDate?.toISOString()
  );
}

/** Baris paket_form_value utk paket ber-RO `roId` — item diambil dari tab
 * Pemaketan (+ indikator Aset dan Kinerja) template kegiatan RO itu (sama cara proyek menentukan template). */
export async function paketFormValueRows(
  tx: Prisma.TransactionClient,
  kegiatanId: string | null | undefined,
  formValues: FormValueDto[] | undefined,
): Promise<FormValueRow[]> {
  if (!kegiatanId || !formValues?.length) return [];
  const items = await tx.formItem.findMany({
    where: {
      section: { tab: { template: { kegiatanId } } },
      OR: [
        { section: { perPaket: true, tab: { key: 'pemaketan' } } },
        // Volume indikator tab Aset dan Kinerja diisi di paket.
        { fieldType: 'INDIKATOR' },
      ],
    },
    include: { options: true },
  });
  // Rincian pilihan cuma ada di isian proyek.
  return toFormValueRows(items, formValues.map((f) => ({ ...f, rincian: undefined })));
}

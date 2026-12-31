import type { FormTabNode } from "@/components/proyek/proyek-form-dialog";
import type { Proyek } from "@/types";
import { fromFormValueRows, type FormValuesMap } from "@/components/proyek/paket-template";
import { namaBaris } from "./daftar-isian";
import { rowsForItem } from "./option-sources";

/**
 * Tagging Paket: pilihan centang di paket = isian PROYEK (bukan semua master),
 * ditambah paket lain yang menghasilkan dokumen teknis. Isian mana masuk ke
 * kelompok mana diatur admin (FormItem.tagging). Kode yang
 * disimpan "keyField|nilai"; aturan sama dengan backend src/paket/tagging.ts.
 */
export const KEY_TAGGING = ["paketTagMasalah", "paketTagDokumen", "paketTagDasar", "paketTagTematik"];
/** Jenis isian yang isinya bisa dicentang satu per satu di paket. */
export const JENIS_TAGGING = ["DROPDOWN", "CHECKBOX", "DAFTAR"];

export interface PilihanTagging {
  kode: string;
  /** Nama isian asalnya, mis. "PKPN"; kosong kalau tidak perlu dibedakan. */
  asal: string;
  label: string;
  /** Paket lain di proyek ini, bukan isian proyek. */
  paket?: boolean;
}
export interface KelompokTagging {
  pilihan: PilihanTagging[];
  /** Tab proyek tempat isian asalnya, urut seperti di form. */
  tab: { nomor: number; label: string }[];
}
export type TaggingProyek = Record<string, KelompokTagging>;
/** Kode paket lain di Dokumen Teknis (backend src/paket/tagging.ts). */
export const kodePaket = (id: string | undefined) => `paket|${id}`;

/** Isian proyek -> pilihan tagging per kelompok, lengkap dengan labelnya. */
export function taggingProyek(
  tabs: FormTabNode[] | undefined,
  nilai: (key: string) => unknown,
  kegiatanId: string | null | undefined,
  // Isian proyek: nama pilihan yang ditambah sendiri ada di rinciannya.
  isian: FormValuesMap,
  /** Paket di proyek ini yang kategorinya menghasilkan dokumen teknis. */
  paketDokumen: { id?: string; name: string; tahun: string }[],
  /** Data master sumber pilihannya (useSourceData). */
  data: Record<string, any[]>,
): TaggingProyek {
  const sumber = (tabs ?? [])
    .filter((t) => t.isActive !== false && t.sections.some((s) => s.items.length))
    .flatMap((t, i) =>
      t.sections
        .filter((s) => s.isActive !== false)
        .flatMap((s) => s.items)
        .filter((x) => x.isActive !== false && x.tagging && JENIS_TAGGING.includes(x.fieldType))
        .map((item) => ({ item, tab: { nomor: i + 1, label: t.label } })),
    );
  const milik = (k: string) => sumber.filter((s) => s.item.tagging === k);
  const out: TaggingProyek = Object.fromEntries(
    KEY_TAGGING.map((k) => [
      k,
      { pilihan: [], tab: [...new Map(milik(k).map((s) => [s.tab.nomor, s.tab])).values()] },
    ]),
  );
  for (const { item } of sumber) {
    const v = nilai(item.key);
    if (v == null || v === "" || v === false) continue;
    // Nama isian ikut ditulis hanya kalau kelompoknya punya beberapa sumber.
    const beragam =
      item.fieldType !== "DAFTAR" &&
      milik(item.tagging!).filter((s) => s.item.fieldType !== "DAFTAR").length > 1;
    const tambah = (isi: string, label: string) =>
      label &&
      out[item.tagging!]?.pilihan.push({
        kode: `${item.key}|${isi}`,
        asal: isi && beragam ? item.label : "",
        label,
      });
    // Centang tunggal (ya/tidak): isiannya sendiri yang jadi pilihan.
    if (v === true) {
      tambah("", item.label);
      continue;
    }
    const rincian = isian[item.key]?.rincian;
    const rows = rowsForItem(item, data, nilai, kegiatanId, v);
    for (const x of [v].flat().map(String))
      tambah(
        x,
        item.fieldType === "DAFTAR"
          ? namaBaris(item.konfig, rincian?.[x])
          : (rincian?.[x]?.nama ??
              item.options.find((o) => o.value === x && !item.optionSource)?.label ??
              rows?.find((r) => r.value === x)?.label ??
              x),
      );
  }
  for (const p of paketDokumen)
    out.paketTagDokumen.pilihan.push({
      kode: kodePaket(p.id),
      asal: "",
      label: p.tahun ? `${p.name} (${p.tahun})` : p.name,
      paket: true,
    });
  return out;
}

/** Nilai isian proyek yang sudah tersimpan di server. */
export function nilaiProyekTersimpan(proyek: Proyek | null | undefined) {
  const isian = fromFormValueRows(proyek?.formValues);
  return (key: string): unknown =>
    proyek && key in proyek
      ? (proyek as unknown as Record<string, unknown>)[key]
      : isian[key]?.value;
}

export const teksTagging = (o: PilihanTagging) => (o.asal ? `${o.asal} · ${o.label}` : o.label);

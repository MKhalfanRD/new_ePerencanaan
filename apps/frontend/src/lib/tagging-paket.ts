import type { FormItemNode, FormTabNode } from "@/components/proyek/proyek-form-dialog";
import type { Proyek } from "@/types";
import { fromFormValueRows, type FormValuesMap } from "@/components/proyek/paket-template";
import { rowsForItem, sumberField, useSourceData } from "./option-sources";

/**
 * Tagging Paket: pilihan centang di paket = isian PROYEK (bukan semua master).
 * Kode yang disimpan "keyField|nilai" — aturan sama dengan backend
 * src/paket/tagging.ts.
 */
export const KEY_TAGGING = ["paketTagMasalah", "paketTagDokumen", "paketTagDasar", "paketTagTematik"];
const DOKUMEN: Record<string, keyof Proyek> = {
  statusDed: "tahunDed",
  statusDokumenLingkungan: "tahunDokumenLingkungan",
  statusLarap: "tahunLarap",
  statusStudiLayak: "tahunStudiLayak",
};
const STATUS: Record<string, string> = { RENCANA: "Rencana", SUDAH_ADA: "Sudah ada" };

export interface PilihanTagging {
  kode: string;
  /** Nama field asalnya di proyek, mis. "PKPN". */
  asal: string;
  label: string;
}
export type TaggingProyek = Record<string, PilihanTagging[]>;

function kelompok(item: FormItemNode, tab: string): string | null {
  if (item.key === "pokokPermasalahan") return "paketTagMasalah";
  if (item.key in DOKUMEN) return "paketTagDokumen";
  if (!["DROPDOWN", "CHECKBOX"].includes(item.fieldType)) return null;
  return tab === "dasar" ? "paketTagDasar" : tab === "tematik" ? "paketTagTematik" : null;
}

const itemTagging = (tabs: FormTabNode[] | undefined) =>
  (tabs ?? [])
    .filter((t) => t.isActive !== false)
    .flatMap((t) =>
      t.sections
        .filter((s) => s.isActive !== false)
        .flatMap((s) => s.items)
        .filter((i) => i.isActive !== false)
        .flatMap((item) => {
          const grup = kelompok(item, t.key);
          return grup ? [{ item, grup }] : [];
        }),
    );

/** Isian proyek -> pilihan tagging per kelompok, lengkap dengan labelnya. */
export function useTaggingProyek(
  tabs: FormTabNode[] | undefined,
  nilai: (key: string) => unknown,
  kegiatanId: string | null | undefined,
  // Isian proyek: nama pilihan yang ditambah sendiri ada di rinciannya.
  isian: FormValuesMap,
): TaggingProyek {
  const items = itemTagging(tabs);
  const data = useSourceData(items.map(({ item }) => sumberField(item)));
  const out: TaggingProyek = Object.fromEntries(KEY_TAGGING.map((k) => [k, []]));
  for (const { item, grup } of items) {
    const v = nilai(item.key);
    if (v == null || v === "" || v === false || v === "TIDAK_PERLU") continue;
    const tambah = (isi: string, label: string) =>
      out[grup].push({ kode: `${item.key}|${isi}`, asal: label ? item.label : "", label: label || item.label });
    if (item.key in DOKUMEN) {
      const tahun = nilai(DOKUMEN[item.key]);
      tambah("", [STATUS[String(v)] ?? String(v), tahun].filter(Boolean).join(" "));
    } else if (v === true) tambah("", "");
    else if (Array.isArray(v) && v.some((x) => typeof x === "number")) tambah("", v.join(", "));
    else {
      const rows = rowsForItem({ ...item, optionSource: sumberField(item) }, data, nilai, kegiatanId);
      for (const x of (Array.isArray(v) ? v : [v]).map(String))
        tambah(
          x,
          isian[item.key]?.rincian?.[x]?.nama ??
            item.options.find((o) => o.value === x && !item.optionSource)?.label ??
            rows?.find((r) => r.value === x)?.label ??
            x,
        );
    }
  }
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

export const teksTagging = (o: PilihanTagging) => (o.asal ? `${o.asal}: ${o.label}` : o.label);

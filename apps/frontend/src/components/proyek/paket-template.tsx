"use client";

import React from "react";
import { ChevronDown } from "lucide-react";
import type { FieldControlValue } from "@/components/master/field-control";
import { NamaIsian } from "@/components/master/nama-isian";
import { Label } from "@/components/ui/label";
import { petunjukPilih } from "@/lib/form-item-width";
import type { KategoriPaket, PaketRingkas } from "@/lib/form-score";
import { subLabel } from "@/lib/option-sources";
import type { Komponen, Paket, RincianPilihan, RO, RoRingkas } from "@/types";
import type { FormItemNode, FormTabNode } from "./proyek-form-dialog";

/**
 * Tab "Pemaketan". Bagian bertanda `perPaket` = isi jendela paket (satu di
 * antaranya diulang untuk tiap tahun), sisanya diisi sekali per proyek. Key di
 * bawah = isian inti (bentuknya khusus, tidak bisa dihapus dari kanvas); isian
 * lain = tambahan -> paket_form_value.
 */

export type PaketSection = FormTabNode["sections"][number];
export type FormValuesMap = Record<string, FieldControlValue>;

export const SUMBER_DANA = ["rm", "rmp", "pln", "sbsn", "kpbu"] as const;
export type SumberDana = (typeof SUMBER_DANA)[number];

/** Rincian 1 tahun paket. */
export type BarisTahun = {
  tahun: number;
  /** Hanya di form: KRO yang sudah dipilih, RO-nya belum. */
  kroId?: string;
  roId?: string;
  indikatorRoId?: string;
  satuanIro?: string;
  komponenId?: string;
  volumeRo?: number;
  volumeIro?: number;
} & Partial<Record<SumberDana, number>>;

/** Isian angka per tahun: key isian -> kolomnya di BarisTahun. */
export const ANGKA_TAHUN: Record<string, "volumeRo" | "volumeIro" | SumberDana> = {
  paketVolumeRo: "volumeRo",
  paketVolumeIro: "volumeIro",
  paketRm: "rm",
  paketRmp: "rmp",
  paketPln: "pln",
  paketSbsn: "sbsn",
  paketKpbu: "kpbu",
};
/** Diisi per tahun, di satu bagian yang isinya tetap (backend
 * src/master/isian-baku.ts). */
export const KEY_PER_TAHUN = new Set(["paketRo", "paketIndikatorRo", "paketKomponen", ...Object.keys(ANGKA_TAHUN)]);
export const bagianPerTahun = (s: { items: { key: string }[] }) => s.items.some((i) => KEY_PER_TAHUN.has(i.key));

export const PAKET_BAKU_KEYS = [
  "paketSatker",
  "paketName",
  "paketKategori",
  "paketLokasi",
  "paketLokasiRo",
  ...KEY_PER_TAHUN,
  // Tagging: dicentang dari isian proyek (lib/tagging-paket.ts).
  "paketTagMasalah",
  "paketTagDokumen",
  "paketTagDasar",
  "paketTagTematik",
];
/** Field inti Pemaketan — tidak bisa dihapus (backend juga menolak). */
export const PEMAKETAN_INTI_KEYS = new Set([...PAKET_BAKU_KEYS, "satkerBolehUbahPaket", "daftarPaket"]);
// Kolom NOT NULL / inti paket — selalu wajib.
export const PAKET_ALWAYS_REQUIRED_KEYS = ["paketName", "paketRo"];

const LOKASI = [
  "tipeKoordinat",
  "latitude",
  "longitude",
  "coordinates",
  "provinceId",
  "provinceName",
  "cityId",
  "cityName",
  "districtId",
  "districtName",
  "villageId",
  "villageName",
] as const;
/** Letak di peta dan wilayah administratifnya. */
export type LokasiIsian = {
  tipeKoordinat?: "TITIK" | "GARIS" | "POLIGON";
  latitude?: number;
  longitude?: number;
  coordinates?: number[][];
} & Partial<Record<Exclude<(typeof LOKASI)[number], "tipeKoordinat" | "latitude" | "longitude" | "coordinates">, string>>;

export const lokasiDari = (p: { [K in keyof LokasiIsian]?: LokasiIsian[K] | null }) =>
  Object.fromEntries(LOKASI.map((k) => [k, p[k] ?? undefined])) as LokasiIsian;

export interface PaketIsian extends LokasiIsian {
  /** Proyek baru: penanda sementara dari form, server menggantinya. */
  id?: string;
  kodePaket?: string;
  satkerId?: string;
  kategoriId?: string;
  name: string;
  lokasiRo: string[];
  alokasi: BarisTahun[];
  /** Paket lama yang belum punya tahun: dipakai tahun pertamanya. */
  roLama?: Pick<BarisTahun, "roId" | "indikatorRoId" | "satuanIro">;
  formValues: FormValuesMap;
}

export const paketKosong = (satkerId?: string | null): PaketIsian => ({
  satkerId: satkerId ?? undefined,
  name: "",
  lokasiRo: [],
  alokasi: [],
  formValues: {},
});

const angka = (v: unknown) => (v == null || v === "" ? undefined : Number(v));

/** Rincian rencana tiap tahun paket, urut tahun. */
export const rencanaPaket = (p: Paket) =>
  (p.alokasi ?? []).filter((a) => a.status === "RENCANA").sort((a, b) => a.tahun - b.tahun);
/** RO yang dipakai paket di semua tahunnya. */
export function roPaket(p: Paket): RoRingkas[] {
  const ro = rencanaPaket(p).flatMap((a) => a.ro ?? []);
  return ro.length ? [...new Map(ro.map((r) => [r.id, r])).values()] : p.ro ? [p.ro] : [];
}
/** "RBS.001 Jaringan irigasi". */
export const teksRo = (r: RoRingkas | null | undefined) => (r ? `${r.kro.code}.${r.code} ${r.name}` : "");

/** Paket dari server -> isian form. */
export function paketDariServer(p: Paket): PaketIsian {
  const lama = p.indikatorRo?.[0];
  return {
    id: p.id,
    kodePaket: p.kodePaket,
    satkerId: p.satkerId ?? undefined,
    kategoriId: p.kategoriId ?? undefined,
    name: p.name,
    lokasiRo: p.lokasiRo ?? [],
    alokasi: rencanaPaket(p).map((a) => ({
      tahun: a.tahun,
      roId: a.roId ?? undefined,
      indikatorRoId: a.indikatorRoId ?? undefined,
      satuanIro: a.satuanIro ?? undefined,
      komponenId: a.komponenId ?? undefined,
      volumeRo: angka(a.outputTarget),
      volumeIro: angka(a.outcomeTarget),
      ...Object.fromEntries(SUMBER_DANA.map((k) => [k, Number(a[k] ?? 0)])),
    })),
    roLama: p.roId
      ? { roId: p.roId, indikatorRoId: lama?.indikatorRoId, satuanIro: lama?.satuan ?? undefined }
      : undefined,
    ...lokasiDari(p),
    formValues: fromFormValueRows(p.formValues),
  };
}

export const totalAlokasi = (a: Partial<Record<SumberDana, number>>) =>
  SUMBER_DANA.reduce((s, k) => s + (a[k] ?? 0), 0);
export const totalPaket = (p: PaketIsian) => p.alokasi.reduce((s, a) => s + totalAlokasi(a), 0);

/** Isian -> body POST/PATCH /paket (dan `paket[]` Buat Proyek). Yang
 * dikosongkan dikirim null: di server, yang tidak dikirim tetap nilai lama. */
export function paketKePayload(p: PaketIsian) {
  return {
    name: p.name,
    satkerId: p.satkerId || null,
    kategoriId: p.kategoriId || null,
    lokasiRo: p.lokasiRo,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    alokasi: p.alokasi.map(({ kroId, ...a }) => a),
    ...Object.fromEntries(LOKASI.map((k) => [k, p[k] ?? null])),
    formValues: toFormValueList(p.formValues),
  };
}

/** Tahun paket: [2029, 2030, 2032] -> "2029–2030, 2032". */
export function teksTahun(tahun: number[]) {
  const deret: number[][] = [];
  for (const t of [...new Set(tahun)].sort((a, b) => a - b)) {
    const akhir = deret.at(-1);
    if (akhir?.at(-1) === t - 1) akhir.push(t);
    else deret.push([t]);
  }
  return deret.map((d) => (d.length > 1 ? `${d[0]}–${d.at(-1)}` : `${d[0]}`)).join(", ");
}

/** Bentuk lokasi di peta: "Garis, 14 titik". Kosong = belum digambar. */
export function teksLokasi(p: {
  tipeKoordinat?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  coordinates?: number[][] | null;
}) {
  if (p.tipeKoordinat === "GARIS" || p.tipeKoordinat === "POLIGON")
    return p.coordinates?.length
      ? `${p.tipeKoordinat === "GARIS" ? "Garis" : "Area"}, ${p.coordinates.length} titik`
      : "";
  return p.latitude != null && p.longitude != null
    ? `Titik ${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`
    : "";
}
/** Desa sampai provinsi, dipisah koma. */
export const teksWilayah = (p: { [K in "villageName" | "districtName" | "cityName" | "provinceName"]?: string | null }) =>
  [p.villageName, p.districtName, p.cityName, p.provinceName].filter(Boolean).join(", ");

/** Ringkasan rasio per tahun 1 paket (sama aturan backend ringkasIsian):
 * anggaran semua tahun, volume cuma tahun berkomponen Utama. */
export function ringkasIsianPaket(
  p: PaketIsian,
  roList: RO[],
  komponenList: Komponen[],
  kategoriList: KategoriPaket[] = [],
): PaketRingkas[] {
  const kategori = kategoriList.find((k) => k.id === p.kategoriId);
  return p.alokasi.map((a) => ({
    kategori,
    total: totalAlokasi(a),
    utama: (komponenList.find((k) => k.id === a.komponenId)?.jenis ?? "UTAMA") === "UTAMA",
    volumeRo: a.volumeRo ?? 0,
    satuanRo: roList.find((r) => r.id === a.roId)?.satuan?.name,
    iro: [{ volume: a.volumeIro ?? 0, satuan: a.satuanIro }],
  }));
}

/** Ringkasan per tahun paket dari server (alokasi RENCANA + komponen). */
export function ringkasPaketServer(p: Paket): PaketRingkas[] {
  return rencanaPaket(p).map((a) => ({
    kategori: p.kategori,
    total: Number(a.total ?? 0),
    utama: (a.komponen?.jenis ?? "UTAMA") === "UTAMA",
    volumeRo: Number(a.outputTarget ?? 0),
    satuanRo: a.ro?.satuan?.name,
    iro: [{ volume: Number(a.outcomeTarget ?? 0), satuan: a.satuanIro }],
  }));
}

/** Bagian Pemaketan yang diisi per paket (aktif). */
export function paketSections(tabs: FormTabNode[] | undefined): PaketSection[] {
  return (tabs?.find((t) => t.key === "pemaketan")?.sections ?? [])
    .filter((s) => s.perPaket && s.isActive !== false)
    .map((s) => ({ ...s, items: s.items.filter((i) => i.isActive !== false) }))
    .filter((s) => s.items.length);
}

export function isRequiredPaketItem(item: FormItemNode) {
  return PAKET_ALWAYS_REQUIRED_KEYS.includes(item.key) || !!item.required;
}

/** formValuesMap -> body `formValues` (sama format dgn proyek). */
export function toFormValueList(map: FormValuesMap) {
  return Object.entries(map)
    .filter(([, v]) => v.value !== undefined && v.value !== "")
    .map(([key, v]) => ({ key, value: v.value, note: v.note, rincian: v.rincian }));
}

/** Baris *_form_value dari backend -> formValuesMap. */
export function fromFormValueRows(
  rows:
    | {
        item: { key: string; fieldType?: string; optionSource?: string | null };
        option?: { value: string } | null;
        valueText?: string | null;
        valueNumber?: number | null;
        rincian?: RincianPilihan | null;
      }[]
    | undefined,
): FormValuesMap {
  const map: FormValuesMap = {};
  for (const fv of rows ?? []) {
    // Centang banyak, indikator proyek, dan daftar disimpan sebagai JSON array.
    if (["CHECKBOX", "INDIKATOR", "DAFTAR"].includes(fv.item.fieldType ?? "") && fv.valueText?.startsWith("[")) {
      try {
        map[fv.item.key] = { value: JSON.parse(fv.valueText), rincian: fv.rincian ?? undefined };
        continue;
      } catch {
        // bukan JSON — perlakukan seperti nilai biasa di bawah
      }
    }
    // Checkbox polos tercentang tidak menyimpan value/valueText/valueNumber
    // apa pun — cuma keberadaan barisnya = "dicentang" (lihat
    // proyek.service.ts hitungEvaluasi). Kalau ketiganya kosong & item ini
    // tidak punya opsi, itu tandanya checkbox true, bukan field kosong.
    const value =
      fv.option?.value ??
      fv.valueNumber ??
      fv.valueText ??
      (fv.option ? undefined : true);
    map[fv.item.key] = {
      value,
      note: fv.option ? (fv.valueText ?? undefined) : undefined,
    };
  }
  return map;
}

/** Label isian inti paket (asterisk ikut wajib/tidaknya). */
export function PaketLabel({ item, htmlFor }: { item: FormItemNode; htmlFor?: string }) {
  return (
    <Label htmlFor={htmlFor}>
      <NamaIsian item={item} />
      {isRequiredPaketItem(item) && <span className="text-destructive"> *</span>}
    </Label>
  );
}

/** Isian inti paket di halaman Form Proyek: bentuknya sama dengan di jendela
 * paket (paket-dialog.tsx), pilihannya baru ada setelah proyeknya dibuat. */
export function ContohIsianPaket({ item }: { item: FormItemNode }) {
  const kotak = (judul: React.ReactNode, teks: string, akhir?: React.ReactNode) => (
    <div className="min-w-0 space-y-2">
      {judul}
      <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-input bg-background px-2.5 text-sm text-muted-foreground">
        <span className="truncate">{teks}</span>
        {akhir}
      </div>
    </div>
  );
  const nama = <PaketLabel item={item} />;
  const panah = <ChevronDown size={16} className="shrink-0" aria-hidden />;
  if (item.key === "paketRo")
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {kotak(<Label>{subLabel(item, "kro")}</Label>, "Pilih KRO", panah)}
        {kotak(nama, petunjukPilih(item), panah)}
      </div>
    );
  if (item.key.startsWith("paketTag")) return kotak(nama, "Dicentang dari isian proyek");
  if (item.key === "paketLokasi")
    return kotak(nama, "Belum ada di peta", <span className="font-medium text-primary">Buka peta</span>);
  if (item.key in ANGKA_TAHUN) return kotak(nama, "", <span className="tabular-nums">{item.petunjuk ?? "0"}</span>);
  return item.fieldType === "TEXT" ? kotak(nama, item.petunjuk ?? "") : kotak(nama, petunjukPilih(item), panah);
}

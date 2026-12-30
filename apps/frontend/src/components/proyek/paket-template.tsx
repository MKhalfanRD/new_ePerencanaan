"use client";

import React from "react";
import { ChevronDown } from "lucide-react";
import type { FieldControlValue } from "@/components/master/field-control";
import { NamaIsian } from "@/components/master/nama-isian";
import { Label } from "@/components/ui/label";
import { petunjukPilih } from "@/lib/form-item-width";
import type { KategoriPaket, PaketRingkas } from "@/lib/form-score";
import type { Komponen, Paket, RincianPilihan, RO } from "@/types";
import type { FormItemNode, FormTabNode } from "./proyek-form-dialog";

/**
 * Tab "Pemaketan" format baru. Bagian bertanda `perPaket` = kartu di dialog
 * paket (diisi per paket), sisanya diisi sekali per proyek (saldo,
 * izin satker, daftar paket). Key di bawah = field inti (renderer khusus,
 * tidak bisa dihapus dari kanvas); field lain = custom -> paket_form_value.
 */

export type PaketSection = FormTabNode["sections"][number];
export type FormValuesMap = Record<string, FieldControlValue>;

// Komponen, volume RO/IRO & sumber dana diisi per tahun di paketAlokasi.
export const PAKET_BAKU_KEYS = [
  "paketSatker",
  "paketName",
  "paketKategori",
  "paketRo",
  "paketIndikatorRo",
  "paketTahun",
  "paketAlokasi",
  "paketLokasiRo",
  "paketLokasi",
  // Tagging: dicentang dari isian proyek (lib/tagging-paket.ts).
  "paketTagMasalah",
  "paketTagDokumen",
  "paketTagDasar",
  "paketTagTematik",
];
export const PEMAKETAN_PROYEK_KEYS = [
  "saldoVolumeRo",
  "saldoVolumeIro",
  "satkerBolehUbahPaket",
  "daftarPaket",
];
/** Field inti Pemaketan — tidak bisa dihapus (backend juga menolak). */
export const PEMAKETAN_INTI_KEYS = new Set([
  ...PAKET_BAKU_KEYS,
  ...PEMAKETAN_PROYEK_KEYS,
]);
// Kolom NOT NULL / inti paket — selalu wajib.
export const PAKET_ALWAYS_REQUIRED_KEYS = ["paketName", "paketRo", "paketTahun"];

export const SUMBER_DANA = ["rm", "rmp", "pln", "sbsn", "kpbu"] as const;
export type SumberDana = (typeof SUMBER_DANA)[number];

/** Rincian 1 tahun: 1 komponen, volume RO/IRO & rupiah per sumber dana. */
export type BarisTahun = {
  tahun: number;
  komponenId?: string;
  volumeRo?: number;
  volumeIro?: number;
} & Partial<Record<SumberDana, number>>;

export interface PaketIsian {
  id?: string;
  kodePaket?: string;
  satkerId?: string;
  kategoriId?: string;
  name: string;
  roId: string;
  lokasiRo: string[];
  // 1 Indikator RO per paket; volumenya per tahun.
  indikatorRoId?: string;
  satuanIro?: string;
  tahunMulai?: number;
  tahunSelesai?: number;
  alokasi: BarisTahun[];
  lokasiSamaProyek: boolean;
  provinceId?: string;
  provinceName?: string;
  cityId?: string;
  cityName?: string;
  districtId?: string;
  districtName?: string;
  villageId?: string;
  villageName?: string;
  tipeKoordinat?: "TITIK" | "GARIS" | "POLIGON";
  latitude?: number;
  longitude?: number;
  coordinates?: number[][];
  formValues: FormValuesMap;
}

export const paketKosong = (satkerId?: string | null): PaketIsian => ({
  satkerId: satkerId ?? undefined,
  name: "",
  roId: "",
  lokasiRo: [],
  alokasi: [],
  lokasiSamaProyek: true,
  formValues: {},
});

const angka = (v: unknown) => (v == null || v === "" ? undefined : Number(v));

/** Paket dari server -> isian form. */
export function paketDariServer(p: Paket): PaketIsian {
  return {
    id: p.id,
    kodePaket: p.kodePaket,
    satkerId: p.satkerId ?? undefined,
    kategoriId: p.kategoriId ?? undefined,
    name: p.name,
    roId: p.roId,
    lokasiRo: p.lokasiRo ?? [],
    indikatorRoId: p.indikatorRo?.[0]?.indikatorRoId,
    satuanIro: p.indikatorRo?.[0]?.satuan ?? undefined,
    tahunMulai: p.tahunMulai ?? undefined,
    tahunSelesai: p.tahunSelesai ?? undefined,
    alokasi: (p.alokasi ?? [])
      .filter((a) => a.status === "RENCANA")
      .map((a) => ({
        tahun: a.tahun,
        komponenId: a.komponenId ?? undefined,
        volumeRo: angka(a.outputTarget),
        volumeIro: angka(a.outcomeTarget),
        ...Object.fromEntries(SUMBER_DANA.map((k) => [k, Number(a[k] ?? 0)])),
      })),
    lokasiSamaProyek: p.lokasiSamaProyek ?? true,
    provinceId: p.provinceId ?? undefined,
    provinceName: p.provinceName ?? undefined,
    cityId: p.cityId ?? undefined,
    cityName: p.cityName ?? undefined,
    districtId: p.districtId ?? undefined,
    districtName: p.districtName ?? undefined,
    villageId: p.villageId ?? undefined,
    villageName: p.villageName ?? undefined,
    tipeKoordinat: p.tipeKoordinat ?? undefined,
    latitude: p.latitude ?? undefined,
    longitude: p.longitude ?? undefined,
    coordinates: p.coordinates ?? undefined,
    formValues: fromFormValueRows(p.formValues),
  };
}

export const totalAlokasi = (a: Partial<Record<SumberDana, number>>) =>
  SUMBER_DANA.reduce((s, k) => s + (a[k] ?? 0), 0);

/** Alokasi yang tahunnya di dalam rentang paket. */
export const alokasiDalamRentang = (p: PaketIsian) =>
  p.alokasi.filter(
    (a) =>
      (!p.tahunMulai || a.tahun >= p.tahunMulai) &&
      (!p.tahunSelesai || a.tahun <= p.tahunSelesai),
  );

export const totalPaket = (p: PaketIsian) =>
  alokasiDalamRentang(p).reduce((s, a) => s + totalAlokasi(a), 0);

/** Isian -> body POST/PATCH /paket (dan `paket[]` Buat Proyek). */
export function paketKePayload(p: PaketIsian) {
  return {
    name: p.name,
    roId: p.roId,
    satkerId: p.satkerId || undefined,
    kategoriId: p.kategoriId || undefined,
    lokasiRo: p.lokasiRo,
    indikatorRoId: p.indikatorRoId || undefined,
    satuanIro: p.satuanIro || undefined,
    tahunMulai: p.tahunMulai,
    tahunSelesai: p.tahunSelesai,
    alokasi: alokasiDalamRentang(p),
    lokasiSamaProyek: p.lokasiSamaProyek,
    provinceId: p.provinceId,
    provinceName: p.provinceName,
    cityId: p.cityId,
    cityName: p.cityName,
    districtId: p.districtId,
    districtName: p.districtName,
    villageId: p.villageId,
    villageName: p.villageName,
    tipeKoordinat: p.lokasiSamaProyek ? undefined : (p.tipeKoordinat ?? "TITIK"),
    latitude: p.latitude,
    longitude: p.longitude,
    coordinates: p.coordinates,
    formValues: toFormValueList(p.formValues),
  };
}

/** Ringkasan rasio/saldo per tahun 1 paket (sama aturan backend
 * paketRingkasDb): anggaran semua tahun, volume cuma tahun berkomponen UTAMA. */
export function ringkasIsianPaket(
  p: PaketIsian,
  roList: RO[],
  komponenList: Komponen[],
  kategoriList: KategoriPaket[] = [],
): PaketRingkas[] {
  const kategori = kategoriList.find((k) => k.id === p.kategoriId);
  const satuanRo = roList.find((r) => r.id === p.roId)?.satuan?.name;
  return alokasiDalamRentang(p).map((a) => ({
    kategori,
    total: totalAlokasi(a),
    utama: (komponenList.find((k) => k.id === a.komponenId)?.jenis ?? "UTAMA") === "UTAMA",
    volumeRo: a.volumeRo ?? 0,
    satuanRo,
    iro: [{ volume: a.volumeIro ?? 0, satuan: p.satuanIro }],
  }));
}

/** Ringkasan per tahun paket dari server (alokasi RENCANA + komponen). */
export function ringkasPaketServer(p: Paket): PaketRingkas[] {
  return (p.alokasi ?? [])
    .filter((a) => a.status === "RENCANA")
    .map((a) => ({
      kategori: p.kategori,
      total: Number(a.total ?? 0),
      utama: (a.komponen?.jenis ?? "UTAMA") === "UTAMA",
      volumeRo: Number(a.outputTarget ?? 0),
      satuanRo: p.ro?.satuan?.name,
      iro: [{ volume: Number(a.outcomeTarget ?? 0), satuan: p.indikatorRo?.[0]?.satuan }],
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
    // Checkbox multi-pilih & indikator proyek disimpan sebagai JSON array.
    if (["CHECKBOX", "INDIKATOR"].includes(fv.item.fieldType ?? "") && fv.valueText?.startsWith("[")) {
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

/** Label field baku paket (asterisk ikut wajib/tidaknya). */
export function PaketLabel({ item, htmlFor }: { item: FormItemNode; htmlFor?: string }) {
  return (
    <Label className="text-xs" htmlFor={htmlFor}>
      <NamaIsian item={item} />
      {isRequiredPaketItem(item) && <span className="text-destructive"> *</span>}
    </Label>
  );
}

// Bentuk isian inti paket di halaman Form Proyek. Kontrol aslinya baru bisa
// dipakai setelah ada proyek dan paketnya (paket-dialog.tsx).
const CONTOH_PILIH: Record<string, string[]> = {
  paketRo: ["Pilih KRO", "Pilih KRO dulu"],
  paketIndikatorRo: ["Pilih RO dulu"],
  paketTahun: ["Mulai", "Selesai"],
  paketLokasiRo: ["Pilih provinsi"],
};
const CONTOH_ISI: Record<string, string> = {
  paketAlokasi: "Komponen, volume, dan sumber dana tiap tahun",
  paketLokasi: "Sama dengan lokasi proyek, atau lokasi sendiri",
};
export function ContohIsianPaket({ item }: { item: FormItemNode }) {
  const pilih =
    CONTOH_PILIH[item.key] ??
    (["paketSatker", "paketKategori"].includes(item.key) ? [petunjukPilih(item)] : null);
  const isi = pilih ?? [
    item.key.startsWith("paketTag")
      ? "Dicentang dari isian proyek"
      : (CONTOH_ISI[item.key] ?? item.petunjuk ?? ""),
  ];
  return (
    <div className="space-y-1.5">
      <PaketLabel item={item} />
      <div className="flex gap-2">
        {isi.map((teks) => (
          <div
            key={teks}
            className="flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-xs text-muted-foreground"
          >
            <span className="truncate">{teks}</span>
            {pilih && <ChevronDown size={14} className="shrink-0" aria-hidden />}
          </div>
        ))}
      </div>
    </div>
  );
}

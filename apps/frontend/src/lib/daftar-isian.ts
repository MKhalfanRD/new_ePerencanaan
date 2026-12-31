import type { RincianPilihan } from "@/types";
import { formatRupiahShort } from "./format-rupiah";

/**
 * Isian DAFTAR: tabel beberapa baris, mis. "Dokumen teknis". Kolomnya diatur
 * admin di Form Proyek. Nilainya = urutan id baris, isinya di `rincian`,
 * dokumennya per baris. Aturan sama dengan backend src/common/daftar-isian.ts.
 */
export const JENIS_KOLOM = {
  TEKS: { nama: "Teks", contoh: "55 km" },
  TAHUN: { nama: "Tahun", contoh: "2026" },
  RUPIAH: { nama: "Rupiah", contoh: "Rp 45 M" },
  ANGKA: { nama: "Angka", contoh: "1.250" },
} as const;
export type JenisKolom = keyof typeof JENIS_KOLOM;
export interface KolomDaftar {
  key: string;
  label: string;
  jenis: JenisKolom;
  aktif?: boolean;
}
export interface KonfigDaftar {
  kolom: KolomDaftar[];
}
type Baris = RincianPilihan[string];

/** Kolom pertama selalu nama barisnya, disimpan di luar `isi`. */
export const KOLOM_NAMA = "nama";
export const KOLOM_BAWAAN: KolomDaftar[] = [
  { key: KOLOM_NAMA, label: "Nama", jenis: "TEKS" },
  { key: "tahun", label: "Tahun", jenis: "TAHUN" },
  { key: "keterangan", label: "Keterangan", jenis: "TEKS" },
];

/** Kolom yang tampil. */
export const kolomTampil = (konfig: KonfigDaftar | null | undefined) =>
  (konfig?.kolom ?? []).filter((k) => k.aktif !== false);

/** crypto.randomUUID tidak tersedia di http biasa. */
export const idBaru = () => `x-${Math.random().toString(36).slice(2, 10)}`;

/** "DED bendung (2000)": nama + tahun dari kolom tahun pertama. */
export function namaBaris(konfig: KonfigDaftar | null | undefined, b: Baris | undefined): string {
  const tahun = kolomTampil(konfig).find((k) => k.jenis === "TAHUN");
  const v = tahun && b?.isi?.[tahun.key];
  return `${b?.nama ?? ""}${v ? ` (${v})` : ""}`;
}

export const kosong = (b: Baris | undefined) =>
  !b?.nama?.trim() && !Object.values(b?.isi ?? {}).some((v) => v != null && v !== "");

/** Isi sel untuk dibaca; "" = belum diisi. `penuh` = rupiah tidak diringkas. */
export function teksSel(k: KolomDaftar, b: Baris | undefined, penuh = false): string {
  const v = k.key === KOLOM_NAMA ? b?.nama : b?.isi?.[k.key];
  if (v == null || v === "") return "";
  if (k.jenis === "RUPIAH")
    return penuh ? `Rp ${Number(v).toLocaleString("id-ID")}` : Number(v) ? formatRupiahShort(v) : "Rp 0";
  if (k.jenis === "ANGKA") return Number(v).toLocaleString("id-ID", { maximumFractionDigits: 4 });
  return String(v);
}

/** Satu baris sebagai kalimat, untuk file export. */
export const teksBaris = (konfig: KonfigDaftar | null | undefined, b: Baris | undefined) =>
  [
    namaBaris(konfig, b),
    ...kolomTampil(konfig)
      .filter((k) => k.key !== KOLOM_NAMA && k.jenis !== "TAHUN")
      .map((k) => [k.label, teksSel(k, b, true)])
      .filter(([, isi]) => isi)
      .map(([label, isi]) => `${label} ${isi}`),
  ].join(" · ");

/** Yang salah di satu baris, atau null. Baris kosong tidak disimpan, kecuali
 * sudah ada dokumennya. */
export function salahBaris(
  konfig: KonfigDaftar | null | undefined,
  b: Baris | undefined,
  adaDokumen = false,
): { key: string; pesan: string } | null {
  if (kosong(b) && !adaDokumen) return null;
  const nama = konfig?.kolom[0]?.label ?? "Nama";
  if (!b?.nama?.trim()) return { key: KOLOM_NAMA, pesan: `${nama} belum diisi` };
  for (const k of kolomTampil(konfig)) {
    const v = b!.isi?.[k.key];
    if (k.jenis !== "TAHUN" || v == null || v === "") continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1900 || n > 2100)
      return { key: k.key, pesan: `${k.label} harus 4 angka, misalnya ${new Date().getFullYear()}` };
  }
  return null;
}

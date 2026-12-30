import type { LucideIcon } from "lucide-react";
import {
  Calculator,
  ClipboardCheck,
  FileText,
  Gauge,
  Layers,
  ListChecks,
  MapPin,
  ScrollText,
  Tags,
} from "lucide-react";

// Tata letak isian, dipakai form pengisi, dialog paket, dan kanvas Master
// Data › Form Proyek supaya ketiganya selalu sama.

/** Lebar isian (form_item.width) dalam satu baris form. */
export const LEBAR_ISIAN = {
  FULL: { label: "Penuh", kelas: "col-span-full" },
  HALF: { label: "Setengah", kelas: "sm:col-span-6" },
  THIRD: { label: "Sepertiga", kelas: "sm:col-span-4" },
  QUARTER: { label: "Seperempat", kelas: "sm:col-span-6 md:col-span-3" },
} as const;
export type LebarIsian = keyof typeof LEBAR_ISIAN;
export const GRID_FORM = "grid grid-cols-1 gap-3 sm:grid-cols-12";
/** Isian lanjutan, di bawah induknya. */
export const KELAS_LANJUTAN = "col-span-full border-l-2 border-primary/30 pl-4";
/** Isi tab menjorok sejajar judulnya; tab yang isinya tabel selebar form. */
export const jorokTab = (key: string) => (key === "kinerja" ? "" : "pl-12");

const TIPE_PENUH = new Set(["FIELDBOX", "UPLOAD", "CHECKBOX"]);

/** Belum diatur admin: isian panjang selebar penuh, lainnya setengah. */
export const lebarIsian = (item: { fieldType: string; width?: LebarIsian | null }): LebarIsian =>
  item.width ?? (TIPE_PENUH.has(item.fieldType) ? "FULL" : "HALF");
export const kelasLebar = (item: { fieldType: string; width?: LebarIsian | null }) =>
  LEBAR_ISIAN[lebarIsian(item)].kelas;

/** Nama isian di dalam kalimat: "Sumber Usulan Proyek" -> "sumber usulan" (singkatan seperti PKPN tetap). */
export const namaBiasa = (label: string) =>
  label
    .replace(/\s+proyek$/i, "")
    .replace(/\S+/g, (w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()));

/** Teks kotak pilihan yang masih kosong. */
export const petunjukPilih = (item: { label: string; petunjuk?: string | null }) =>
  item.petunjuk ?? `Pilih ${namaBiasa(item.label)}`;

// Isian bawaan yang bentuknya bukan satu kotak (peta, tabel, pilihan bertingkat).
const BUKAN_KOTAK = new Set([
  "provinceId",
  "latitude",
  "statusStudiLayak",
  "statusDed",
  "statusDokumenLingkungan",
  "statusLarap",
  "kewenangan",
  "kebutuhanTanah",
  "kegiatanPrioritasId",
  "indikatorSasaranProgramId",
  "indikatorSasaranKegiatanId",
  "dokumenPendukung",
  "daftarPaket",
  "paketRo",
  "paketIndikatorRo",
  "paketTahun",
  "paketAlokasi",
  "paketLokasi",
]);
/** Petunjuk tampil di bawah isian ini; isian lain di dalam kotaknya selama kosong. */
export const petunjukDiBawah = (item: { key: string; fieldType: string }) =>
  BUKAN_KOTAK.has(item.key) || item.fieldType === "CHECKBOX" || item.fieldType === "DATE";

const IKON_TAB: Record<string, LucideIcon> = {
  dasar: ScrollText,
  kesiapan: ListChecks,
  kinerja: Gauge,
  tematik: Tags,
  pemaketan: Layers,
  valuasi: Calculator,
  evaluasi: ClipboardCheck,
  lokasi: MapPin,
};
/** Ikon tab, sama di form pengisi dan detail proyek. */
export const ikonTab = (key: string) => IKON_TAB[key] ?? FileText;

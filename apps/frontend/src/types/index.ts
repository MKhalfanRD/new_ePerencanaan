import type { KategoriPaket } from "@/lib/form-score";

export interface User {
  id: string;
  username: string;
  name: string;
  role: string;
  /** Cakupan kegiatan role (mis. "7691"). null = lintas kegiatan
   * (SUPER_ADMIN/ADMINISTRATOR). */
  kegiatanId?: string | null;
  /** Template izin yang dipinjam role turunan (mis. OPERATOR_7691 -> SATKER).
   * Selalu cek lewat punyaRole() di lib/role.ts, bukan == kode role. */
  baseRole?: string | null;
  /** Tingkat akun: balaiId kosong = pusat; balai saja = akun Balai;
   * balai + satker = akun Satker. balaiKegiatanId = kegiatan balai. */
  balaiId?: number | null;
  satkerId?: string | null;
  balaiKegiatanId?: string | null;
}

export interface KegiatanPrioritas {
  id: string;
  code: string;
  name: string;
  programPrioritas: {
    id: string;
    code: string;
    name: string;
    prioritasNasional: { id: string; code: string; name: string };
  };
}

/** Tree PN > PP > KP lengkap dari satu request, dipakai untuk select
 * berjenjang (pilih PN dulu, lalu PP-nya, lalu KP-nya). */
export interface PrioritasNasional {
  id: string;
  code: string;
  name: string;
  programPrioritas: {
    id: string;
    code: string;
    name: string;
    kegiatanPrioritas: { id: string; code: string; name: string }[];
  }[];
}

/** Isian 1 FormItem (Form Proyek, Master Data) pada sebuah Proyek —
 * dicocokkan ke item/opsi lewat FormItem.key, lihat form-proyek-tab.tsx &
 * form-skor.ts di backend. */
/** Per nilai pilihan centang: nama (pilihan tambahan sendiri) & keterangan. */
export type RincianPilihan = Record<string, { nama?: string; ket?: string }>;

export interface ProyekFormValue {
  id: string;
  itemId: string;
  item: { key: string; label: string; fieldType?: string; optionSource?: string | null };
  optionId?: string | null;
  option?: { value: string; label: string } | null;
  valueText?: string | null;
  valueNumber?: number | null;
  rincian?: RincianPilihan | null;
}

export interface Balai {
  id: number;
  name: string;
  shortName?: string;
  code?: string;
  latitude?: number;
  longitude?: number;
  /** Kalau false, SATKER balai ini tidak bisa membuat paket baru. */
  isActive: boolean;
  /** Kegiatan yang ditangani balai (form proyek balai ini ikut kegiatan ini). */
  kegiatanId?: string | null;
}

export interface Periode {
  id: number;
  startYear: number;
  endYear: number;
  label: string;
  isActive: boolean;
}

export interface RO {
  id: string;
  name: string;
  code: string;
  /** Satuan resmi RO (kolom "Satuan RO" di referensi 1.xlsx, mis. "Unit",
   * "Km") — mengunci field Volume RO di form Alokasi. Dari master Satuan. */
  satuanId?: string | null;
  satuan?: { id: string; name: string } | null;
  /** 1 RO bisa mencakup banyak provinsi. */
  provinsi?: { id: string; provinceId: string; provinceName: string }[];
  kro: {
    id: string;
    name: string;
    code: string;
    kegiatan: {
      id: string;
      name: string;
      code: string;
      program: {
        id: string;
        name: string;
        code: string;
      };
    };
  };
  indikatorRO?: IndikatorRO[];
}

export interface IndikatorRO {
  id: string;
  nama: string;
  roId: string;
  /** 1 Indikator RO bisa punya banyak satuan — user pilih salah satu saat
   * mengisi Alokasi. */
  satuanList?: { id: string; satuanId: string; satuan: { id: string; name: string } }[];
}

export interface Komponen {
  id: string;
  code: string;
  name: string;
  roId: string;
  satuanId?: string | null;
  satuan?: { id: string; name: string } | null;
  /** UTAMA | PENDUKUNG — volume rasio & saldo cuma dari paket UTAMA. */
  jenis?: "UTAMA" | "PENDUKUNG";
}

export interface Paket {
  id: string;
  proyekId: string;
  kodePaket?: string;
  name: string;
  roId: string;
  ro: RO;
  satkerId?: string | null;
  satker?: { id: string; name: string } | null;
  kategoriId?: string | null;
  kategori?: KategoriPaket | null;
  // Format lama — tidak diisi lagi dari form.
  jenis?: "FISIK" | "NON_FISIK" | null;
  masaPelaksanaan?: "SINGLE_YEAR" | "MULTI_YEAR" | null;
  dokLingStatus?: string;
  lokasiRo?: string[];
  // 1 Indikator RO per paket (volumenya per tahun di alokasi).
  indikatorRo?: {
    id: string;
    indikatorRoId: string;
    satuan?: string | null;
    indikatorRo?: IndikatorRO;
  }[];
  tahunMulai?: number | null;
  tahunSelesai?: number | null;
  lokasiSamaProyek?: boolean;
  provinceId?: string | null;
  provinceName?: string | null;
  cityId?: string | null;
  cityName?: string | null;
  districtId?: string | null;
  districtName?: string | null;
  villageId?: string | null;
  villageName?: string | null;
  tipeKoordinat?: "TITIK" | "GARIS" | "POLIGON" | null;
  latitude?: number | null;
  longitude?: number | null;
  coordinates?: number[][] | null;
  // Untuk ranking prioritas antar paket — algoritma penilaian menyusul.
  score?: string;
  alokasi: Alokasi[];
  // Isian field custom tab Pemaketan (paket_form_value, bentuk sama).
  formValues?: ProyekFormValue[];
}

export interface Alokasi {
  id: string;
  paketId: string;
  tahun: number;
  status: "RENCANA" | "REALISASI";
  // Rincian per tahun: komponen tahun itu (volume di outputTarget/outcomeTarget).
  komponenId?: string | null;
  komponen?: Komponen | null;
  rm: string;
  rmp: string;
  pln: string;
  sbsn: string;
  kpbu: string;
  total: string;
  outputTarget?: string;
  outputUnit?: string;
  outcomeTarget?: string;
  outcomeUnit?: string;
  catatan?: string;
  updatedAt: string;
  lokasi: LokasiAlokasi[];
  // Hadir kalau di-include dari endpoint alokasi (bukan dari nested Proyek.paket[].alokasi)
  paket?: Paket;
}

export interface LokasiAlokasi {
  id: string;
  name?: string;
  tipeKoordinat: "TITIK" | "GARIS" | "POLIGON";
  latitude?: number;
  longitude?: number;
  coordinates?: number[][];
  provinceId?: string;
  provinceName?: string;
  cityId?: string;
  cityName?: string;
  districtId?: string;
  districtName?: string;
  villageId?: string;
  villageName?: string;
  createdAt: string;
}

export type StatusKriteriaTeknis = "RENCANA" | "SUDAH_ADA" | "TIDAK_PERLU";

export interface DokumenPendukung {
  id: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  size: number;
  createdAt: string;
  // Diisi kalau dokumen ini adalah jawaban field UPLOAD di form dinamis
  // (bukan dokumen umum tab "Visual dan Pelaporan").
  formItemId?: string | null;
  // Dokumen milik satu pilihan centang (nilai pilihannya).
  barisId?: string | null;
}

export interface Proyek {
  id: string;
  kodeProyek?: string;
  projectName: string;
  kewenangan: "PUSAT" | "DAERAH";
  status: "DRAFT" | "DIAJUKAN" | "DIPERIKSA" | "DIKEMBALIKAN" | "APPROVED";
  // Pemaketan: saldo (kosong = tanpa batas) & izin satker ubah paket.
  saldoVolumeRo?: string | null;
  saldoVolumeIro?: string | null;
  satkerBolehUbahPaket?: boolean;
  catatan?: string;
  balai: Balai;
  /** Kegiatan proyek — dikunci setelah dibuat; semua paket wajib RO kegiatan ini.
   * null hanya untuk data lama yang belum bisa ditentukan. */
  kegiatanId?: string | null;
  kegiatan?:
    | (RO["kro"]["kegiatan"] & { formTemplate?: { tampilSkor: boolean } | null })
    | null;
  periode: Periode;
  kebutuhanTanah: boolean;
  wilayahSungaiId?: string;
  wilayahSungai?: { id: string; name: string };
  tipeKoordinat?: "TITIK" | "GARIS" | "POLIGON";
  coordinates?: number[][];
  latitude?: number;
  longitude?: number;
  provinceId?: string;
  provinceName?: string;
  cityId?: string;
  cityName?: string;
  districtId?: string;
  districtName?: string;
  villageId?: string;
  villageName?: string;

  // === Dasar Pelaksanaan === nama dari master data SumberUsulanProyek
  sumberUsulanProyek?: string;
  sumberUsulanLainnya?: string;
  justifikasiProyek?: string;

  // === Riwayat & kesiapan pekerjaan === StudiLayak/DED/LARAP — angka tahun polos sesuai DB.xlsx
  tahunStudiLayak?: number;
  statusStudiLayak?: StatusKriteriaTeknis;
  tahunDed?: number;
  statusDed?: StatusKriteriaTeknis;
  tahunLarap?: number;
  statusLarap?: StatusKriteriaTeknis;
  tahunDokumenLingkungan?: number;
  statusDokumenLingkungan?: StatusKriteriaTeknis;

  // === Tagging === RPJMN (PN>PP>KP), RENSTRA (SP/ISP, SK/ISK), RENJA (Tematik, PKPN)
  kegiatanPrioritasId?: string;
  kegiatanPrioritas?: KegiatanPrioritas;
  pkpnId?: string;
  pkpn?: { id: string; name: string };
  indikatorSasaranProgramId?: string;
  indikatorSasaranProgram?: {
    id: string;
    name: string;
    satuan?: string;
    sasaranProgram: { id: string; name: string };
  };
  indikatorSasaranKegiatanId?: string;
  indikatorSasaranKegiatan?: {
    id: string;
    name: string;
    satuan?: string;
    sasaranKegiatan: { id: string; name: string };
  };
  tematikRenjaId?: string;
  tematikRenja?: { id: string; name: string };
  /** Penanda per tahun: daftar tahun yang dicentang. */
  fkb: number[];
  fkw: number[];
  mpa: number[];
  taggingDinamis: string[];

  // === Dokumen pendukung & catatan ===
  dokumenPendukung?: DokumenPendukung[];
  catatanPembina?: string;
  catatanSspsda?: string;

  /** Skor MCA 0..1, dideteksi & dihitung otomatis oleh backend — TIDAK
   * pernah diisi manual dari form. */
  skorEvaluasi?: string | null;
  formValues?: ProyekFormValue[];

  paket: Paket[];
  createdBy: {
    id: string;
    name: string;
    username: string;
    role: { code: string; name: string };
  };
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

"use client";

import React, { useEffect, useState } from "react";
import { useForm, FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ChevronLeft, ChevronRight, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetFooter,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FieldControl,
  PetunjukBawah,
  type FieldControlValue,
} from "@/components/master/field-control";
import { rowsForItem, subLabel, useSourceData } from "@/lib/option-sources";
import { kondisiTerpenuhi } from "@/lib/form-condition";
import {
  fmtSkor,
  ringkasPaket,
  ringkasPerKategori,
  skorField,
  type KategoriPaket,
} from "@/lib/form-score";
import { pilihPeriode } from "@/lib/periode";
import { ValuasiPerKategori } from "./kategori-paket";
import {
  PAKET_ALWAYS_REQUIRED_KEYS,
  PEMAKETAN_INTI_KEYS,
  PemaketanBakuPreview,
  fromFormValueRows,
  paketDariServer,
  paketKePayload,
  paketSections,
  ringkasIsianPaket,
  toFormValueList,
  totalPaket,
  type PaketIsian,
} from "./paket-template";
import { nilaiProyekTersimpan, useTaggingProyek } from "@/lib/tagging-paket";
import { indikatorTampil, itemIndikator, pengembanganDiProyek, type KonfigIndikator } from "@/lib/indikator";
import { TabelIndikator } from "./tabel-indikator";
import { AngkaInput, PaketDialog, statusSaldo, teksAngka } from "./paket-dialog";
import { RingkasSaldoProyek } from "@/components/anggaran/saldo-kegiatan";
import { formatRupiah } from "@/lib/format-rupiah";
import { useAuthStore } from "@/store/auth";
import { cn } from "@/lib/utils";
import {
  GRID_FORM,
  ikonTab,
  kelasLebar,
  namaBiasa,
  type LebarIsian,
} from "@/lib/form-item-width";
import api from "@/lib/api";
import { CascadingWilayah } from "@/components/map/cascading-wilayah";
import { LokasiPeta } from "@/components/map/lokasi-peta";
import {
  Balai,
  Periode,
  RO,
  Komponen,
  Proyek,
  PrioritasNasional,
} from "@/types";

const toOptionalNumber = (v: string) => (v === "" ? undefined : Number(v));
const angkaAtauNull = (v: unknown) => (v == null || v === "" ? null : Number(v));

// Sentinel untuk opsi "tidak dipilih" pada Select opsional — Radix Select
// tidak mengizinkan value="".
const NONE = "__NONE__";

interface KegiatanOpt {
  id: string;
  name: string;
  code: string;
  program: { id: string; name: string; code: string };
}

export interface FormItemOption {
  id: string;
  value: string;
  label: string;
  isActive?: boolean;
  score?: number | null;
}
export interface FormItemNode {
  id: string;
  key: string;
  label: string;
  fieldType: string;
  thresholdValue?: number | null;
  conditionItemId?: string | null;
  conditionValue?: string | null;
  width?: LebarIsian | null;
  /** Teks di kotak yang masih kosong, atau di bawah isian yang bukan kotak. */
  petunjuk?: string | null;
  isActive?: boolean;
  score?: number | null;
  required?: boolean;
  optionSource?: string | null;
  optionParentKey?: string | null;
  // Field RASIO: rumus pembilang:penyebut, simbol & satuan standar.
  rasio?: { pembilang?: string; penyebut?: string; operator?: string; satuan?: string } | null;
  // Field INDIKATOR (tab Aset dan Kinerja), lihat lib/indikator.ts.
  indikator?: KonfigIndikator | null;
  // Centang ber-pilihan (lihat components/master/pilihan-centang.tsx).
  tambahSendiri?: boolean;
  lampiran?: boolean;
  subLabels?: Record<string, string> | null;
  options: FormItemOption[];
}
export interface FormTabNode {
  id: string;
  key: string;
  label: string;
  description: string | null;
  isActive?: boolean;
  bobot?: number | null;
  sections: {
    id: string;
    key: string;
    label: string;
    isActive?: boolean;
    // Syarat tampil bagian (KEY field pemicu + JSON array nilai).
    conditionItemId?: string | null;
    conditionValue?: string | null;
    // Tab Pemaketan: true = diisi per paket (kartu dialog paket).
    perPaket?: boolean;
    items: FormItemNode[];
  }[];
}
interface FormTemplateTree {
  tabs: FormTabNode[];
  tampilSkor?: boolean;
  gagal?: boolean;
}
/** Kunci dokumen per field, atau per pilihan centang di dalam field itu. */
const kunciDok = (itemId: string, pilihan?: string | null) =>
  pilihan ? `${itemId}|${pilihan}` : itemId;

interface SasaranProgramOpt {
  id: string;
  programId: string;
  name: string;
  indikator: { id: string; name: string; satuan?: string }[];
}
interface SasaranKegiatanOpt {
  id: string;
  kegiatanId: string;
  name: string;
  indikator: { id: string; name: string; satuan?: string }[];
}

const schema = z.object({
  // Tab 1: Identitas Proyek
  balaiId: z.number(),
  projectName: z.string().min(1),
  wilayahSungaiId: z.string().optional(),

  // Tab Visual dan Pelaporan: lokasi — format sama dgn lokasi alokasi
  tipeKoordinat: z.enum(["TITIK", "GARIS", "POLIGON"]),
  coordinates: z.array(z.array(z.number())),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  provinceId: z.string().optional(),
  provinceName: z.string().optional(),
  cityId: z.string().optional(),
  cityName: z.string().optional(),
  districtId: z.string().optional(),
  districtName: z.string().optional(),
  villageId: z.string().optional(),
  villageName: z.string().optional(),

  // Tab 2: Dasar Pelaksanaan — nilai dari master data SumberUsulanProyek
  sumberUsulanProyek: z.string().optional(),
  sumberUsulanLainnya: z.string().optional(),
  justifikasiProyek: z.string().optional(),

  // Tab Riwayat Pekerjaan dan Kesiapan Pekerjaan
  tahunStudiLayak: z.number().optional(),
  statusStudiLayak: z.enum(["RENCANA", "SUDAH_ADA", "TIDAK_PERLU"]),
  tahunDed: z.number().optional(),
  statusDed: z.enum(["RENCANA", "SUDAH_ADA", "TIDAK_PERLU"]),
  tahunLarap: z.number().optional(),
  statusLarap: z.enum(["RENCANA", "SUDAH_ADA", "TIDAK_PERLU"]),
  tahunDokumenLingkungan: z.number().optional(),
  statusDokumenLingkungan: z.enum(["RENCANA", "SUDAH_ADA", "TIDAK_PERLU"]),
  kebutuhanTanah: z.boolean(),
  kewenangan: z.enum(["PUSAT", "DAERAH"]),

  // Tab 4: Pemaketan — saldo & izin satker milik proyek. Daftar paket
  // (PaketIsian) cuma dipakai saat buat proyek baru; proyek yang sudah ada
  // menyimpan paket langsung lewat /paket.
  saldoVolumeRo: z.number().nullable().optional(),
  saldoVolumeIro: z.number().nullable().optional(),
  satkerBolehUbahPaket: z.boolean(),
  paket: z.array(z.custom<PaketIsian>()),

  // Tab 5: Tagging
  kegiatanPrioritasId: z.string().optional(),
  pkpnId: z.string().optional(),
  indikatorSasaranProgramId: z.string().optional(),
  indikatorSasaranKegiatanId: z.string().optional(),
  tematikRenjaId: z.string().optional(),
  // Penanda per tahun: daftar tahun yang dicentang.
  fkb: z.array(z.number()),
  fkw: z.array(z.number()),
  mpa: z.array(z.number()),
  taggingDinamis: z.array(z.string()),

  // Tab Evaluasi Proyek: catatan
  catatanPembina: z.string().optional(),
  catatanSspsda: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

// Kontrak kanvas Master Data (form-proyek-tab.tsx): dialog ini menampilkan
// tiap isian persis seperti di form pengisi, kanvas yang menata kartunya dan
// memegang semua perubahan.
export interface ProyekFormAdminHandlers {
  tabHeader: (tab: FormTabNode) => React.ReactNode;
  sectionsBody: (
    tab: FormTabNode,
    renderItem: (item: FormItemNode) => React.ReactNode,
  ) => React.ReactNode;
  /** Di ujung kanan deretan tab. */
  ujungTab: React.ReactNode;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editData?: Proyek | null;
  // Dipakai kanvas Master Data untuk menampilkan UI form user asli sebagai
  // pratinjau — kegiatan dikunci ke `initialKegiatanId`, tidak ada submit.
  previewMode?: boolean;
  // Dipakai kanvas Master Data buat MENGELOLA struktur template (bukan
  // sekadar pratinjau) — field baku (balaiId dst) tetap tampil PERSIS sama
  // dengan form asli, tapi section/item generik dirender lewat
  // `adminHandlers` supaya admin bisa toggle/drag/edit/hapus/tambah.
  adminMode?: boolean;
  adminHandlers?: ProyekFormAdminHandlers;
  // Tanam langsung di halaman (tanpa Sheet/modal/backdrop) — dipakai kanvas
  // Master Data supaya kelola form tampil begitu kegiatan dipilih, tidak
  // perlu buka dialog lagi.
  embedded?: boolean;
  // Naikkan angka ini (mis. counter) tiap kali form-proyek-tab.tsx berhasil
  // ubah struktur template (toggle/tambah/hapus/dst) — dipakai trigger
  // refetch `formTemplate` di sini, karena mode admin TIDAK simpan salinan
  // template terpisah (dialog ini satu-satunya sumber datanya).
  adminRefreshToken?: number;
  // Naik tiap isi tabel master diubah dari kanvas ("Kelola data …") —
  // daftar Balai/PKPN/dst di form ikut di-fetch ulang.
  masterRefreshToken?: number;
  // Kanvas admin memegang sendiri tab yang dibuka (panel kanannya ikut tab itu).
  tabKey?: string;
  onActiveTabChange?: (tabKey: string) => void;
  initialKegiatanId?: string;
}

// Isian bawaan aplikasi (kolom proyek & paket): tipe dan sumber pilihannya
// tetap. Nama, petunjuk, lebar, urutan, dan tempatnya ikut Form Proyek.
export const BAKU_ITEM_KEYS = new Set<string>([
  ...Object.keys(schema.shape),
  "kegiatanId",
  "skorEvaluasi",
  "dokumenPendukung",
  ...PEMAKETAN_INTI_KEYS,
]);

// Bagian BAKU_ITEM_KEYS yang bentuknya sama dengan isian umum (FieldControl);
// bedanya cuma nilainya disimpan di kolom proyek, bukan di formValues.
const KOLOM_BIASA = new Set([
  "projectName",
  "wilayahSungaiId",
  "sumberUsulanProyek",
  "sumberUsulanLainnya",
  "justifikasiProyek",
  "pkpnId",
  "tematikRenjaId",
  "taggingDinamis",
  "catatanPembina",
  "catatanSspsda",
]);

// Bagian BAKU_ITEM_KEYS yang NOT NULL di database: selalu wajib, tidak bisa
// dibuat opsional atau disembunyikan dari kanvas.
export const ALWAYS_REQUIRED_BAKU_KEYS = new Set<string>([
  "kegiatanId",
  "balaiId",
  "projectName",
  ...PAKET_ALWAYS_REQUIRED_KEYS,
]);

/** Isian yang cuma menampilkan hasil hitung: tidak ada yang diisi. */
export const hanyaTampil = (item: { key: string; fieldType: string }) =>
  item.key === "skorEvaluasi" || item.fieldType === "RASIO";

function SectionHeader({
  icon: Icon,
  title,
  description,
  aside,
}: {
  icon: any;
  title: string;
  description?: string | null;
  // Isi di kanan, sebaris dengan judul (mis. "Total skor").
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 pb-1">
      <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
        <Icon size={16} className="text-primary" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold">{title}</p>
        {description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {aside}
    </div>
  );
}

/** Baris "Penanda per tahun" (hi-fi HfForm06): centang FKB/FKW/MPA per tahun periode. */
function PenandaTahun({
  label,
  tahun,
  nilai,
  onChange,
  disabled,
}: {
  label: string;
  tahun: number[];
  nilai: number[];
  onChange: (v: number[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset
      disabled={disabled}
      className="col-span-full flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border px-4 py-3"
    >
      <legend className="sr-only">{label} per tahun</legend>
      <span className="min-w-[8rem] flex-1 text-sm font-medium">{label}</span>
      {tahun.map((t) => (
        <label key={t} className="flex cursor-pointer items-center gap-1.5 text-[13px]">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-input accent-[var(--primary)]"
            checked={nilai.includes(t)}
            onChange={(e) =>
              onChange(e.target.checked ? [...nilai, t].sort() : nilai.filter((x) => x !== t))
            }
          />
          {t}
        </label>
      ))}
    </fieldset>
  );
}

function CincinSkor({ nilai, memuat }: { nilai: number; memuat?: boolean }) {
  const r = 62;
  const keliling = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, nilai));
  return (
    <div className="relative grid h-[140px] w-[140px] shrink-0 place-items-center">
      <svg width="140" height="140" viewBox="0 0 140 140" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="70" cy="70" r={r} fill="none" strokeWidth="13" className="stroke-border" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          strokeWidth="13"
          strokeLinecap="round"
          className="grafik-cincin stroke-sd-rm"
          strokeDasharray={`${(keliling * pct) / 100} ${keliling}`}
        />
      </svg>
      <div className="text-center" role="img" aria-label={`Skor evaluasi ${fmtSkor(nilai)} dari 100`}>
        <p className="flex items-center justify-center gap-1.5 text-[30px] font-bold leading-none tabular-nums">
          {memuat && <Loader2 size={16} className="animate-spin text-muted-foreground" />}
          {Math.round(pct)}%
        </p>
        <p className="mt-1 text-xs text-muted-foreground">skor {fmtSkor(nilai)} / 100</p>
      </div>
    </div>
  );
}

export function ProyekFormDialog({
  open,
  onClose,
  onSuccess,
  editData,
  previewMode = false,
  adminMode = false,
  adminHandlers,
  adminRefreshToken,
  masterRefreshToken,
  tabKey,
  onActiveTabChange,
  embedded = false,
  initialKegiatanId,
}: Props) {
  const [tabDipilih, setTabDipilih] = useState("");
  // Kolom wajib kosong yang sedang disorot (berkedip) setelah user menekan
  // "Selanjutnya"/"Buat Proyek" — key FormItem.
  const [sorot, setSorot] = useState<string | null>(null);
  const tunjukKolom = (key: string) => {
    setSorot(key);
    // Tunggu tab/elemen ter-render dulu sebelum digulir ke tengah layar.
    setTimeout(
      () =>
        document
          .querySelector(`[data-item-key="${key}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      80,
    );
  };
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set());
  const [loadingMaster, setLoadingMaster] = useState(true);
  const isEdit = !!editData;
  // Tingkat akun (lihat types User): Balai/Satker -> balai & kegiatan
  // otomatis terkunci; Satker -> satker paket terkunci.
  const user = useAuthStore((st) => st.user);
  const akunBalaiId = user?.balaiId ?? null;
  const akunSatkerId = akunBalaiId ? (user?.satkerId ?? null) : null;
  const akunKegiatanId = akunBalaiId ? (user?.balaiKegiatanId ?? null) : null;

  const [balaiList, setBalaiList] = useState<Balai[]>([]);
  const [periodeList, setPeriodeList] = useState<Periode[]>([]);
  const [roList, setROList] = useState<RO[]>([]);
  const [komponenList, setKomponenList] = useState<Komponen[]>([]);
  const [kegiatanList, setKegiatanList] = useState<KegiatanOpt[]>([]);
  const [selectedKegiatanId, setSelectedKegiatanId] = useState("");
  // Buat proyek: kegiatan dipilih dulu, baru "Selanjutnya" ke tab form.
  const [kegiatanSiap, setKegiatanSiap] = useState(false);

  const [formTemplate, setFormTemplate] = useState<FormTemplateTree | null>(
    null,
  );
  const [formValuesMap, setFormValuesMap] = useState<
    Record<string, FieldControlValue>
  >({});

  const [pnList, setPnList] = useState<PrioritasNasional[]>([]);
  const [selectedPnId, setSelectedPnId] = useState("");
  const [selectedPpId, setSelectedPpId] = useState("");
  const [sasaranProgramList, setSasaranProgramList] = useState<
    SasaranProgramOpt[]
  >([]);
  const [sasaranKegiatanList, setSasaranKegiatanList] = useState<
    SasaranKegiatanOpt[]
  >([]);
  const [selectedSpId, setSelectedSpId] = useState("");
  const [selectedSkId, setSelectedSkId] = useState("");

  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadingDokumen, setUploadingDokumen] = useState(false);
  const [dokumenList, setDokumenList] = useState<
    { id: string; fileName: string; filePath: string }[]
  >([]);

  // Dokumen field form dinamis — pola sama seperti pendingFiles/dokumenList
  // di atas, tapi per field UPLOAD atau per pilihan centang (key = kunciDok):
  // belum ada proyekId (create) -> ditahan di pendingItemFiles, diupload
  // setelah proyek dibuat; sudah ada proyekId (edit) -> upload langsung.
  const [pendingItemFiles, setPendingItemFiles] = useState<
    Record<string, File>
  >({});
  const [uploadingItemKeys, setUploadingItemKeys] = useState<Set<string>>(
    new Set(),
  );
  const [itemDokumen, setItemDokumen] = useState<
    Record<string, { id: string; fileName: string; filePath: string }>
  >({});

  const [preview, setPreview] = useState<{
    skorEvaluasi: number | null;
    // Nilai per tab ber-bobot (bobot % didapat / bobot tab).
    rincian?: { key?: string; label?: string; dapat: number; bobot: number }[];
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      kewenangan: "PUSAT",
      kebutuhanTanah: false,
      tipeKoordinat: "TITIK",
      coordinates: [],
      statusStudiLayak: "RENCANA",
      statusDed: "RENCANA",
      statusLarap: "RENCANA",
      statusDokumenLingkungan: "RENCANA",
      fkb: [],
      fkw: [],
      mpa: [],
      taggingDinamis: [],
      paket: [],
      satkerBolehUbahPaket: true,
    },
  });
  // Paket proyek yang sudah ada (edit) — disimpan langsung ke /paket.
  const [paketServer, setPaketServer] = useState<PaketIsian[]>([]);

  useEffect(() => {
    if (!open) return;
    setLoadingMaster(true);
    Promise.all([
      api.get("/master/balai"),
      api.get("/master/periodes"),
      api.get("/master/ro"),
      api.get("/master/komponen"),
      api.get("/master/kegiatan"),
      api.get("/master/prioritas-nasional"),
      api.get("/master/sasaran-program"),
      api.get("/master/sasaran-kegiatan"),
    ])
      .then(
        ([b, p, r, k, keg, pn, sp, sk]) => {
          setBalaiList(b.data);
          setPeriodeList(p.data);
          setROList(r.data);
          setKomponenList(k.data);
          setKegiatanList(keg.data);
          setPnList(pn.data);
          setSasaranProgramList(sp.data);
          setSasaranKegiatanList(sk.data);
        },
      )
      .finally(() => setLoadingMaster(false));
  }, [open, masterRefreshToken]);

  useEffect(() => {
    if (!open) return;
    setTabDipilih("");
    setVisitedTabs(new Set());
    setPendingFiles([]);
    if (editData) {
      reset({
        balaiId: editData.balai.id,
        projectName: editData.projectName,
        wilayahSungaiId: editData.wilayahSungaiId || "",
        tipeKoordinat: editData.tipeKoordinat ?? "TITIK",
        coordinates: editData.coordinates ?? [],
        latitude: editData.latitude ?? undefined,
        longitude: editData.longitude ?? undefined,
        provinceId: editData.provinceId ?? undefined,
        provinceName: editData.provinceName ?? undefined,
        cityId: editData.cityId ?? undefined,
        cityName: editData.cityName ?? undefined,
        districtId: editData.districtId ?? undefined,
        districtName: editData.districtName ?? undefined,
        villageId: editData.villageId ?? undefined,
        villageName: editData.villageName ?? undefined,
        sumberUsulanProyek: editData.sumberUsulanProyek ?? undefined,
        sumberUsulanLainnya: editData.sumberUsulanLainnya || "",
        justifikasiProyek: editData.justifikasiProyek || "",
        tahunStudiLayak: editData.tahunStudiLayak ?? undefined,
        statusStudiLayak: editData.statusStudiLayak || "RENCANA",
        tahunDed: editData.tahunDed ?? undefined,
        statusDed: editData.statusDed || "RENCANA",
        tahunLarap: editData.tahunLarap ?? undefined,
        statusLarap: editData.statusLarap || "RENCANA",
        tahunDokumenLingkungan: editData.tahunDokumenLingkungan ?? undefined,
        statusDokumenLingkungan:
          editData.statusDokumenLingkungan || "RENCANA",
        kebutuhanTanah: editData.kebutuhanTanah,
        kewenangan: editData.kewenangan,
        paket: [],
        saldoVolumeRo: angkaAtauNull(editData.saldoVolumeRo),
        saldoVolumeIro: angkaAtauNull(editData.saldoVolumeIro),
        satkerBolehUbahPaket: editData.satkerBolehUbahPaket ?? true,
        kegiatanPrioritasId: editData.kegiatanPrioritasId || "",
        pkpnId: editData.pkpnId || "",
        indikatorSasaranProgramId: editData.indikatorSasaranProgramId || "",
        indikatorSasaranKegiatanId: editData.indikatorSasaranKegiatanId || "",
        tematikRenjaId: editData.tematikRenjaId || "",
        fkb: editData.fkb ?? [],
        fkw: editData.fkw ?? [],
        mpa: editData.mpa ?? [],
        taggingDinamis: editData.taggingDinamis || [],
        catatanPembina: editData.catatanPembina || "",
        catatanSspsda: editData.catatanSspsda || "",
      });
      setSelectedPnId(
        editData.kegiatanPrioritas?.programPrioritas.prioritasNasional.id ?? "",
      );
      setSelectedPpId(editData.kegiatanPrioritas?.programPrioritas.id ?? "");
      setPaketServer((editData.paket ?? []).map(paketDariServer));
      setSelectedKegiatanId(
        editData.kegiatanId ??
          editData.paket?.[0]?.ro?.kro?.kegiatan?.id ??
          editData.balai.kegiatanId ??
          "",
      );
      setSelectedSpId(
        editData.indikatorSasaranProgram?.sasaranProgram.id ?? "",
      );
      setSelectedSkId(
        editData.indikatorSasaranKegiatan?.sasaranKegiatan.id ?? "",
      );
      const semuaDokumen = editData.dokumenPendukung ?? [];
      setDokumenList(semuaDokumen.filter((d) => !d.formItemId));
      setItemDokumen(
        Object.fromEntries(
          semuaDokumen
            .filter((d) => d.formItemId)
            .map((d) => [kunciDok(d.formItemId!, d.barisId), d]),
        ),
      );
    } else {
      setSelectedPnId("");
      setSelectedPpId("");
      setSelectedKegiatanId(akunKegiatanId ?? "");
      setKegiatanSiap(false);
      setPaketServer([]);
      setSelectedSpId("");
      setSelectedSkId("");
      setDokumenList([]);
      setItemDokumen({});
      setPendingItemFiles({});
      reset({
        kewenangan: "PUSAT",
        kebutuhanTanah: false,
        tipeKoordinat: "TITIK",
        coordinates: [],
        statusStudiLayak: "RENCANA",
        statusDed: "RENCANA",
        statusLarap: "RENCANA",
        statusDokumenLingkungan: "RENCANA",
        fkb: [],
        fkw: [],
        mpa: [],
        taggingDinamis: [],
        paket: [],
        satkerBolehUbahPaket: true,
        ...(akunBalaiId ? { balaiId: akunBalaiId } : {}),
      });
    }
  }, [editData, open]);

  useEffect(() => {
    if ((previewMode || adminMode) && open) {
      setSelectedKegiatanId(initialKegiatanId ?? "");
    }
  }, [previewMode, adminMode, open, initialKegiatanId]);

  // Form kegiatan terpilih (Master Data › Form Proyek): semua tab, bagian, dan
  // isian digambar dari sini. Pengisi menerima yang aktif saja, kanvas admin
  // semuanya supaya yang tersembunyi bisa ditampilkan lagi.
  useEffect(() => {
    if (!open || !selectedKegiatanId) {
      setFormTemplate(null);
      return;
    }
    let batal = false;
    api
      .get(
        `/master/form-template/${selectedKegiatanId}${adminMode ? "" : "?activeOnly=true"}`,
      )
      .then((res) => !batal && setFormTemplate(res.data))
      .catch(() => !batal && setFormTemplate({ tabs: [], gagal: true }));
    return () => {
      batal = true;
    };
  }, [open, selectedKegiatanId, adminMode, adminRefreshToken]);

  // Isi ulang formValuesMap dari data proyek yang diedit (ProyekFormValue).
  useEffect(() => {
    if (!open) return;
    if (!editData?.formValues?.length) {
      setFormValuesMap({});
      return;
    }
    const map: typeof formValuesMap = fromFormValueRows(editData.formValues);
    setFormValuesMap(map);
  }, [editData, open]);

  const setFormValue = (
    key: string,
    patch: FieldControlValue,
  ) =>
    setFormValuesMap((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));

  // Baris master isian yang pilihannya dari tabel master (isian bawaan
  // berbentuk khusus punya daftar sendiri di renderer-nya).
  const sourceData = useSourceData(
    (formTemplate?.tabs ?? []).flatMap((t) =>
      t.sections.flatMap((s) =>
        s.items
          .filter(
            (i) =>
              i.key === "paketKategori" || KOLOM_BIASA.has(i.key) || !BAKU_ITEM_KEYS.has(i.key),
          )
          .map((i) => i.optionSource),
      ),
    ),
    (adminRefreshToken ?? 0) + (masterRefreshToken ?? 0),
  );
  const kategoriList = ((sourceData.kategoriProyek ?? []) as KategoriPaket[]).filter(
    (k) => k.kegiatanId === selectedKegiatanId,
  );

  // Buat proyek: paket di form (`paket`); edit: langsung /paket.
  const daftarPaket: PaketIsian[] = isEdit ? paketServer : (watch("paket") ?? []);
  const periodeForm = pilihPeriode(periodeList, daftarPaket.map((pk) => pk.tahunMulai));

  // Nilai isian 1 field (bawaan dari react-hook-form, custom dari
  // formValuesMap) — dipakai cek "Tampil jika".
  const itemValue = (key: string): unknown =>
    key === "kegiatanId"
      ? selectedKegiatanId
      : // Syarat "Berlaku untuk kategori paket": kode semua kategori yang dipakai.
        key === "paketKategori"
        ? daftarPaket.map(
            (pk) => kategoriList.find((k) => k.id === pk.kategoriId)?.kode,
          )
        : BAKU_ITEM_KEYS.has(key)
          ? watch(key as keyof FormData)
          : formValuesMap[key]?.value;
  // Kanvas admin selalu menampilkan semua field (supaya bisa diatur).
  // Bagian bersyarat (panel "Atur bagian" → Tampil kalau): field di
  // dalamnya ikut tersembunyi & tidak dinilai/dikirim.
  const bagianDariField = new Map(
    (formTemplate?.tabs ?? []).flatMap((t) =>
      t.sections.flatMap((s) => s.items.map((i) => [i.id, s] as const)),
    ),
  );
  const isSectionVisible = (s?: {
    conditionItemId?: string | null;
    conditionValue?: string | null;
  }) =>
    adminMode ||
    !s?.conditionItemId ||
    kondisiTerpenuhi(s.conditionValue, itemValue(s.conditionItemId));
  const isItemVisible = (item: FormItemNode) =>
    adminMode ||
    ((!item.conditionItemId ||
      kondisiTerpenuhi(item.conditionValue, itemValue(item.conditionItemId))) &&
      isSectionVisible(bagianDariField.get(item.id)) &&
      (item.fieldType !== "INDIKATOR" ||
        indikatorTampil(
          item,
          formValuesMap[item.key]?.value,
          itemValue("paketKategori") as (string | undefined)[],
        )));

  // Deretan tab = tab di Form Proyek. Pengisi tidak melihat tab yang belum
  // punya isian.
  const visibleTabs = (formTemplate?.tabs ?? []).filter(
    (t) => adminMode || t.sections.some((s) => s.items.length > 0),
  );
  const diminta = tabKey ?? tabDipilih;
  const tabAktif = visibleTabs.some((t) => t.key === diminta)
    ? diminta
    : (visibleTabs[0]?.key ?? "");
  const bukaTab = (key: string) => {
    setVisitedTabs((prev) => new Set(prev).add(tabAktif).add(key));
    setTabDipilih(key);
    onActiveTabChange?.(key);
  };
  const tabPaket = visibleTabs.find((t) => t.key === "pemaketan")?.label ?? "Pemaketan";
  const templateItemByKey = new Map(
    visibleTabs
      .flatMap((t) => t.sections.flatMap((s) => s.items))
      .map((i) => [i.key, i] as const),
  );

  // Nilai isian termasuk dokumen: benar-benar tersimpan/tertahan.
  const nilaiIsian = (key: string): unknown => {
    const it = templateItemByKey.get(key);
    if (key === "dokumenPendukung") return (isEdit ? dokumenList : pendingFiles).length > 0;
    if (it?.fieldType === "UPLOAD") return !!(pendingItemFiles[it.id] || itemDokumen[it.id]);
    return itemValue(key);
  };
  const kolomTambahanDari = (
    section: FormTabNode["sections"][number],
    item: FormItemNode,
  ) => section.items.filter((c) => c.conditionItemId === item.key);

  // ===== Skor di layar (total tab & badge "Coba isi form") — aturan sama
  // dengan backend, lihat lib/form-score.ts. =====
  const tampilSkor = !!formTemplate?.tampilSkor;
  const skorItem = (section: FormTabNode["sections"][number], item: FormItemNode) =>
    skorField(item, nilaiIsian, kolomTambahanDari(section, item), (pilihan) => {
      if (!item.lampiran) return true;
      const kunci = kunciDok(item.id, pilihan);
      return !!(
        formValuesMap[item.key]?.rincian?.[pilihan]?.ket?.trim() ||
        pendingItemFiles[kunci] ||
        itemDokumen[kunci]
      );
    });
  // Total skor isian 1 tab (tab ber-bobot yang semua skornya bisa dihitung
  // di layar — bukan rasio Valuasi yang dihitung server). null = tanpa label.
  const totalSkorTab = (tab: FormTabNode) => {
    if (!tampilSkor || tab.bobot == null) return null;
    // Aset dan Kinerja dinilai per kelompok di server (porsiKelompok).
    if (tab.sections.some((s) => s.items.some((i) => i.fieldType === "INDIKATOR"))) {
      const r = preview?.rincian?.find((x) => x.key === tab.key);
      return r ? { dapat: r.dapat, maks: r.bobot } : null;
    }
    let dapat = 0;
    let maks = 0;
    for (const section of tab.sections)
      for (const item of section.items) {
        if (!isItemVisible(item)) continue;
        if (item.thresholdValue != null) return null;
        const sk = skorItem(section, item);
        dapat += sk.dapat;
        maks += sk.maks;
      }
    // Skor = bobot % langsung: batas tab = bobot tab (mis. 30).
    return maks > 0 ? { dapat: Math.min(dapat, tab.bobot * 100), maks: tab.bobot * 100 } : null;
  };

  const kepalaTab = (tab: FormTabNode) => {
    if (adminMode && adminHandlers) return adminHandlers.tabHeader(tab);
    const total = totalSkorTab(tab);
    return (
      <SectionHeader
        icon={ikonTab(tab.key)}
        title={tab.label}
        description={tab.description}
        aside={
          total && (
            <span
              title="Jumlah skor dari isian di tab ini"
              className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
            >
              Total skor: {fmtSkor(total.dapat)} / {fmtSkor(total.maks)}
            </span>
          )
        }
      />
    );
  };

  /** 1 isian: `renderers` untuk yang bentuknya khusus, selain itu FieldControl. */
  const renderItem = (asli: FormItemNode) => {
    const item = ALWAYS_REQUIRED_BAKU_KEYS.has(asli.key) ? { ...asli, required: true } : asli;
    const kolom = KOLOM_BIASA.has(item.key) ? (item.key as "projectName") : null;
    return (
      <div className="min-w-0 space-y-1.5">
        {adminMode && PEMAKETAN_INTI_KEYS.has(item.key) ? (
          <PemaketanBakuPreview item={item} />
        ) : (
          (renderers[item.key]?.(item) ?? (
            <FieldControl
              mode="fill"
              item={item}
              value={kolom ? { value: watch(kolom) } : formValuesMap[item.key]}
              onChange={(patch) =>
                kolom
                  ? setValue(kolom, (patch.value ?? "") as string, { shouldDirty: true })
                  : setFormValue(item.key, patch)
              }
              sourceRows={rowsForItem(item, sourceData, itemValue, selectedKegiatanId)}
              uploadedFileName={
                pendingItemFiles[item.id]?.name ?? itemDokumen[item.id]?.fileName
              }
              uploading={uploadingItemKeys.has(item.id)}
              onUpload={(files, pilihan) => uploadItemFile(kunciDok(item.id, pilihan), files)}
              onRemoveUpload={(pilihan) => hapusItemFile(kunciDok(item.id, pilihan))}
              dokumenBaris={(pilihan) => {
                const kunci = kunciDok(item.id, pilihan);
                if (uploadingItemKeys.has(kunci)) return { memuat: true };
                const ditahan = pendingItemFiles[kunci];
                return ditahan ? { fileName: ditahan.name } : itemDokumen[kunci];
              }}
            />
          ))
        )}
        <PetunjukBawah item={item} />
      </div>
    );
  };

  // Isian + kolom tambahannya (menjorok di bawah induk, bagian yang sama).
  const renderPohon = (
    section: FormTabNode["sections"][number],
    item: FormItemNode,
    depth: number,
  ): React.ReactNode[] => {
    // Rasio sudah tampil di tabel ringkasan tabnya (ValuasiPerKategori).
    if (item.fieldType === "RASIO" || !isItemVisible(item)) return [];
    // Indikator 1 bagian = satu tabel, dirender di posisi indikator pertamanya.
    if (item.fieldType === "INDIKATOR") {
      const semua = section.items.filter((i) => i.fieldType === "INDIKATOR" && isItemVisible(i));
      return semua[0]?.id !== item.id
        ? []
        : [
            <div
              key={item.id}
              className="col-span-full"
              onFocusCapture={sorot ? () => setSorot(null) : undefined}
            >
              <TabelIndikator
                items={semua}
                nilai={formValuesMap}
                onChange={(key, v) => setFormValue(key, { value: v })}
                sorot={sorot}
                paket={daftarPaket.map((pk) => ({
                  name: pk.name,
                  kode: kategoriList.find((k) => k.id === pk.kategoriId)?.kode,
                  formValues: pk.formValues,
                }))}
              />
            </div>,
          ];
    }
    // Badge skor per isian cuma utk admin ("Coba isi form"); pengisi hanya
    // melihat total skor tab.
    const sk =
      tampilSkor && previewMode && item.thresholdValue == null ? skorItem(section, item) : null;
    return [
      <div
        key={item.id}
        data-item-key={item.key}
        className={cn(
          // min-w-0: isian panjang (mis. Sasaran Kegiatan) dipotong, tidak menimpa kolom sebelah.
          "relative min-w-0",
          depth > 0 ? "col-span-full border-l-2 border-primary/30 pl-4" : kelasLebar(item),
          sorot === item.key && "sorot-kolom",
        )}
        style={depth > 0 ? { marginLeft: (depth - 1) * 16 } : undefined}
        // Sorotan kolom wajib hilang begitu kolomnya disentuh.
        onPointerDownCapture={sorot === item.key ? () => setSorot(null) : undefined}
        onFocusCapture={sorot === item.key ? () => setSorot(null) : undefined}
      >
        {sk && sk.maks > 0 && (
          <span
            className={cn(
              "absolute right-0 top-0 z-10 rounded-full px-2 py-0.5 text-[10px] font-semibold",
              sk.dapat > 0
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground",
            )}
          >
            {sk.dapat > 0 ? `+${fmtSkor(sk.dapat)}` : `0 / ${fmtSkor(sk.maks)}`} skor
          </span>
        )}
        {renderItem(item)}
      </div>,
      ...kolomTambahanDari(section, item).flatMap((c) => renderPohon(section, c, depth + 1)),
    ];
  };

  /** Isian 1 tab, urut & berkelompok persis seperti diatur di Form Proyek. */
  const isianTab = (tab: FormTabNode) => {
    if (adminMode && adminHandlers) return adminHandlers.sectionsBody(tab, renderItem);
    const isi = tab.sections
      // Bagian per paket jadi kartu di dialog paket.
      .filter((s) => !s.perPaket)
      .map((section) => {
        const keys = new Set(section.items.map((i) => i.key));
        return {
          section,
          nodes: section.items
            .filter((i) => !i.conditionItemId || !keys.has(i.conditionItemId))
            .flatMap((i) => renderPohon(section, i, 0)),
        };
      })
      .filter((x) => x.nodes.length > 0);
    return isi.map(({ section, nodes }) => (
      <div key={section.id} className="space-y-3">
        {/* Judul bagian cuma perlu kalau tab punya >1 bagian: kalau 1, sering
            kembar nama tabnya. */}
        {isi.length > 1 && <p className="pl-12 text-sm font-semibold">{section.label}</p>}
        <div className={cn(GRID_FORM, "pl-12")}>{nodes}</div>
      </div>
    ));
  };

  // ===== Isian bawaan yang bentuknya khusus. Nama, petunjuk & teks kecilnya
  // dari template (item.label, item.petunjuk, subLabel). =====
  const barisKegiatan = kegiatanList.map((k) => ({ value: k.id, label: `${k.code} · ${k.name}` }));

  const identitasRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    kegiatanId: (item) => (
      <FieldControl
        mode="fill"
        item={item}
        // Kegiatan menentukan isi form, jadi tetap setelah proyek dibuat.
        disabled={isEdit || previewMode || adminMode || !!akunKegiatanId}
        value={{ value: selectedKegiatanId }}
        onChange={(patch) => setSelectedKegiatanId(patch.value as string)}
        sourceRows={barisKegiatan}
      />
    ),
    balaiId: (item) => (
      <FieldControl
        mode="fill"
        item={item}
        disabled={!!akunBalaiId && !adminMode}
        value={{ value: watch("balaiId")?.toString() }}
        onChange={(patch) => setValue("balaiId", Number(patch.value), { shouldDirty: true })}
        sourceRows={balaiList.map((b) => ({
          value: b.id.toString(),
          label: `${b.shortName ? `${b.shortName} — ` : ""}${b.name}${b.isActive ? "" : " (nonaktif)"}`,
        }))}
      />
    ),
    skorEvaluasi: (item) =>
      !tampilSkor || adminMode ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
          <p className="text-sm font-medium">{item.label}</p>
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {tampilSkor ? "Dihitung otomatis" : (item.petunjuk ?? "Menyusul")}
          </span>
        </div>
      ) : (
        // Hi-fi HfForm10: cincin skor besar + bar per tab dinilai (bobot 0 tidak ditampilkan).
        <div className="space-y-3">
          <Label>{item.label}</Label>
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <CincinSkor nilai={(preview?.skorEvaluasi ?? 0) * 100} memuat={previewLoading} />
            <div className="w-full min-w-0 flex-1 overflow-hidden rounded-xl border bg-card">
              <div className="grid grid-cols-[minmax(0,1.6fr)_4.5rem_3rem_minmax(0,1.4fr)] gap-3 border-b px-4 py-2.5 text-xs font-semibold text-muted-foreground">
                <span>Tab dinilai</span>
                <span className="text-right">Didapat</span>
                <span className="text-right">Bobot</span>
                <span />
              </div>
              {(preview?.rincian ?? [])
                .filter((r) => r.bobot > 0)
                .map((r) => (
                  <div
                    key={r.key ?? r.label}
                    className="grid grid-cols-[minmax(0,1.6fr)_4.5rem_3rem_minmax(0,1.4fr)] items-center gap-3 border-b px-4 py-2.5 text-sm last:border-b-0"
                  >
                    <span className="truncate">{r.label}</span>
                    <span className="text-right tabular-nums">{fmtSkor(r.dapat)}</span>
                    <span className="text-right tabular-nums text-muted-foreground">{fmtSkor(r.bobot)}</span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-border">
                      <span
                        className="grafik-lebar block h-full rounded-full bg-sd-rm"
                        style={{ width: `${Math.min(100, (r.dapat / r.bobot) * 100)}%` }}
                      />
                    </span>
                  </div>
                ))}
              {!(preview?.rincian ?? []).some((r) => r.bobot > 0) && (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  Belum ada tab berbobot di form kegiatan ini (atur bobot di Master Data › Form Proyek).
                </p>
              )}
            </div>
          </div>
        </div>
      ),
  };

  // Wilayah administratif (provinsi s/d desa) & peta (titik/garis/poligon)
  // — komponen yang SAMA dengan dialog lokasi alokasi.
  const WILAYAH_KEYS = [
    "provinceId",
    "provinceName",
    "cityId",
    "cityName",
    "districtId",
    "districtName",
    "villageId",
    "villageName",
  ] as const;
  const setWilayah = (w: Partial<Record<(typeof WILAYAH_KEYS)[number], string>>) => {
    for (const k of WILAYAH_KEYS) setValue(k, w[k], { shouldDirty: true });
  };

  const lokasiRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    provinceId: (item) => (
      <div className="space-y-2">
        <Label>
          {item.label}
          {item.required && <span className="text-destructive"> *</span>}
        </Label>
        <CascadingWilayah
          value={Object.fromEntries(WILAYAH_KEYS.map((k) => [k, watch(k)]))}
          onChange={setWilayah}
          labels={{
            province: subLabel(item, "province"),
            city: subLabel(item, "city"),
            district: subLabel(item, "district"),
            village: subLabel(item, "village"),
          }}
        />
      </div>
    ),
    latitude: (item) => (
      <div className="space-y-2">
        <Label>
          {item.label}
          {item.required && <span className="text-destructive"> *</span>}
        </Label>
        <LokasiPeta
          value={{
            tipeKoordinat: watch("tipeKoordinat"),
            latitude: watch("latitude"),
            longitude: watch("longitude"),
            coordinates: watch("coordinates") ?? [],
          }}
          onChange={(p) => {
            for (const [k, v] of Object.entries(p))
              setValue(k as "latitude", v as never, { shouldDirty: true });
          }}
          onWilayahDetected={setWilayah}
          readOnly={previewMode}
        />
      </div>
    ),
  };

  const kriteriaStatusMeta: Record<
    string,
    { tahunField: keyof FormData }
  > = {
    statusStudiLayak: { tahunField: "tahunStudiLayak" },
    statusDed: { tahunField: "tahunDed" },
    statusDokumenLingkungan: { tahunField: "tahunDokumenLingkungan" },
    statusLarap: { tahunField: "tahunLarap" },
  };
  // Pilihan field enum bawaan (status kriteria, kewenangan, kebutuhan tanah):
  // label ikut opsi template (bisa diedit admin), value tetap. Opsi yang
  // belum ada di template pakai label default.
  const enumOptions = (item: FormItemNode, defaults: [string, string][]) =>
    defaults.map(([value, label]) => (
      <SelectItem key={value} value={value}>
        {item.options.find((o) => o.value === value)?.label || label}
      </SelectItem>
    ));

  const renderKriteriaStatus = (item: FormItemNode) => {
    const statusField = item.key as
      | "statusStudiLayak"
      | "statusDed"
      | "statusDokumenLingkungan"
      | "statusLarap";
    const tahunField = kriteriaStatusMeta[statusField].tahunField;
    const status = watch(statusField);
    return (
      <div key={item.id} className="space-y-2">
        <Label className="text-xs">{item.label}</Label>
        <Select value={status} onValueChange={(v) => setValue(statusField, v as any)}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {enumOptions(item, [
              ["RENCANA", "Rencana"],
              ["SUDAH_ADA", "Sudah Ada"],
              ["TIDAK_PERLU", "Tidak Perlu"],
            ])}
          </SelectContent>
        </Select>
        <Input
          type="number"
          placeholder={subLabel(item, "tahun")}
          className="h-9 text-xs"
          disabled={status === "TIDAK_PERLU"}
          {...register(tahunField, { setValueAs: toOptionalNumber })}
        />
      </div>
    );
  };
  const kriteriaRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    statusStudiLayak: renderKriteriaStatus,
    statusDed: renderKriteriaStatus,
    statusDokumenLingkungan: renderKriteriaStatus,
    statusLarap: renderKriteriaStatus,
    kebutuhanTanah: (item) => (
      <div key={item.id} className="space-y-2">
        <Label className="text-xs">{item.label}</Label>
        <Select
          value={String(!!watch("kebutuhanTanah"))}
          onValueChange={(v) => setValue("kebutuhanTanah", v === "true")}
        >
          <SelectTrigger className="h-9 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {enumOptions(item, [
              ["false", "Tidak Ada"],
              ["true", "Ada"],
            ])}
          </SelectContent>
        </Select>
      </div>
    ),
    kewenangan: (item) => (
      <div key={item.id} className="space-y-2">
        <Label className="text-xs">{item.label}</Label>
        <Select value={watch("kewenangan")} onValueChange={(v) => setValue("kewenangan", v as any)}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {enumOptions(item, [
              ["PUSAT", "Pusat"],
              ["DAERAH", "Daerah"],
            ])}
          </SelectContent>
        </Select>
      </div>
    ),
  };

  // Tahun penanda = semua tahun periode proyek (keputusan 20 Okt).
  const tahunPenanda = periodeForm
    ? Array.from({ length: periodeForm.endYear - periodeForm.startYear + 1 }, (_, i) => periodeForm.startYear + i)
    : [];
  /** Teks kotak pilihan bertingkat: "Pilih …", atau "Pilih <induk> dulu". */
  const pilih = (label: string, indukKosong?: string) =>
    indukKosong ? `Pilih ${namaBiasa(indukKosong)} dulu` : `Pilih ${namaBiasa(label)}`;
  const taggingRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    kegiatanPrioritasId: (item) => (
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label>{subLabel(item, "pn")}</Label>
            <Select
              value={selectedPnId}
              onValueChange={(v) => {
                const id = v === NONE ? "" : v;
                setSelectedPnId(id);
                setSelectedPpId("");
                setValue("kegiatanPrioritasId", "");
              }}
            >
              <SelectTrigger className="h-10 w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1">
                <SelectValue placeholder={pilih(subLabel(item, "pn"))} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>— Tidak ada —</SelectItem>
                {pnList.map((pn) => (
                  <SelectItem key={pn.id} value={pn.id}>
                    <span className="font-mono text-[10px] mr-1 shrink-0">
                      {pn.code}
                    </span>
                    <span className="min-w-0 truncate">{pn.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{subLabel(item, "pp")}</Label>
            <Select
              value={selectedPpId}
              onValueChange={(v) => {
                const id = v === NONE ? "" : v;
                setSelectedPpId(id);
                setValue("kegiatanPrioritasId", "");
              }}
              disabled={!selectedPnId}
            >
              <SelectTrigger className="h-10 w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1">
                <SelectValue placeholder={pilih(subLabel(item, "pp"), selectedPnId ? "" : subLabel(item, "pn"))} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>— Tidak ada —</SelectItem>
                {(
                  pnList.find((pn) => pn.id === selectedPnId)
                    ?.programPrioritas ?? []
                ).map((pp) => (
                  <SelectItem key={pp.id} value={pp.id}>
                    <span className="font-mono text-[10px] mr-1 shrink-0">
                      {pp.code}
                    </span>
                    <span className="min-w-0 truncate">{pp.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{subLabel(item, "kp")}</Label>
            <Select
              value={watch("kegiatanPrioritasId") || ""}
              onValueChange={(v) =>
                setValue("kegiatanPrioritasId", v === NONE ? "" : v)
              }
              disabled={!selectedPpId}
            >
              <SelectTrigger className="h-10 w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1">
                <SelectValue placeholder={pilih(subLabel(item, "kp"), selectedPpId ? "" : subLabel(item, "pp"))} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>— Tidak ada —</SelectItem>
                {(
                  pnList
                    .find((pn) => pn.id === selectedPnId)
                    ?.programPrioritas.find((pp) => pp.id === selectedPpId)
                    ?.kegiatanPrioritas ?? []
                ).map((kp) => (
                  <SelectItem key={kp.id} value={kp.id}>
                    <span className="font-mono text-[10px] mr-1 shrink-0">
                      {kp.code}
                    </span>
                    <span className="min-w-0 truncate">{kp.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    ),
    indikatorSasaranProgramId: (item) => (
      <div className="space-y-3">
        <div className="space-y-2">
          <Label>{subLabel(item, "sp")}</Label>
          <Select
            value={selectedSpId}
            onValueChange={(v) => {
              const id = v === NONE ? "" : v;
              setSelectedSpId(id);
              setValue("indikatorSasaranProgramId", "");
            }}
          >
            <SelectTrigger className="w-full h-9 text-xs min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1">
              <SelectValue placeholder={pilih(subLabel(item, "sp"))} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>— Tidak ada —</SelectItem>
              {spOptionsFiltered.map((sp) => (
                <SelectItem key={sp.id} value={sp.id}>
                  <span className="min-w-0 truncate">{sp.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>
          {item.label}
          {item.required && <span className="text-destructive"> *</span>}
        </Label>
          <Select
            value={watch("indikatorSasaranProgramId") || ""}
            onValueChange={(v) =>
              setValue("indikatorSasaranProgramId", v === NONE ? "" : v)
            }
            disabled={!selectedSpId}
          >
            <SelectTrigger className="w-full h-9 text-xs">
              <SelectValue placeholder={pilih(item.label, selectedSpId ? "" : subLabel(item, "sp"))} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>— Tidak ada —</SelectItem>
              {ispOptions.map((i) => (
                <SelectItem key={i.id} value={i.id}>
                  {i.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    ),
    indikatorSasaranKegiatanId: (item) => (
      <div className="space-y-3">
        <div className="space-y-2">
          <Label>{subLabel(item, "sk")}</Label>
          <Select
            value={selectedSkId}
            onValueChange={(v) => {
              const id = v === NONE ? "" : v;
              setSelectedSkId(id);
              setValue("indikatorSasaranKegiatanId", "");
            }}
          >
            <SelectTrigger className="w-full h-9 text-xs min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1">
              <SelectValue placeholder={pilih(subLabel(item, "sk"))} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>— Tidak ada —</SelectItem>
              {skOptionsFiltered.map((sk) => (
                <SelectItem key={sk.id} value={sk.id}>
                  <span className="min-w-0 truncate">{sk.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>
          {item.label}
          {item.required && <span className="text-destructive"> *</span>}
        </Label>
          <Select
            value={watch("indikatorSasaranKegiatanId") || ""}
            onValueChange={(v) =>
              setValue("indikatorSasaranKegiatanId", v === NONE ? "" : v)
            }
            disabled={!selectedSkId}
          >
            <SelectTrigger className="w-full h-9 text-xs">
              <SelectValue placeholder={pilih(item.label, selectedSkId ? "" : subLabel(item, "sk"))} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>— Tidak ada —</SelectItem>
              {iskOptions.map((i) => (
                <SelectItem key={i.id} value={i.id}>
                  {i.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    ),
    fkb: (item) => (
      <PenandaTahun
        key={item.id}
        label={item.label}
        tahun={tahunPenanda}
        nilai={watch("fkb") ?? []}
        onChange={(v) => setValue("fkb", v, { shouldDirty: true })}
        disabled={previewMode}
      />
    ),
    fkw: (item) => (
      <PenandaTahun
        key={item.id}
        label={item.label}
        tahun={tahunPenanda}
        nilai={watch("fkw") ?? []}
        onChange={(v) => setValue("fkw", v, { shouldDirty: true })}
        disabled={previewMode}
      />
    ),
    mpa: (item) => (
      <PenandaTahun
        key={item.id}
        label={item.label}
        tahun={tahunPenanda}
        nilai={watch("mpa") ?? []}
        onChange={(v) => setValue("mpa", v, { shouldDirty: true })}
        disabled={previewMode}
      />
    ),
  };

  const dokumenRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    dokumenPendukung: (item) => (
      <div key={item.id} className="space-y-2">
        <Label>
          {item.label}
          {item.required && <span className="text-destructive"> *</span>}
        </Label>
        <input
          type="file"
          multiple
          className="block w-full text-xs text-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary-foreground hover:file:bg-primary/90"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (!files.length) return;
            if (isEdit) {
              uploadDokumen(editData!.id, files);
            } else {
              setPendingFiles((prev) => [...prev, ...files]);
            }
            e.target.value = "";
          }}
        />
        {uploadingDokumen && (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin" /> Mengunggah…
          </p>
        )}
        {!isEdit && pendingFiles.length > 0 && (
          <div className="space-y-1.5">
            {pendingFiles.map((f, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
              >
                <span className="truncate">{f.name}</span>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() =>
                    setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <X size={13} />
                </button>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Dokumen di atas diunggah setelah proyek disimpan.
            </p>
          </div>
        )}
        {isEdit && dokumenList.length > 0 && (
          <div className="space-y-1.5">
            {dokumenList.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
              >
                <a
                  href={`${api.defaults.baseURL}/uploads/${d.filePath}`}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate hover:underline"
                >
                  {d.fileName}
                </a>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => hapusDokumen(d.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
  };

  const dibuka = (key: string) => key === tabAktif || visitedTabs.has(key);
  const jumlahTabDibuka = visibleTabs.filter((t) => dibuka(t.key)).length;
  const allTabsVisited = jumlahTabDibuka === visibleTabs.length;
  // Buat proyek: selama belum di tab terakhir, tombol utama pindah ke tab
  // berikutnya; "Buat Proyek" baru muncul di tab terakhir.
  const idxTab = visibleTabs.findIndex((t) => t.key === tabAktif);
  const tabBerikut = isEdit ? undefined : visibleTabs[idxTab + 1];
  // Pasangan "Selanjutnya": selain di tab pertama, tombol kiri kembali ke tab
  // sebelumnya (bukan menutup form). Menutup tetap lewat tombol X.
  const tabSebelum = isEdit || idxTab <= 0 ? undefined : visibleTabs[idxTab - 1];
  // Buat proyek baru: kegiatan dulu, baru tab-tab form (isinya ikut kegiatan).
  // Kegiatan yang form-nya belum disusun admin tidak bisa dipakai membuat proyek.
  const kegiatanTerpilih = kegiatanList.find((k) => k.id === selectedKegiatanId);
  const formKosong = !!formTemplate && !templateItemByKey.has("projectName");
  const perluPilihKegiatan =
    !adminMode && !isEdit && !previewMode && (!selectedKegiatanId || formKosong || !kegiatanSiap);
  const pesanFormKosong = formTemplate?.gagal
    ? "Form kegiatan ini gagal dimuat. Tutup lalu buka lagi."
    : selectedKegiatanId
      ? "Form kegiatan ini belum disusun admin (Master Data › Form Proyek)."
      : "Proyek ini belum terhubung ke kegiatan, jadi formnya belum bisa ditampilkan.";

  // ===== Tab Pemaketan — bagian "per paket" jadi kartu di PaketDialog;
  // bagian sekali-per-proyek (saldo, kategori, izin, daftar paket) dirender
  // di tab ini.
  const paketTemplateSections = paketSections(formTemplate?.tabs);
  // Per paket (dipisah utk "paket lain" di dialog) & gabungan semua tahun.
  const ringkasPerPaket = daftarPaket.map((pk) => ringkasIsianPaket(pk, roList, komponenList, kategoriList));
  const ringkasDaftar = ringkasPerPaket.flat();
  const saldoForm = {
    volumeRo: watch("saldoVolumeRo"),
    volumeIro: watch("saldoVolumeIro"),
  };
  // Akun Satker cuma boleh ubah paket kalau diizinkan & paketnya sendiri.
  const bolehUbahPaket = !akunSatkerId || watch("satkerBolehUbahPaket") !== false;
  const bisaUbahPaketIni = (pk: PaketIsian) =>
    bolehUbahPaket && (!akunSatkerId || pk.satkerId === akunSatkerId);
  const [paketEdit, setPaketEdit] = useState<{ idx: number | null } | null>(null);
  const [satkerNama, setSatkerNama] = useState<Record<string, string>>({});
  const balaiForm = watch("balaiId");
  useEffect(() => {
    if (!open || !balaiForm) return;
    api
      .get(`/master/satker?balaiId=${balaiForm}`)
      .then((r) =>
        setSatkerNama(Object.fromEntries(r.data.map((x: { id: string; name: string }) => [x.id, x.name]))),
      )
      .catch(() => setSatkerNama({}));
  }, [open, balaiForm]);

  const simpanPaket = async (pk: PaketIsian) => {
    const idx = paketEdit?.idx ?? null;
    if (isEdit) {
      const body = paketKePayload(pk);
      const res = pk.id
        ? await api.patch(`/paket/${pk.id}`, body)
        : await api.post("/paket", { ...body, proyekId: editData!.id });
      const baru = paketDariServer(res.data);
      setPaketServer((cur) =>
        idx == null ? [...cur, baru] : cur.map((x, i) => (i === idx ? baru : x)),
      );
      toast.success(pk.id ? "Paket diperbarui" : "Paket ditambahkan");
    } else {
      const cur = watch("paket") ?? [];
      setValue(
        "paket",
        idx == null ? [...cur, pk] : cur.map((x, i) => (i === idx ? pk : x)),
        { shouldDirty: true },
      );
    }
    setPaketEdit(null);
  };
  const hapusPaket = async (idx: number) => {
    const pk = daftarPaket[idx];
    if (!window.confirm(`Hapus paket "${pk.name}"?`)) return;
    if (isEdit) {
      try {
        await api.delete(`/paket/${pk.id}`);
        setPaketServer((cur) => cur.filter((_, i) => i !== idx));
        toast.success("Paket dihapus");
      } catch (err: any) {
        toast.error(err.response?.data?.message || "Gagal menghapus paket");
      }
    } else {
      setValue(
        "paket",
        (watch("paket") ?? []).filter((_, i) => i !== idx),
        { shouldDirty: true },
      );
    }
  };

  // Saldo: input angka + "Dipakai … · sisa …" (anggaran semua paket, volume
  // paket berkomponen utama).
  const saldoRenderer =
    (field: "saldoVolumeRo" | "saldoVolumeIro", rp: boolean, huruf: "B" | "C") =>
    (item: FormItemNode) => {
      const dipakai = ringkasPaket(ringkasDaftar)[huruf];
      const batas = watch(field);
      const pct = batas ? Math.min(100, (dipakai / batas) * 100) : 0;
      const lebih = batas != null && dipakai > batas + 1e-9;
      return (
        <div key={item.id} className="space-y-1.5">
          <Label htmlFor={`saldo-${field}`}>
            {item.label}
            {item.required && <span className="text-destructive"> *</span>}
          </Label>
          <div className="relative">
            {rp && (
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                Rp
              </span>
            )}
            <AngkaInput
              id={`saldo-${field}`}
              desimal={!rp}
              className={cn("h-10", rp && "pl-9")}
              placeholder={item.petunjuk ?? "0"}
              disabled={previewMode}
              value={batas}
              onChange={(v) => setValue(field, v ?? null, { shouldDirty: true })}
            />
          </div>
          {batas != null && (
            <>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("grafik-lebar h-full rounded-full", lebih ? "bg-destructive" : "bg-primary")}
                  style={{ width: `${lebih ? 100 : pct}%` }}
                />
              </div>
              <p className={cn("text-[11px]", lebih ? "text-destructive" : "text-muted-foreground")}>
                Dipakai {teksAngka(dipakai, rp)} · {lebih ? "lebih" : "sisa"}{" "}
                {teksAngka(Math.abs(batas - dipakai), rp)}
              </p>
            </>
          )}
        </div>
      );
    };

  // Pilihan tagging paket: proyek baru = isian form; edit = yang tersimpan,
  // karena paket langsung disimpan ke server.
  const isianTersimpan = nilaiProyekTersimpan(editData);
  const taggingProyek = useTaggingProyek(
    adminMode ? undefined : formTemplate?.tabs,
    (key) => {
      if (isEdit) return isianTersimpan(key);
      const item = templateItemByKey.get(key);
      return item && !isItemVisible(item) ? undefined : itemValue(key);
    },
    selectedKegiatanId,
    isEdit ? fromFormValueRows(editData?.formValues) : formValuesMap,
  );

  const pemaketanRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    saldoVolumeRo: saldoRenderer("saldoVolumeRo", false, "B"),
    saldoVolumeIro: saldoRenderer("saldoVolumeIro", false, "C"),
    satkerBolehUbahPaket: (item) => (
      <label className="flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 accent-primary"
          checked={watch("satkerBolehUbahPaket") !== false}
          disabled={!!akunSatkerId || previewMode}
          onChange={(e) => setValue("satkerBolehUbahPaket", e.target.checked, { shouldDirty: true })}
        />
        <span className="flex-1">{item.label}</span>
      </label>
    ),
    daftarPaket: (item) => {
      const total = daftarPaket.reduce((sum, pk) => sum + totalPaket(pk), 0);
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">
                {item.label}
                {item.required && <span className="text-destructive"> *</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {daftarPaket.length} paket · total {formatRupiah(total)}
              </p>
            </div>
            {bolehUbahPaket && !previewMode && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!selectedKegiatanId}
                onClick={() => setPaketEdit({ idx: null })}
              >
                <Plus size={14} className="mr-1.5" /> Tambah paket
              </Button>
            )}
          </div>
          {daftarPaket.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed p-6 text-center text-sm text-muted-foreground">
              Belum ada paket.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-left text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Satker</th>
                    <th className="px-3 py-2 font-medium">Nama paket</th>
                    <th className="px-3 py-2 font-medium">Kategori</th>
                    <th className="px-3 py-2 font-medium">Tahun</th>
                    <th className="px-3 py-2 text-right font-medium">Alokasi</th>
                    <th className="w-20 px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {daftarPaket.map((pk, i) => (
                    <tr key={pk.id ?? i} className="border-t">
                      <td className="px-3 py-2">{(pk.satkerId && satkerNama[pk.satkerId]) || "—"}</td>
                      <td className="px-3 py-2 font-medium">{pk.name}</td>
                      <td className="px-3 py-2">
                        {kategoriList.find((k) => k.id === pk.kategoriId)?.name ?? (
                          <span className="text-warn-ink">Kategori belum diisi</span>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {pk.tahunMulai
                          ? pk.tahunMulai === pk.tahunSelesai
                            ? pk.tahunMulai
                            : `${pk.tahunMulai}–${pk.tahunSelesai}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatRupiah(totalPaket(pk))}</td>
                      <td className="px-2 py-1 text-right whitespace-nowrap">
                        {bisaUbahPaketIni(pk) && !previewMode && (
                          <>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label={`Edit paket ${pk.name}`}
                              onClick={() => setPaketEdit({ idx: i })}
                            >
                              <Pencil size={13} />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              aria-label={`Hapus paket ${pk.name}`}
                              onClick={() => hapusPaket(i)}
                            >
                              <Trash2 size={13} />
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      );
    },
  };

  const renderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    ...identitasRenderers,
    ...lokasiRenderers,
    ...kriteriaRenderers,
    ...taggingRenderers,
    ...dokumenRenderers,
    ...pemaketanRenderers,
  };

  const spOptionsFiltered = (() => {
    const kegiatan = kegiatanList.find((k) => k.id === selectedKegiatanId);
    if (!kegiatan) return sasaranProgramList;
    return sasaranProgramList.filter(
      (sp) => sp.programId === kegiatan.program.id,
    );
  })();
  const skOptionsFiltered = selectedKegiatanId
    ? sasaranKegiatanList.filter((sk) => sk.kegiatanId === selectedKegiatanId)
    : sasaranKegiatanList;

  const ispOptions =
    spOptionsFiltered.find((sp) => sp.id === selectedSpId)?.indikator ?? [];
  const iskOptions =
    skOptionsFiltered.find((sk) => sk.id === selectedSkId)?.indikator ?? [];

  const uploadDokumen = async (proyekId: string, files: File[]) => {
    if (!files.length) return;
    setUploadingDokumen(true);
    try {
      const formData = new FormData();
      files.forEach((f) => formData.append("files", f));
      const res = await api.post(`/proyek/${proyekId}/dokumen`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setDokumenList((prev) => [...prev, ...res.data]);
      setPendingFiles([]);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal upload dokumen");
    } finally {
      setUploadingDokumen(false);
    }
  };

  const hapusDokumen = async (docId: string) => {
    try {
      await api.delete(`/proyek/dokumen/${docId}`);
      setDokumenList((prev) => prev.filter((d) => d.id !== docId));
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal hapus dokumen");
    }
  };

  const postItemFile = async (proyekId: string, kunci: string, file: File) => {
    const [itemId, pilihan] = kunci.split("|");
    const formData = new FormData();
    formData.append("files", file);
    formData.append("formItemId", itemId);
    if (pilihan) formData.append("barisId", pilihan);
    const res = await api.post(`/proyek/${proyekId}/dokumen`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data[0] as { id: string; fileName: string; filePath: string };
  };

  // Upload file field form dinamis, per field / pilihan centang (kunciDok).
  // Proyek belum ada (create) -> file ditahan dulu (pendingItemFiles),
  // diupload sekaligus setelah "Buat Proyek" sukses (lihat onSubmit).
  // Proyek sudah ada (edit) -> upload langsung, ditag formItemId.
  const uploadItemFile = async (kunci: string, files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (!isEdit) {
      setPendingItemFiles((prev) => ({ ...prev, [kunci]: file }));
      return;
    }
    setUploadingItemKeys((prev) => new Set(prev).add(kunci));
    try {
      const doc = await postItemFile(editData!.id, kunci, file);
      setItemDokumen((prev) => ({ ...prev, [kunci]: doc }));
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal upload file");
    } finally {
      setUploadingItemKeys((prev) => {
        const next = new Set(prev);
        next.delete(kunci);
        return next;
      });
    }
  };

  const hapusItemFile = async (kunci: string) => {
    if (pendingItemFiles[kunci]) {
      setPendingItemFiles((prev) => {
        const next = { ...prev };
        delete next[kunci];
        return next;
      });
      return;
    }
    const doc = itemDokumen[kunci];
    if (!doc) return;
    try {
      await api.delete(`/proyek/dokumen/${doc.id}`);
      setItemDokumen((prev) => {
        const next = { ...prev };
        delete next[kunci];
        return next;
      });
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal hapus file");
    }
  };

  // Skor evaluasi live: dihitung ulang tiap field yang mempengaruhi deteksi
  // berubah (lihat form-skor.ts di backend), bukan menunggu submit.
  // Debounce 500ms — cukup lama untuk tidak spam API tiap ketikan, cukup
  // pendek supaya tetap terasa "langsung".
  // formValuesMap -> payload backend (FormValueDto[]) — cuma kirim yang
  // benar-benar terisi (dropdown kepilih atau checkbox tercentang).
  // Field custom yang sedang tersembunyi ("Tampil jika" tidak terpenuhi)
  // tidak ikut dikirim — isian lamanya tidak tersimpan/dinilai.
  const buildFormValues = () => {
    const hidden = new Set(
      (formTemplate?.tabs ?? [])
        .flatMap((t) => t.sections.flatMap((s) => s.items))
        .filter((i) => !isItemVisible(i))
        .map((i) => i.key),
    );
    return toFormValueList(
      Object.fromEntries(
        Object.entries(formValuesMap).filter(([k]) => !hidden.has(k)),
      ),
    );
  };

  const watchedForPreview = watch();
  // Rasio Valuasi per Kategori Paket — sama dgn backend ringkasPerKategori().
  const perKategori = ringkasPerKategori(ringkasDaftar);
  // Volume indikator tiap paket — skor Aset dan Kinerja (backend porsiKelompok()).
  const paketIndikator = daftarPaket.flatMap((pk) =>
    pk.kategoriId
      ? [{
          kategoriId: pk.kategoriId,
          nilai: Object.fromEntries(
            itemIndikator(formTemplate?.tabs).flatMap((i) => {
              const v = pk.formValues[i.key]?.value;
              return v == null ? [] : [[i.key, v]];
            }),
          ),
        }]
      : [],
  );
  const previewKey = JSON.stringify({
    selectedKegiatanId,
    formValuesMap,
    sumberUsulanProyek: watchedForPreview.sumberUsulanProyek,
    sumberUsulanLainnya: watchedForPreview.sumberUsulanLainnya,
    justifikasiProyek: watchedForPreview.justifikasiProyek,
    kegiatanPrioritasId: watchedForPreview.kegiatanPrioritasId,
    statusStudiLayak: watchedForPreview.statusStudiLayak,
    statusDed: watchedForPreview.statusDed,
    statusLarap: watchedForPreview.statusLarap,
    statusDokumenLingkungan: watchedForPreview.statusDokumenLingkungan,
    kebutuhanTanah: watchedForPreview.kebutuhanTanah,
    kewenangan: watchedForPreview.kewenangan,
    pkpnId: watchedForPreview.pkpnId,
    indikatorSasaranProgramId: watchedForPreview.indikatorSasaranProgramId,
    indikatorSasaranKegiatanId: watchedForPreview.indikatorSasaranKegiatanId,
    tematikRenjaId: watchedForPreview.tematikRenjaId,
    fkb: watchedForPreview.fkb,
    fkw: watchedForPreview.fkw,
    mpa: watchedForPreview.mpa,
    taggingDinamis: watchedForPreview.taggingDinamis,
    perKategori,
    paketIndikator,
  });

  useEffect(() => {
    if (!tampilSkor || adminMode || !open || !selectedKegiatanId) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      setPreviewLoading(true);
      api
        .post("/proyek/preview-skor", {
          kegiatanId: selectedKegiatanId,
          sumberUsulanProyek: watchedForPreview.sumberUsulanProyek,
          sumberUsulanLainnya: watchedForPreview.sumberUsulanLainnya || undefined,
          justifikasiProyek: watchedForPreview.justifikasiProyek || undefined,
          kegiatanPrioritasId: watchedForPreview.kegiatanPrioritasId,
          statusStudiLayak: watchedForPreview.statusStudiLayak,
          statusDed: watchedForPreview.statusDed,
          statusLarap: watchedForPreview.statusLarap,
          statusDokumenLingkungan: watchedForPreview.statusDokumenLingkungan,
          kebutuhanTanah: watchedForPreview.kebutuhanTanah,
          kewenangan: watchedForPreview.kewenangan,
          pkpnId: watchedForPreview.pkpnId,
          indikatorSasaranProgramId:
            watchedForPreview.indikatorSasaranProgramId,
          indikatorSasaranKegiatanId:
            watchedForPreview.indikatorSasaranKegiatanId,
          tematikRenjaId: watchedForPreview.tematikRenjaId,
          fkb: watchedForPreview.fkb,
          fkw: watchedForPreview.fkw,
          mpa: watchedForPreview.mpa,
          taggingDinamis: watchedForPreview.taggingDinamis,
          perKategori: perKategori.map((k) => ({ kategoriId: k.kategori.id, ...k.ringkas })),
          paketIndikator,
          formValues: buildFormValues(),
          proyekId: editData?.id,
        })
        .then((res) => setPreview(res.data))
        .catch(() => setPreview(null))
        .finally(() => setPreviewLoading(false));
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, previewKey, tampilSkor, adminMode]);

  // Pilihan yang dikosongkan ("— Tidak ada —") bernilai "" di form, padahal
  // kolomnya FK di backend: dikirim sebagai null supaya benar-benar terhapus
  // (undefined tidak ikut terkirim, jadi nilai lamanya tetap tersimpan).
  const bersihkanFkKosong = <T extends Record<string, any>>(obj: T): T => {
    const fkKeys = [
      "wilayahSungaiId",
      "kegiatanPrioritasId",
      "pkpnId",
      "indikatorSasaranProgramId",
      "indikatorSasaranKegiatanId",
      "tematikRenjaId",
    ] as const;
    const cleaned: Record<string, any> = { ...obj };
    for (const key of fkKeys) {
      if (cleaned[key] === "") cleaned[key] = null;
    }
    return cleaned as T;
  };

  const onSubmit = async (data: FormData) => {
    try {
      if (isEdit) {
        const { paket, ...rest } = data;
        await api.patch(`/proyek/${editData!.id}`, {
          ...bersihkanFkKosong(rest),
          formValues: buildFormValues(),
        });
        toast.success("Proyek berhasil diperbarui");
      } else {
        const { paket, ...rest } = data;
        const payload = {
          ...bersihkanFkKosong(rest),
          kegiatanId: selectedKegiatanId,
          formValues: buildFormValues(),
          paket: paket.map(paketKePayload),
        };
        const res = await api.post("/proyek", payload);
        if (pendingFiles.length) {
          await uploadDokumen(res.data.id, pendingFiles);
        }
        // Dokumen pilihan yang batal dicentang/dihapus tidak ikut diunggah.
        const unggah = Object.entries(pendingItemFiles).filter(([kunci]) => {
          const [itemId, pilihan] = kunci.split("|");
          const item = [...templateItemByKey.values()].find((i) => i.id === itemId);
          const nilai = item && formValuesMap[item.key]?.value;
          return !pilihan || (Array.isArray(nilai) && (nilai as string[]).includes(pilihan));
        });
        // Proyek sudah terbuat: unggahan yang gagal cukup diberitahukan,
        // supaya "Buat Proyek" tidak ditekan ulang dan proyeknya jadi dua.
        const gagal = (
          await Promise.allSettled(unggah.map(([kunci, file]) => postItemFile(res.data.id, kunci, file)))
        ).flatMap((h, i) => (h.status === "rejected" ? [unggah[i][1].name] : []));
        setPendingItemFiles({});
        toast.success("Proyek berhasil dibuat");
        if (gagal.length)
          toast.error(
            `Dokumen ini gagal diunggah: ${gagal.join(", ")}. Unggah ulang lewat Edit Proyek.`,
            { duration: 10000 },
          );
      }
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Terjadi kesalahan", { duration: 8000 });
    }
  };

  // Isian masih kosong? "Tidak" di kolom ya/tidak milik proyek tetap jawaban.
  const isianKosong = (item: FormItemNode) => {
    if (item.key === "daftarPaket") return !daftarPaket.length;
    if (item.key === "latitude")
      return watch("tipeKoordinat") === "TITIK"
        ? watch("latitude") == null
        : (watch("coordinates") ?? []).length < 2;
    const v = nilaiIsian(item.key);
    return (
      v == null ||
      v === "" ||
      (v === false && !(item.key in schema.shape)) ||
      (Array.isArray(v) && v.length === 0)
    );
  };

  /** Isian wajib pertama yang masih kosong: di semua tab, atau satu tab saja
   * (tombol "Selanjutnya"). */
  const isianWajibKosong = (hanyaTab?: string) => {
    for (const tab of visibleTabs) {
      if (hanyaTab && tab.key !== hanyaTab) continue;
      for (const section of tab.sections) {
        // Bagian per paket dicek di dialog paket.
        if (section.perPaket) continue;
        for (const item of section.items) {
          const wajib = item.required || ALWAYS_REQUIRED_BAKU_KEYS.has(item.key);
          if (!wajib || hanyaTampil(item) || !isItemVisible(item)) continue;
          // Dijumlah dari paket & tanpa eksisting: tidak ada yang diisi di proyek.
          if (item.indikator?.tanpaEksisting && !pengembanganDiProyek(item.indikator)) continue;
          if (isianKosong(item)) return { tab: tab.key, item };
        }
      }
    }
    return null;
  };

  // Isian wajib di tab aktif yang masih kosong -> "Selanjutnya" dikunci.
  const kurangDiTab = tabBerikut ? isianWajibKosong(tabAktif) : null;

  // Isian wajib sudah dicek isianWajibKosong; yang sampai sini tinggal isian
  // yang bentuknya salah atau tidak ada di form kegiatan ini.
  const onInvalid = (errs: FieldErrors<FormData>) => {
    const key = Object.keys(errs)[0];
    const tab = visibleTabs.find((t) => t.sections.some((s) => s.items.some((i) => i.key === key)));
    if (tab) bukaTab(tab.key);
    toast.error(
      tab
        ? `Periksa lagi isian "${templateItemByKey.get(key)!.label}" di tab "${tab.label}"`
        : "Ada isian yang belum benar atau belum ada di form kegiatan ini. Hubungi admin.",
    );
  };

  // Yang dihitung aplikasi, tampil di atas isian tabnya.
  const isiOtomatis = (tab: FormTabNode): React.ReactNode => {
    if (adminMode) return null;
    if (tab.key === "pemaketan")
      return (
        <RingkasSaldoProyek
          kegiatanId={selectedKegiatanId}
          dari={periodeForm?.startYear}
          sampai={periodeForm?.endYear}
          proyekId={editData?.id}
          alokasi={daftarPaket.flatMap((pk) => pk.alokasi)}
        />
      );
    // Rasio dihitung otomatis dari alokasi paket (lihat form-skor.ts di backend).
    if (tab.key === "valuasi")
      return (
        <ValuasiPerKategori
          rasio={tab.sections
            .flatMap((s) => s.items)
            .filter((i) => i.fieldType === "RASIO" && isItemVisible(i))}
          perKategori={perKategori}
          paket={daftarPaket}
          jumlahTanpaKategori={daftarPaket.filter((pk) => !pk.kategoriId).length}
          tabPaket={tabPaket}
          tampilSkor={tampilSkor}
        />
      );
    // Indikator mengikuti kategori paket yang dipakai (TabelIndikator).
    if (tab.key === "kinerja") {
      const adaKategori = daftarPaket.some((pk) => pk.kategoriId);
      const adaIsian = tab.sections.some((s) => s.items.some(isItemVisible));
      if (!adaIsian && !adaKategori)
        return (
          <div className="ml-12 rounded-xl border-2 border-dashed p-6 text-center text-xs text-muted-foreground">
            Indikator mengikuti kategori paket. Isi paket di tab {tabPaket}, lalu kembali ke tab ini.
          </div>
        );
      return [
        !adaIsian && "Belum ada indikator untuk kategori paket di proyek ini.",
        !adaKategori && `Indikator lain muncul setelah kategori paket dipilih di tab ${tabPaket}.`,
        tampilSkor &&
          adaIsian &&
          "Skor bertambah untuk tiap kelompok yang punya pengembangan, khusus paket berkategori Utama.",
      ].map(
        (teks) =>
          teks && (
            <p key={teks} className="pl-12 text-xs text-muted-foreground">
              {teks}
            </p>
          ),
      );
    }
    return null;
  };

  // Badan form dihitung SEKALI di sini, dipakai baik dibungkus Sheet (modal)
  // maupun ditanam langsung di halaman (kanvas admin) supaya selalu sama.
  const tabsBody =
    loadingMaster || (!perluPilihKegiatan && !!selectedKegiatanId && !formTemplate) ? (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin text-muted-foreground" size={28} />
        <span className="ml-3 text-sm text-muted-foreground">Memuat form…</span>
      </div>
    ) : perluPilihKegiatan ? (
      <div className="space-y-4 px-6 py-5">
        <div className="space-y-1">
          <p className="text-[15px] font-semibold">Pilih kegiatan untuk memulai</p>
          <p className="text-sm text-muted-foreground">
            Isian form menyesuaikan kegiatan yang dipilih.
          </p>
        </div>
        <div className="space-y-2">
          <FieldControl
            mode="fill"
            // Form belum termuat: nama isiannya belum bisa diambil dari template.
            item={{ id: "kegiatan", key: "kegiatanId", label: "Kegiatan", fieldType: "DROPDOWN", required: true, options: [] }}
            value={{ value: selectedKegiatanId }}
            onChange={(patch) => setSelectedKegiatanId(patch.value as string)}
            sourceRows={barisKegiatan}
          />
          {formKosong && (
            <p role="alert" className="text-sm text-destructive">
              {pesanFormKosong} Pilih kegiatan lain atau hubungi admin.
            </p>
          )}
        </div>
      </div>
    ) : !visibleTabs.length ? (
      <p role="alert" className="px-6 py-20 text-center text-sm text-muted-foreground">
        {pesanFormKosong}
      </p>
    ) : (
      <Tabs
        value={tabAktif}
        onValueChange={bukaTab}
        className={cn("flex-1 min-h-0", embedded && "flex-none")}
      >
        <div className={cn("flex items-end gap-2 pt-1", adminMode ? "px-0" : "px-6")}>
          <TabsList className="h-auto min-w-0 flex-1 flex-wrap justify-start gap-x-1 gap-y-0 rounded-none border-0 border-b bg-transparent p-0">
            {visibleTabs.map((t) => (
              <TabsTrigger
                key={t.key}
                value={t.key}
                className={cn(
                  "-mb-px h-11 flex-none gap-1.5 rounded-none border-0 border-b-2 border-transparent px-2.5 text-sm font-medium text-muted-foreground shadow-none hover:text-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none",
                  t.isActive === false && "opacity-50",
                )}
              >
                {!adminMode && !isEdit && !previewMode && dibuka(t.key) && (
                  <span aria-label="sudah dibuka" className="text-ok">✓</span>
                )}
                {t.label}
                {t.isActive === false && (
                  <span className="text-[10px] font-normal">(disembunyikan)</span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          {adminHandlers?.ujungTab}
        </div>

        <SheetBody
          className={cn(
            adminMode ? "px-0 py-6" : "px-6 py-6",
            embedded && "flex-none overflow-visible",
          )}
        >
          {visibleTabs.map((t) => (
            <TabsContent key={t.key} value={t.key} className="space-y-5">
              {t.key === tabAktif && (
                <>
                  {kepalaTab(t)}
                  {/* Akun Satker: saldo & paket cuma bisa diisi kalau saklar
                      izin dari pusat/Balai menyala. */}
                  <fieldset
                    disabled={t.key === "pemaketan" && !adminMode && !bolehUbahPaket}
                    className="m-0 min-w-0 space-y-5 border-0 p-0"
                  >
                    {isiOtomatis(t)}
                    {isianTab(t)}
                  </fieldset>
                  {t.key === "pemaketan" && !adminMode && (
                    <PaketDialog
                      open={!!paketEdit}
                      onClose={() => setPaketEdit(null)}
                      onSave={simpanPaket}
                      sections={paketTemplateSections}
                      value={paketEdit?.idx != null ? daftarPaket[paketEdit.idx] : null}
                      kegiatanId={selectedKegiatanId}
                      balaiId={balaiForm}
                      satkerTerkunci={akunSatkerId}
                      saldo={saldoForm}
                      paketLain={ringkasPerPaket.filter((_, i) => i !== paketEdit?.idx).flat()}
                      proyekId={editData?.id}
                      tagging={taggingProyek}
                      proyekTersimpan={isEdit}
                      indikator={itemIndikator(formTemplate?.tabs)}
                      alokasiLain={daftarPaket.filter((_, i) => i !== paketEdit?.idx).flatMap((pk) => pk.alokasi)}
                      breadcrumb={[
                        { label: watch("projectName") || "Proyek baru", onClick: () => setPaketEdit(null) },
                        { label: paketEdit?.idx != null ? "Edit paket" : "Tambah paket" },
                      ]}
                    />
                  )}
                </>
              )}
            </TabsContent>
          ))}
        </SheetBody>
      </Tabs>
    );

  if (embedded) {
    return (
      <div
        className={cn(
          // Kanvas admin: kartu field langsung di atas latar (seperti
          // prototipe), tanpa bingkai putih pembungkus.
          !adminMode && "rounded-xl border bg-white shadow-sm overflow-hidden",
        )}
      >
        {tabsBody}
      </div>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <SheetContent
        layer="1"
        className={cn("!p-0", perluPilihKegiatan && "w-[38.75rem] max-w-[38.75rem]")}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <SheetHeader className="flex-row items-center gap-3 pb-4 pl-6">
          <SheetTitle className="flex-1 text-lg leading-snug">
            {previewMode
              ? "Pratinjau Form Proyek"
              : adminMode
                ? "Kelola Form Proyek"
                : isEdit
                  ? "Edit Proyek"
                  : "Buat proyek"}
          </SheetTitle>
          {!perluPilihKegiatan && kegiatanTerpilih && (
            <span className="hidden min-w-0 truncate text-[13.5px] text-muted-foreground sm:block">
              Kegiatan {kegiatanTerpilih.code} · {kegiatanTerpilih.name}
            </span>
          )}
        </SheetHeader>

        {tabsBody}
        {/* Kedip pelan hanya di kontrol input (bukan label) kolom wajib yang
            belum diisi — teks, dropdown, checkbox, upload; lihat state `sorot`. */}
        <style>{`@keyframes kedip-kolom{0%,100%{box-shadow:0 0 0 2px rgb(239 68 68/.9);background-color:rgb(239 68 68/.06)}50%{box-shadow:0 0 0 5px rgb(239 68 68/.15)}}@keyframes kedip-kolom-kecil{0%,100%{outline-color:rgb(239 68 68/.95)}50%{outline-color:rgb(239 68 68/.15)}}.sorot-kolom :is(input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]),textarea,[role=combobox],label:has(>input[type=file])){animation:kedip-kolom 1.8s ease-in-out infinite}.sorot-kolom :is(input[type=checkbox],input[type=radio],[role=checkbox],[role=radio],[role=switch]){outline:2px solid;outline-offset:2px;animation:kedip-kolom-kecil 1.8s ease-in-out infinite}.sorot-kolom:not(:has(input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]),textarea,[role=combobox],input[type=checkbox],input[type=radio],[role=checkbox],[role=radio],[role=switch],input[type=file])){border-radius:8px;animation:kedip-kolom 1.8s ease-in-out infinite}`}</style>

        <SheetFooter className="flex-col items-end gap-1.5 sm:flex-row sm:items-center">
          {previewMode || adminMode ? (
            <>
              <p className="text-xs text-muted-foreground mr-auto">
                {adminMode
                  ? "Mode kelola form — perubahan tersimpan otomatis"
                  : "Mode pratinjau — perubahan tidak disimpan"}
              </p>
              <Button type="button" variant="outline" onClick={onClose}>
                Tutup
              </Button>
            </>
          ) : perluPilihKegiatan ? (
            <>
              <Button type="button" variant="outline" onClick={onClose}>
                Batal
              </Button>
              <Button
                type="button"
                disabled={loadingMaster || !formTemplate || formKosong}
                onClick={() => setKegiatanSiap(true)}
              >
                Selanjutnya
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </>
          ) : (
            <>
              {!isEdit && !tabBerikut && !allTabsVisited && (
                <p className="text-xs text-muted-foreground mr-auto">
                  {`Buka semua tab dulu sebelum menyimpan (${jumlahTabDibuka} dari ${visibleTabs.length} sudah dibuka)`}
                </p>
              )}
              {tabSebelum ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSorot(null);
                    bukaTab(tabSebelum.key);
                  }}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  Sebelumnya
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={onClose}>
                  Batal
                </Button>
              )}
              {tabBerikut ? (
                <Button
                  type="button"
                  disabled={loadingMaster || perluPilihKegiatan}
                  // Tampak nonaktif, tapi tetap bisa diklik untuk menunjukkan
                  // kolom wajib yang masih kosong.
                  aria-disabled={!!kurangDiTab}
                  className={cn(kurangDiTab && "opacity-50 cursor-not-allowed")}
                  onClick={() => {
                    if (kurangDiTab) return tunjukKolom(kurangDiTab.item.key);
                    setSorot(null);
                    bukaTab(tabBerikut.key);
                  }}
                >
                  Selanjutnya
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              ) : (
              <Button
                type="button"
                onClick={() => {
                  const kurang = isianWajibKosong();
                  if (kurang) {
                    bukaTab(kurang.tab);
                    tunjukKolom(kurang.item.key);
                    toast.error(`Lengkapi isian wajib "${kurang.item.label}"`);
                    return;
                  }
                  const lebih = statusSaldo(saldoForm, ringkasDaftar).find((x) => x.lebih);
                  if (lebih) {
                    bukaTab("pemaketan");
                    toast.error(`${lebih.nama} paket melebihi saldo`);
                    return;
                  }
                  handleSubmit(onSubmit, onInvalid)();
                }}
                disabled={
                  isSubmitting || loadingMaster || !visibleTabs.length || (!isEdit && !allTabsVisited)
                }
              >
                {isSubmitting && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                {isEdit ? "Simpan Perubahan" : "Buat Proyek"}
              </Button>
              )}
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

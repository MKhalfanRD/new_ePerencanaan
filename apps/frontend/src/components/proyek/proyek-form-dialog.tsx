"use client";

import React, { useEffect, useRef, useState } from "react";
import { useForm, FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ChevronLeft, ChevronRight, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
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
import { KotakDokumen } from "@/components/master/kotak-dokumen";
import { NamaIsian } from "@/components/master/nama-isian";
import { labelWilayah, rowsForItem, useSourceData } from "@/lib/option-sources";
import { kondisiTerpenuhi, urutPohon } from "@/lib/form-condition";
import {
  fmtSkor,
  kodeKategori,
  ringkasPerKategori,
  skorField,
  type KategoriPaket,
} from "@/lib/form-score";
import { idBaru, kosong, salahBaris, type KonfigDaftar } from "@/lib/daftar-isian";
import { ValuasiPerKategori } from "./kategori-paket";
import {
  ContohIsianPaket,
  PAKET_ALWAYS_REQUIRED_KEYS,
  PAKET_BAKU_KEYS,
  PEMAKETAN_INTI_KEYS,
  fromFormValueRows,
  paketDariServer,
  paketKePayload,
  ringkasIsianPaket,
  teksTahun,
  toFormValueList,
  totalPaket,
  type PaketIsian,
} from "./paket-template";
import { kodePaket, nilaiProyekTersimpan, taggingProyek } from "@/lib/tagging-paket";
import { indikatorTampil, itemIndikator, pengembanganDiProyek, tahunTerakhir, type KonfigIndikator } from "@/lib/indikator";
import { TabelIndikator } from "./tabel-indikator";
import { TombolUnduh } from "./isi-proyek";
import { PaketDialog } from "./paket-dialog";
import { PetaPaket } from "./peta-paket";
import { KartuPersetujuan, PERSETUJUAN, type KunciPersetujuan } from "./persetujuan";
import { formatRupiah, formatRupiahShort } from "@/lib/format-rupiah";
import { useAuthStore } from "@/store/auth";
import { cn } from "@/lib/utils";
import {
  GRID_FORM,
  ikonTab,
  jorokTab,
  KELAS_LANJUTAN,
  kelasLebar,
  type LebarIsian,
} from "@/lib/form-item-width";
import api from "@/lib/api";
import { CascadingWilayah, wilayahPenuh, type WilayahValue } from "@/components/map/cascading-wilayah";
import { LokasiPeta } from "@/components/map/lokasi-peta";
import type { Balai, Komponen, Proyek, RO } from "@/types";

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
  // Isian DAFTAR: kolom tabelnya (lihat components/master/daftar-isian.tsx).
  konfig?: KonfigDaftar | null;
  /** Kelompok tagging paket yang memakai isi field ini (lib/tagging-paket.ts). */
  tagging?: string | null;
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
export interface FormTemplateTree {
  tabs: FormTabNode[];
  tampilSkor?: boolean;
  gagal?: boolean;
}
/** Kunci dokumen per field, atau per pilihan centang/baris daftar di dalamnya. */
const kunciDok = (itemId: string, pilihan?: string | null) =>
  pilihan ? `${itemId}|${pilihan}` : itemId;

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
  kebutuhanTanah: z.boolean(),
  kewenangan: z.enum(["PUSAT", "DAERAH"]),

  // Tab Pemaketan. `paket` cuma dipakai saat buat proyek baru; proyek yang
  // sudah ada menyimpan paket langsung lewat /paket.
  satkerBolehUbahPaket: z.boolean(),
  paket: z.array(z.custom<PaketIsian>()),
});

type FormData = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editData?: Proyek | null;
  // "Coba isi form" di Master Data › Form Proyek: kegiatan dikunci ke
  // `initialKegiatanId`, tidak ada yang tersimpan.
  previewMode?: boolean;
  // "Atur form" di halaman yang sama: form dan tata letaknya dipegang halaman
  // itu (form-proyek-kanvas.tsx), dialog ini cuma menggambar tiap isiannya
  // supaya selalu sama dengan yang dilihat pengisi.
  kanvas?: {
    template: FormTemplateTree;
    render: (gambar: (item: FormItemNode) => React.ReactNode) => React.ReactNode;
  };
  // Tanam langsung di halaman, tanpa Sheet.
  embedded?: boolean;
  // Naik tiap isi tabel master diubah dari halaman itu ("Kelola data").
  masterRefreshToken?: number;
  initialKegiatanId?: string;
}

// Tempatnya sudah disiapkan, isinya dibuat setelah formatnya diterima.
const MENYUSUL = { petunjuk: "Format menyusul", ket: "Tampil selama formatnya belum ada." };
const belumAda = (item: FormItemNode) => ISIAN_TAMPIL[item.key] === MENYUSUL;
/** Isian bawaan yang cuma menampilkan sesuatu: petunjuk bawaannya, dan kapan atau di mana tampil. */
export const ISIAN_TAMPIL: Record<string, { petunjuk: string; ket: string }> = {
  skorEvaluasi: { petunjuk: "Menyusul", ket: "Tampil selama skor belum ditampilkan." },
  ...Object.fromEntries(
    Object.entries(PERSETUJUAN).map(([key, { petunjuk, belum }]) => [
      key,
      {
        petunjuk,
        ket: `Tampil selama proyek ${belum.toLowerCase()}. Catatannya ditulis di halaman Pemeriksaan.`,
      },
    ]),
  ),
  ringkasanProyek: MENYUSUL,
  petaPaket: { petunjuk: "Lokasi diubah dari paket masing-masing.", ket: "Tampil kecil di atas petanya." },
  pivotData: MENYUSUL,
  unduhData: {
    petunjuk: "Berisi data proyek dan paket yang sudah disimpan.",
    ket: "Tampil kecil di bawah namanya, setelah proyek disimpan.",
  },
};

// Isian bawaan aplikasi (kolom proyek & paket): tipe dan sumber pilihannya
// tetap. Nama, petunjuk, lebar, urutan, dan tempatnya ikut Form Proyek.
export const BAKU_ITEM_KEYS = new Set<string>([
  ...Object.keys(schema.shape),
  "kegiatanId",
  ...Object.keys(ISIAN_TAMPIL),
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
]);

// Bagian BAKU_ITEM_KEYS yang NOT NULL di database: selalu wajib, tidak bisa
// dibuat opsional atau disembunyikan dari kanvas.
export const ALWAYS_REQUIRED_BAKU_KEYS = new Set<string>([
  "kegiatanId",
  "balaiId",
  "projectName",
  ...PAKET_ALWAYS_REQUIRED_KEYS,
]);

/** Isian yang cuma menampilkan hasil: tidak ada yang diisi. */
export const hanyaTampil = (item: { key: string; fieldType: string }) =>
  item.key in ISIAN_TAMPIL || item.fieldType === "RASIO";

export function SectionHeader({
  icon: Icon,
  title,
  description,
  aside,
}: {
  icon: any;
  title: React.ReactNode;
  description?: React.ReactNode;
  // Isi di kanan, sebaris dengan judul (mis. "Total skor").
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 pb-1">
      <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
        <Icon size={16} className="text-primary" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {aside}
    </div>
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
  kanvas,
  masterRefreshToken,
  embedded = false,
  initialKegiatanId,
}: Props) {
  const [tabDipilih, setTabDipilih] = useState("");
  // Kolom wajib kosong yang sedang disorot (berkedip) setelah user menekan
  // "Selanjutnya"/"Buat Proyek" — key FormItem.
  const [sorot, setSorot] = useState<string | null>(null);
  // Bagian yang dibuka di tab Visual dan Pelaporan.
  const [bagianDipilih, setBagianDipilih] = useState("");
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set());
  const [loadingMaster, setLoadingMaster] = useState(true);
  const isEdit = !!editData;
  // Tingkat akun (lihat types User): Balai/Satker -> balai & kegiatan
  // otomatis terkunci; Satker -> satker paket terkunci. Role yang menangani
  // satu kegiatan (Pembina, Operator 7691) terkunci di kegiatan itu.
  const user = useAuthStore((st) => st.user);
  const akunBalaiId = user?.balaiId ?? null;
  const akunSatkerId = akunBalaiId ? (user?.satkerId ?? null) : null;
  const akunKegiatanId = user?.kegiatanId ?? (akunBalaiId ? user?.balaiKegiatanId : null) ?? null;

  const [balaiList, setBalaiList] = useState<Balai[]>([]);
  const [roList, setROList] = useState<RO[]>([]);
  const [komponenList, setKomponenList] = useState<Komponen[]>([]);
  const [kegiatanList, setKegiatanList] = useState<KegiatanOpt[]>([]);
  const [selectedKegiatanId, setSelectedKegiatanId] = useState("");
  // Buat proyek: kegiatan dipilih dulu, baru "Selanjutnya" ke tab form.
  const [kegiatanSiap, setKegiatanSiap] = useState(false);

  const [formDimuat, setFormTemplate] = useState<FormTemplateTree | null>(
    null,
  );
  const formTemplate = kanvas?.template ?? formDimuat;
  const adminMode = !!kanvas;
  const [formValuesMap, setFormValuesMap] = useState<
    Record<string, FieldControlValue>
  >({});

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
      api.get("/master/ro"),
      api.get("/master/komponen"),
      api.get("/master/kegiatan"),
    ])
      .then(([b, r, k, keg]) => {
        setBalaiList(b.data);
        setROList(r.data);
        setKomponenList(k.data);
        setKegiatanList(keg.data);
      })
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
        kebutuhanTanah: editData.kebutuhanTanah,
        kewenangan: editData.kewenangan,
        paket: [],
        satkerBolehUbahPaket: editData.satkerBolehUbahPaket ?? true,
      });
      setPaketServer((editData.paket ?? []).map(paketDariServer));
      setSelectedKegiatanId(editData.kegiatanId ?? editData.balai.kegiatanId ?? "");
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
      setSelectedKegiatanId(akunKegiatanId ?? "");
      // Kegiatannya sudah pasti: langsung ke isian.
      setKegiatanSiap(!!akunKegiatanId);
      setPaketServer([]);
      setDokumenList([]);
      setItemDokumen({});
      setPendingItemFiles({});
      reset({
        kewenangan: "PUSAT",
        kebutuhanTanah: false,
        tipeKoordinat: "TITIK",
        coordinates: [],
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
  // isian digambar dari sini. Halaman pengaturan memegang formnya sendiri.
  useEffect(() => {
    if (!open || !selectedKegiatanId || adminMode) {
      setFormTemplate(null);
      return;
    }
    let batal = false;
    api
      .get(`/master/form-template/${selectedKegiatanId}?activeOnly=true`)
      .then((res) => !batal && setFormTemplate(res.data))
      .catch(() => !batal && setFormTemplate({ tabs: [], gagal: true }));
    return () => {
      batal = true;
    };
  }, [open, selectedKegiatanId, adminMode]);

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
    masterRefreshToken,
  );
  const kategoriList = ((sourceData.kategoriProyek ?? []) as KategoriPaket[]).filter(
    (k) => k.kegiatanId === selectedKegiatanId,
  );

  // Buat proyek: paket di form (`paket`); edit: langsung /paket.
  const daftarPaket: PaketIsian[] = isEdit ? paketServer : (watch("paket") ?? []);
  const kategoriPaket = (pk: PaketIsian) => kategoriList.find((k) => k.id === pk.kategoriId);

  // Nilai isian 1 field (bawaan dari react-hook-form, custom dari
  // formValuesMap) — dipakai cek "Tampil jika".
  const itemValue = (key: string): unknown =>
    key === "kegiatanId"
      ? selectedKegiatanId
      : // Syarat "Berlaku untuk kategori paket": kode semua kategori yang dipakai.
        key === "paketKategori"
        ? daftarPaket.map((pk) => kategoriPaket(pk)?.kode)
        : BAKU_ITEM_KEYS.has(key)
          ? watch(key as keyof FormData)
          : formValuesMap[key]?.value;
  const memenuhiSyarat = (x: { conditionItemId?: string | null; conditionValue?: string | null }) =>
    !x.conditionItemId || kondisiTerpenuhi(x.conditionValue, itemValue(x.conditionItemId));
  // Bagian (Berlaku untuk kategori paket) atau isian yang tersembunyi: isian di
  // dalamnya ikut tersembunyi & tidak dinilai/dikirim.
  const tampil = new Set(
    (formTemplate?.tabs ?? []).flatMap((t) =>
      t.sections
        .filter(memenuhiSyarat)
        .flatMap((s) => urutPohon(s.items, memenuhiSyarat).map((i) => i.id)),
    ),
  );
  const isItemVisible = (item: FormItemNode) =>
    tampil.has(item.id) &&
    (item.fieldType !== "INDIKATOR" ||
      indikatorTampil(
        item,
        formValuesMap[item.key]?.value,
        itemValue("paketKategori") as (string | undefined)[],
      ));

  // Deretan tab = tab di Form Proyek. Pengisi tidak melihat tab yang belum
  // punya isian.
  const visibleTabs = (formTemplate?.tabs ?? []).filter(
    (t) => t.sections.some((s) => s.items.length > 0),
  );
  const tabAktif = visibleTabs.some((t) => t.key === tabDipilih)
    ? tabDipilih
    : (visibleTabs[0]?.key ?? "");
  // Di HP tabnya satu baris yang digeser: yang aktif selalu terlihat.
  const barisTab = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = barisTab.current?.querySelector<HTMLElement>("[data-state=active]");
    if (el) barisTab.current!.scrollLeft = el.offsetLeft - 24;
  }, [tabAktif]);
  const bukaTab = (key: string) => {
    setVisitedTabs((prev) => new Set(prev).add(tabAktif).add(key));
    setTabDipilih(key);
  };
  const tunjukKolom = (key: string) => {
    setSorot(key);
    const tempat = visibleTabs
      .flatMap((t) => t.sections)
      .find((s) => s.items.some((i) => i.key === key));
    if (tempat) setBagianDipilih(tempat.id);
    // Tunggu tab/elemen ter-render dulu sebelum digulir ke tengah layar.
    setTimeout(
      () =>
        document
          .querySelector(`[data-item-key="${key}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      80,
    );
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
    const baris = rowsForItem(
      item,
      sourceData,
      itemValue,
      selectedKegiatanId,
      isianTersimpan(item.key),
    );
    return (
      <div className="min-w-0 space-y-1.5">
        {adminMode && PAKET_BAKU_KEYS.includes(item.key) ? (
          <ContohIsianPaket item={item} />
        ) : (
          (renderers[item.key]?.(item) ?? (
            <FieldControl
              item={item}
              value={
                kolom
                  ? { value: watch(kolom) }
                  : // Pilihan pertama dicontohkan tercentang: kolomnya terlihat.
                    adminMode && item.lampiran
                    ? { value: (baris ?? item.options).slice(0, 1).map((o) => o.value) }
                    : formValuesMap[item.key]
              }
              onChange={(patch) =>
                kolom
                  ? setValue(kolom, (patch.value ?? "") as string, { shouldDirty: true })
                  : setFormValue(item.key, patch)
              }
              sourceRows={baris}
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
                  kode: kategoriPaket(pk)?.kode,
                  tahun: tahunTerakhir(pk.alokasi),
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
          depth > 0 ? KELAS_LANJUTAN : kelasLebar(item),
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
    const isi = tab.sections
      // Bagian per paket ada di jendela paket (PaketDialog).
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
    // Tab Visual dan Pelaporan: bagiannya dipilih lewat tombol.
    if (tab.key === "lokasi" && isi.length > 1) {
      const kosong = (s: FormTabNode["sections"][number]) =>
        s.items.filter(isItemVisible).every(belumAda);
      const berisi = isi.filter((x) => !kosong(x.section));
      const dibuka = berisi.find((x) => x.section.id === bagianDipilih) ?? berisi[0];
      return (
        <div className={cn(jorokTab(tab.key), "space-y-5")}>
          <div role="group" aria-label={`Bagian ${tab.label}`} className="flex flex-wrap gap-2">
            {isi.map(({ section }) => {
              const ini = section === dibuka?.section;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-pressed={ini}
                  disabled={kosong(section)}
                  onClick={() => setBagianDipilih(section.id)}
                  className={cn(
                    "inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 py-1 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    ini
                      ? "border-primary/40 bg-primary-soft font-medium text-primary-ink"
                      : "enabled:hover:bg-muted disabled:text-muted-foreground",
                  )}
                >
                  {section.label}
                  {kosong(section) && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {section.items.find(isItemVisible)?.petunjuk ?? MENYUSUL.petunjuk}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {dibuka && <div className={GRID_FORM}>{dibuka.nodes}</div>}
        </div>
      );
    }
    return isi.map(({ section, nodes }) => (
      <div key={section.id} className="space-y-3">
        {/* Judul bagian cuma perlu kalau tab punya >1 bagian: kalau 1, sering
            kembar nama tabnya. */}
        {isi.length > 1 && (
          <p className={cn(jorokTab(tab.key), "text-sm font-semibold")}>{section.label}</p>
        )}
        <div className={cn(GRID_FORM, jorokTab(tab.key))}>{nodes}</div>
      </div>
    ));
  };

  // ===== Isian bawaan yang bentuknya khusus. Nama, petunjuk & teks kecilnya
  // dari template (item.label, item.petunjuk, subLabel). =====
  const barisKegiatan = kegiatanList.map((k) => ({ value: k.id, label: `${k.code} · ${k.name}` }));

  /** Isian yang isinya belum ada, atau baru dihitung nanti. */
  const tempatIsian = (item: FormItemNode, ket?: string | false) => (
    <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
      <p className="text-sm font-medium"><NamaIsian item={item} /></p>
      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
        {ket || (item.petunjuk ?? ISIAN_TAMPIL[item.key].petunjuk)}
      </span>
    </div>
  );

  const identitasRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    kegiatanId: (item) => (
      <FieldControl
        item={item}
        // Kegiatan menentukan isi form, jadi tetap setelah proyek dibuat.
        disabled={isEdit || previewMode || !!akunKegiatanId}
        value={{ value: selectedKegiatanId }}
        onChange={(patch) => setSelectedKegiatanId(patch.value as string)}
        sourceRows={barisKegiatan}
      />
    ),
    balaiId: (item) => (
      <FieldControl
        item={item}
        disabled={!!akunBalaiId}
        value={{ value: watch("balaiId")?.toString() }}
        onChange={(patch) => setValue("balaiId", Number(patch.value), { shouldDirty: true })}
        sourceRows={balaiList.map((b) => ({
          value: b.id.toString(),
          label: `${b.shortName ? `${b.shortName} — ` : ""}${b.name}${b.isActive ? "" : " (nonaktif)"}`,
        }))}
      />
    ),
    ...Object.fromEntries(
      (Object.keys(PERSETUJUAN) as KunciPersetujuan[]).map((kunci) => [
        kunci,
        (item: FormItemNode) => (
          <KartuPersetujuan
            kunci={kunci}
            nama={<NamaIsian item={item} />}
            proyek={editData}
            petunjuk={item.petunjuk}
          />
        ),
      ]),
    ),
    ringkasanProyek: (item) => tempatIsian(item),
    pivotData: (item) => tempatIsian(item),
    skorEvaluasi: (item) =>
      !tampilSkor || adminMode ? (
        tempatIsian(item, tampilSkor && "Dihitung otomatis")
      ) : (
        // Hi-fi HfForm10: cincin skor besar + bar per tab dinilai (bobot 0 tidak ditampilkan).
        <div className="space-y-3">
          <Label><NamaIsian item={item} /></Label>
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

  const setWilayah = (w: WilayahValue) => {
    for (const [k, v] of Object.entries(wilayahPenuh(w)))
      setValue(k as "provinceId", v, { shouldDirty: true });
  };

  const lokasiRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    provinceId: (item) => (
      <div className="space-y-2">
        <Label>
          <NamaIsian item={item} />
          {item.required && <span className="text-destructive"> *</span>}
        </Label>
        <CascadingWilayah value={watch()} onChange={setWilayah} labels={labelWilayah(item)} />
      </div>
    ),
    latitude: (item) => (
      <div className="space-y-2">
        <Label>
          <NamaIsian item={item} />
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

  // Pilihan field enum bawaan (kewenangan, kebutuhan tanah): label ikut opsi
  // template (bisa diedit admin), value tetap. Opsi yang belum ada di
  // template pakai label default.
  const enumOptions = (item: FormItemNode, defaults: [string, string][]) =>
    defaults.map(([value, label]) => (
      <SelectItem key={value} value={value}>
        {item.options.find((o) => o.value === value)?.label || label}
      </SelectItem>
    ));

  const kriteriaRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    kebutuhanTanah: (item) => (
      <div key={item.id} className="space-y-2">
        <Label className="text-xs"><NamaIsian item={item} /></Label>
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
        <Label className="text-xs"><NamaIsian item={item} /></Label>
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

  const dokumenRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    dokumenPendukung: (item) => (
      <div key={item.id} className="space-y-2">
        <Label>
          <NamaIsian item={item} />
          {item.required && <span className="text-destructive"> *</span>}
        </Label>
        {(isEdit ? dokumenList : pendingFiles.map((x) => ({ id: "", fileName: x.name }))).map((d, i) => (
          <KotakDokumen
            key={d.id || i}
            teks=""
            untuk={item.label}
            d={d}
            onHapus={() =>
              isEdit ? hapusDokumen(d.id) : setPendingFiles((cur) => cur.filter((_, x) => x !== i))
            }
          />
        ))}
        <KotakDokumen
          teks={item.petunjuk ?? "Klik untuk unggah dokumen"}
          untuk={item.label}
          banyak
          d={uploadingDokumen ? { memuat: true } : undefined}
          onUpload={(files) =>
            isEdit ? uploadDokumen(editData!.id, files) : setPendingFiles((cur) => [...cur, ...files])
          }
        />
        {!isEdit && pendingFiles.length > 0 && (
          <p className="text-xs text-muted-foreground">Dokumen diunggah setelah proyek disimpan.</p>
        )}
      </div>
    ),
    unduhData: (item) => (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium"><NamaIsian item={item} /></p>
          <p className="text-xs text-muted-foreground">
            {isEdit || adminMode
              ? (item.petunjuk ?? ISIAN_TAMPIL.unduhData.petunjuk)
              : "Bisa diunduh setelah proyek disimpan."}
          </p>
        </div>
        <TombolUnduh proyekId={editData?.id} />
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
    !isEdit && !previewMode && (!selectedKegiatanId || formKosong || !kegiatanSiap);
  const pesanFormKosong = formTemplate?.gagal
    ? "Form kegiatan ini gagal dimuat. Tutup lalu buka lagi."
    : selectedKegiatanId
      ? "Form kegiatan ini belum disusun admin (Master Data › Form Proyek)."
      : "Proyek ini belum terhubung ke kegiatan, jadi formnya belum bisa ditampilkan.";

  // ===== Tab Pemaketan: daftar paket. Isian tiap paket ada di PaketDialog.
  const ringkasDaftar = daftarPaket.flatMap((pk) => ringkasIsianPaket(pk, roList, komponenList, kategoriList));
  // Akun Satker cuma boleh ubah paket kalau diizinkan & paketnya sendiri.
  const bolehUbahPaket = !akunSatkerId || watch("satkerBolehUbahPaket") !== false;
  const bisaUbahPaketIni = (pk: PaketIsian) =>
    bolehUbahPaket && (!akunSatkerId || pk.satkerId === akunSatkerId);
  const [paketEdit, setPaketEdit] = useState<{ idx: number | null } | null>(null);
  const [paketHapus, setPaketHapus] = useState<PaketIsian | null>(null);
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

  /** Paket proyek baru belum ada di server, jadi yang masih dipilih sebagai
   * dokumen teknis dijaga di sini (backend: cekPaketDipakai di paket/tagging.ts). */
  const cekPaketDipakai = (pk: PaketIsian, tindakan: string) => {
    const dipakai = daftarPaket.filter((x) => {
      const v = x.formValues.paketTagDokumen?.value;
      return Array.isArray(v) && (v as string[]).includes(kodePaket(pk.id));
    });
    if (dipakai.length)
      throw new Error(
        `Paket "${pk.name}" tidak bisa ${tindakan} karena masih dipilih sebagai dokumen teknis di ${dipakai
          .map((x) => `"${x.name}"`)
          .join(", ")}. Lepas dulu pilihannya di sana.`,
      );
  };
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
      const lama = idx != null && daftarPaket[idx];
      if (lama && kategoriPaket(lama)?.dokumenTeknis && !kategoriPaket(pk)?.dokumenTeknis)
        cekPaketDipakai(lama, "dipindah ke kategori itu");
      setValue(
        "paket",
        lama
          ? daftarPaket.map((x) => (x === lama ? pk : x))
          : // Penanda sementara supaya paket lain bisa memilihnya.
            [...daftarPaket, { ...pk, id: idBaru() }],
        { shouldDirty: true },
      );
    }
    setPaketEdit(null);
  };
  const hapusPaket = async (pk: PaketIsian) => {
    try {
      if (isEdit) {
        await api.delete(`/paket/${pk.id}`);
        setPaketServer((cur) => cur.filter((x) => x.id !== pk.id));
        toast.success("Paket dihapus");
      } else {
        cekPaketDipakai(pk, "dihapus");
        setValue("paket", daftarPaket.filter((x) => x.id !== pk.id), { shouldDirty: true });
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Gagal menghapus paket", { duration: 8000 });
    }
  };

  // Pilihan tagging paket: proyek baru = isian form; edit = yang tersimpan,
  // karena paket langsung disimpan ke server.
  const isianTersimpan = nilaiProyekTersimpan(editData);
  const tagging = taggingProyek(
    adminMode ? undefined : formTemplate?.tabs,
    (key) => {
      if (isEdit) return isianTersimpan(key);
      const item = templateItemByKey.get(key);
      return item && !isItemVisible(item) ? undefined : itemValue(key);
    },
    selectedKegiatanId,
    isEdit ? fromFormValueRows(editData?.formValues) : formValuesMap,
    daftarPaket
      .filter((pk) => kategoriPaket(pk)?.dokumenTeknis)
      .map((pk) => ({ id: pk.id, name: pk.name, tahun: teksTahun(pk.alokasi.map((a) => a.tahun)) })),
    sourceData,
  );

  const pemaketanRenderers: Record<string, (item: FormItemNode) => React.ReactNode> = {
    satkerBolehUbahPaket: (item) => (
      <label className="flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 accent-primary"
          checked={watch("satkerBolehUbahPaket") !== false}
          disabled={!!akunSatkerId}
          onChange={(e) => setValue("satkerBolehUbahPaket", e.target.checked, { shouldDirty: true })}
        />
        <span className="flex-1"><NamaIsian item={item} /></span>
      </label>
    ),
    petaPaket: (item) => (
      <div className="space-y-2">
        <div className="space-y-0.5">
          <p className="text-sm font-medium"><NamaIsian item={item} /></p>
          <p className="text-xs text-muted-foreground">{item.petunjuk ?? ISIAN_TAMPIL.petaPaket.petunjuk}</p>
        </div>
        {daftarPaket.length ? (
          <PetaPaket
            paket={daftarPaket}
            bolehUbah={bisaUbahPaketIni}
            onUbah={bolehUbahPaket ? (idx) => setPaketEdit({ idx }) : undefined}
          />
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Belum ada paket. Tambahkan di tab {tabPaket}, lalu lokasinya tampil di sini.
          </p>
        )}
      </div>
    ),
    daftarPaket: (item) => {
      const total = daftarPaket.reduce((sum, pk) => sum + totalPaket(pk), 0);
      return (
        <div className="space-y-2">
          <div className="flex items-end justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">
                <NamaIsian item={item} />
                {item.required && <span className="text-destructive"> *</span>}
              </p>
              {daftarPaket.length > 0 && (
                <p className="text-xs text-muted-foreground" title={formatRupiah(total)}>
                  {daftarPaket.length} paket, total {total ? formatRupiahShort(total) : "Rp 0"}
                </p>
              )}
            </div>
            {bolehUbahPaket && (
              <Button
                type="button"
                variant="outline"
                disabled={!selectedKegiatanId}
                onClick={() => setPaketEdit({ idx: null })}
              >
                <Plus aria-hidden /> Tambah paket
              </Button>
            )}
          </div>
          {daftarPaket.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Belum ada paket.
              {bolehUbahPaket && " Klik Tambah paket untuk mengisi usulan dan anggaran tiap tahunnya."}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-tier-2 text-left text-muted-foreground">
                  <tr>
                    {["Nama paket", "Satker", "Kategori", "Tahun"].map((k, i) => (
                      <th key={k} scope="col" className={cn("px-3 py-2 font-medium", i > 0 && "max-sm:hidden")}>
                        {k}
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Anggaran
                    </th>
                    {bolehUbahPaket && (
                      <th scope="col" className="w-20 px-2 py-2">
                        <span className="sr-only">Tindakan</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {daftarPaket.map((pk, i) => {
                    const kategori = kategoriPaket(pk);
                    const anggaran = totalPaket(pk);
                    const satker = pk.satkerId && satkerNama[pk.satkerId];
                    const tahun = teksTahun(pk.alokasi.map((a) => a.tahun));
                    return (
                      <tr key={pk.id ?? i} className="border-t align-top">
                        <td className="px-3 py-2.5 sm:min-w-40">
                          {pk.name}
                          {/* Layar sempit: kolom lainnya jadi satu baris di sini. */}
                          <p className="text-xs text-muted-foreground sm:hidden">
                            {[kategori && kodeKategori(kategori), tahun, satker].filter(Boolean).join(" · ")}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 max-sm:hidden">{satker || "–"}</td>
                        <td className="px-3 py-2.5 max-sm:hidden" title={kategori?.name}>
                          {kategori ? kodeKategori(kategori) : <span className="text-warn-ink">Belum diisi</span>}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap max-sm:hidden">{tahun || "–"}</td>
                        <td
                          className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums"
                          title={formatRupiah(anggaran)}
                        >
                          {anggaran ? formatRupiahShort(anggaran) : "Rp 0"}
                        </td>
                        {bolehUbahPaket && (
                          <td className="px-2 py-1.5 text-right whitespace-nowrap">
                            {bisaUbahPaketIni(pk) && (
                              <>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  aria-label={`Edit paket ${pk.name}`}
                                  onClick={() => setPaketEdit({ idx: i })}
                                >
                                  <Pencil aria-hidden />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  className="hover:text-destructive"
                                  aria-label={`Hapus paket ${pk.name}`}
                                  onClick={() => setPaketHapus(pk)}
                                >
                                  <Trash2 aria-hidden />
                                </Button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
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
    ...dokumenRenderers,
    ...pemaketanRenderers,
  };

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
    kebutuhanTanah: watchedForPreview.kebutuhanTanah,
    kewenangan: watchedForPreview.kewenangan,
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
          kebutuhanTanah: watchedForPreview.kebutuhanTanah,
          kewenangan: watchedForPreview.kewenangan,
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
  const bersihkanFkKosong = <T extends { wilayahSungaiId?: string }>(obj: T) => ({
    ...obj,
    wilayahSungaiId: obj.wilayahSungaiId || null,
  });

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
          paket: paket.map((pk) => ({ id: pk.id, ...paketKePayload(pk) })),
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
    if (item.fieldType === "DAFTAR")
      return ((v as string[]) ?? []).every((id) => kosong(formValuesMap[item.key]?.rincian?.[id]));
    return (
      v == null ||
      v === "" ||
      (v === false && !(item.key in schema.shape)) ||
      (Array.isArray(v) && v.length === 0)
    );
  };

  /** Isi baris daftar yang belum benar, mis. tahun yang cuma 2 angka. */
  const barisSalah = (item: FormItemNode) => {
    if (item.fieldType !== "DAFTAR") return null;
    const v = formValuesMap[item.key];
    for (const id of (v?.value as string[]) ?? []) {
      const kunci = kunciDok(item.id, id);
      const salah = salahBaris(item.konfig, v?.rincian?.[id], !!(pendingItemFiles[kunci] || itemDokumen[kunci]));
      if (salah) return `${item.label}: ${salah.pesan}`;
    }
    return null;
  };

  /** Isian pertama yang wajib tetapi masih kosong, atau yang isinya salah: di
   * semua tab, atau satu tab saja (tombol "Selanjutnya"). */
  const isianKurang = (hanyaTab?: string) => {
    for (const tab of visibleTabs) {
      if (hanyaTab && tab.key !== hanyaTab) continue;
      for (const section of tab.sections) {
        // Bagian per paket dicek di jendela paket.
        if (section.perPaket) continue;
        for (const item of section.items) {
          if (hanyaTampil(item) || !isItemVisible(item)) continue;
          const salah = barisSalah(item);
          if (salah) return { tab: tab.key, item, salah };
          if (!item.required && !ALWAYS_REQUIRED_BAKU_KEYS.has(item.key)) continue;
          // Dijumlah dari paket & tanpa eksisting: tidak ada yang diisi di proyek.
          if (item.indikator?.tanpaEksisting && !pengembanganDiProyek(item.indikator)) continue;
          if (isianKosong(item)) return { tab: tab.key, item, salah: null };
        }
      }
    }
    return null;
  };

  // Isian wajib di tab aktif yang masih kosong -> "Selanjutnya" dikunci.
  const kurangDiTab = tabBerikut ? isianKurang(tabAktif) : null;

  // Isian wajib sudah dicek isianKurang; yang sampai sini tinggal isian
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
    // Rasio dihitung otomatis dari alokasi paket (lihat form-skor.ts di backend).
    if (tab.key === "valuasi")
      return (
        <ValuasiPerKategori
          rasio={tab.sections
            .flatMap((s) => s.items)
            .filter((i) => i.fieldType === "RASIO" && isItemVisible(i))}
          ringkas={ringkasDaftar}
          paket={daftarPaket}
          tabPaket={tabPaket}
          tampilSkor={tampilSkor}
          className={jorokTab(tab.key)}
        />
      );
    // Indikator mengikuti kategori paket yang dipakai (TabelIndikator).
    if (tab.key === "kinerja") {
      const adaKategori = daftarPaket.some((pk) => pk.kategoriId);
      const adaIsian = tab.sections.some((s) => s.items.some(isItemVisible));
      if (!adaIsian && !adaKategori)
        return (
          <div className="rounded-xl border-2 border-dashed p-6 text-center text-xs text-muted-foreground">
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
            <p key={teks} className="text-xs text-muted-foreground">
              {teks}
            </p>
          ),
      );
    }
    return null;
  };

  if (kanvas) return kanvas.render(renderItem);

  // Badan form dihitung SEKALI di sini, dipakai baik dibungkus Sheet (modal)
  // maupun ditanam langsung di halaman ("Coba isi form") supaya selalu sama.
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
            // Form belum termuat: nama isiannya belum bisa diambil dari template.
            item={{ id: "kegiatan", key: "kegiatanId", label: "Kegiatan", fieldType: "DROPDOWN", required: true, options: [] }}
            value={{ value: selectedKegiatanId }}
            onChange={(patch) => setSelectedKegiatanId(patch.value as string)}
            sourceRows={barisKegiatan}
            disabled={!!akunKegiatanId}
          />
          {formKosong && (
            <p role="alert" className="text-sm text-destructive">
              {pesanFormKosong} {akunKegiatanId ? "Hubungi admin." : "Pilih kegiatan lain atau hubungi admin."}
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
        <div className="flex items-end gap-2 px-6 pt-1">
          <TabsList
            ref={barisTab}
            className="h-auto min-w-0 flex-1 flex-wrap justify-start gap-x-1 gap-y-0 rounded-none border-0 border-b bg-transparent p-0 max-sm:flex-nowrap max-sm:overflow-y-hidden"
          >
            {visibleTabs.map((t) => (
              <TabsTrigger
                key={t.key}
                value={t.key}
                className="-mb-px h-11 flex-none gap-1.5 rounded-none border-0 border-b-2 border-transparent px-2.5 text-sm font-medium text-muted-foreground shadow-none hover:text-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
              >
                {!isEdit && !previewMode && dibuka(t.key) && (
                  <span aria-label="sudah dibuka" className="text-ok">✓</span>
                )}
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <SheetBody className={cn("px-6 py-6", embedded && "flex-none overflow-visible")}>
          {visibleTabs.map((t) => (
            <TabsContent key={t.key} value={t.key} className="space-y-5">
              {t.key === tabAktif && (
                <>
                  {kepalaTab(t)}
                  {/* Akun Satker: paket cuma bisa diisi kalau saklar izin dari
                      pusat/Balai menyala. */}
                  <fieldset
                    disabled={t.key === "pemaketan" && !bolehUbahPaket}
                    className="m-0 min-w-0 space-y-5 border-0 p-0"
                  >
                    {isiOtomatis(t)}
                    {isianTab(t)}
                  </fieldset>
                  {t.sections.some((s) => s.items.some((i) => ["daftarPaket", "petaPaket"].includes(i.key))) && (
                    <PaketDialog
                      open={!!paketEdit}
                      onClose={() => setPaketEdit(null)}
                      onSave={simpanPaket}
                      tabs={formTemplate?.tabs}
                      value={paketEdit?.idx != null ? daftarPaket[paketEdit.idx] : null}
                      namaProyek={watch("projectName") || "Proyek baru"}
                      kegiatanId={selectedKegiatanId}
                      balaiId={balaiForm}
                      satkerTerkunci={akunSatkerId}
                      tagging={tagging}
                      proyekTersimpan={isEdit}
                    />
                  )}
                </>
              )}
            </TabsContent>
          ))}
        </SheetBody>
        <AlertDialog open={!!paketHapus} onOpenChange={(v) => !v && setPaketHapus(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Hapus paket ini?</AlertDialogTitle>
              <AlertDialogDescription>
                {paketHapus?.name}. Volume dan anggaran semua tahunnya ikut terhapus
                {isEdit ? " dan tidak bisa dikembalikan" : ""}.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Batal</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => paketHapus && hapusPaket(paketHapus)}>
                Hapus paket
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Tabs>
    );

  if (embedded) {
    return (
      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">{tabsBody}</div>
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
          <SheetTitle className="shrink-0 grow text-lg leading-snug">
            {previewMode
              ? "Pratinjau Form Proyek"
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
          {previewMode ? (
            <>
              <p className="text-xs text-muted-foreground mr-auto">
                Mode pratinjau — perubahan tidak disimpan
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
                    if (kurangDiTab) {
                      if (kurangDiTab.salah) toast.error(kurangDiTab.salah);
                      return tunjukKolom(kurangDiTab.item.key);
                    }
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
                  const kurang = isianKurang();
                  if (kurang) {
                    bukaTab(kurang.tab);
                    tunjukKolom(kurang.item.key);
                    toast.error(kurang.salah ?? `Lengkapi isian wajib "${kurang.item.label}"`);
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

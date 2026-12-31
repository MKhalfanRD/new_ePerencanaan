"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileText,
  X,
  AlertTriangle,
  Download,
  Info,
  ExternalLink,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { type TemplateExcel, unduhTemplate } from "@/lib/template-excel";
import { useAuthStore } from "@/store/auth";

interface MatchedBalai {
  excelName: string;
  balaiId: number;
  balaiName: string;
}
interface UnmatchedBalai {
  excelName: string;
  suggestions: { id: number; name: string; score: number }[];
}
interface NilaiAlokasi {
  tahun: number;
  ro: string;
  komponen: string;
  iro: string;
  volRo: number | null;
  volIro: number | null;
  rm: number;
  rmp: number;
  pln: number;
  sbsn: number;
  kpbu: number;
  total: number;
}
interface Duplikat {
  excelRowNumber: number;
  sheet: string;
  balaiName: string;
  namaProyek: string;
  namaPaket: string;
  tahun: number;
  alasan: string;
  /** Ada isi di Excel yang berbeda dengan pembandingnya. */
  beda: boolean;
  sumberLama: string;
  lama: NilaiAlokasi;
  excel: NilaiAlokasi;
}
interface ParseError {
  excelRowNumber: number;
  sheet?: string;
  namaProyek: string;
  balaiName: string;
  reason: string;
}
interface PreviewResult {
  sessionId: string;
  summary: {
    totalRowsExcel: number;
    totalRowsValid: number;
    totalRowsError: number;
    totalProyek: number;
    totalProyekBaru: number;
    totalAlokasiBaru: number;
    totalDuplikat: number;
    totalBalaiTerdeteksi: number;
    totalBalaiMatched: number;
    totalBalaiUnmatched: number;
  };
  matched: MatchedBalai[];
  unmatched: UnmatchedBalai[];
  duplikat: Duplikat[];
  parseErrors: ParseError[];
  info: string[];
  /** Melebihi saldo kegiatan / tahun tanpa saldo — tetap boleh diimport. */
  peringatanSaldo: string[];
  rencana: RencanaProyek[];
  bolehBuatBalai: boolean;
}

interface RencanaProyek {
  namaProyek: string;
  balaiName: string;
  kegiatan: string;
  aksi: "baru" | "ditambah";
  proyekId: string | null;
  paket: { nama: string; baru: boolean; tahun: number[] }[];
}

interface HasilProyek {
  proyekId: string;
  kodeProyek: string;
  namaProyek: string;
  aksi: "baru" | "ditambah";
  paketBaru: number;
  alokasiBaru: number;
}

interface CommitResult {
  message: string;
  createdProyek: number;
  updatedProyek: number;
  createdPaket: number;
  createdAlokasi: number;
  skippedDuplikat: number;
  skipped: number;
  commitErrors: ParseError[];
  info: string[];
  hasil: HasilProyek[];
}

type Resolution = {
  excelName: string;
  useExistingBalaiId?: number;
  createNew?: boolean;
};

interface Props {
  open: boolean;
  onClose: () => void;
  /** lihatHasil = true: tampilkan daftar proyek dengan filter "Hasil import terakhir". */
  onSuccess: (lihatHasil?: boolean) => void;
}

const KOLOM_BANDING: [keyof NilaiAlokasi, string][] = [
  ["tahun", "Tahun"],
  ["ro", "RO"],
  ["komponen", "Komponen"],
  ["iro", "Indikator RO"],
  ["volRo", "Vol RO"],
  ["volIro", "Vol IRO"],
  ["rm", "RM"],
  ["rmp", "RMP"],
  ["pln", "PLN"],
  ["sbsn", "SBSN"],
  ["kpbu", "KPBU"],
  ["total", "Total"],
];
const tampilNilai = (k: keyof NilaiAlokasi, v: string | number | null) =>
  v == null || v === ""
    ? "-"
    : k === "tahun" || typeof v === "string"
      ? String(v)
      : new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(v);

// Sandingkan alokasi pembanding (sistem / baris Excel lain) dengan baris
// Excel yang duplikat; nilai yang berbeda disorot.
function TabelBanding({ d }: { d: Duplikat }) {
  return (
    <table className="w-full text-xs mt-2 border rounded">
      <thead className="bg-muted/50">
        <tr>
          <th className="text-left p-1.5 font-medium w-24"></th>
          <th className="text-left p-1.5 font-medium">{d.sumberLama}</th>
          <th className="text-left p-1.5 font-medium">
            Excel {d.sheet} baris {d.excelRowNumber}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {KOLOM_BANDING.filter(([k]) => k !== "kpbu" || d.lama.kpbu || d.excel.kpbu).map(([k, label]) => {
          const beda = d.lama[k] !== d.excel[k];
          return (
            <tr key={k} className={beda ? "bg-warn/12" : undefined}>
              <td className="p-1.5 text-muted-foreground">{label}</td>
              <td className="p-1.5">{tampilNilai(k, d.lama[k])}</td>
              <td className={`p-1.5 ${beda ? "font-semibold text-warn-ink" : ""}`}>
                {tampilNilai(k, d.excel[k])}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Angka({ n, label, warna }: { n: number; label: string; warna?: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3.5">
      <p className={cn("text-2xl font-bold tabular-nums", warna)}>{n.toLocaleString("id-ID")}</p>
      <p className="text-[13px] text-muted-foreground">{label}</p>
    </div>
  );
}

const jumlahAlokasi = (daftar: RencanaProyek[]) =>
  daftar.reduce((s, r) => s + r.paket.reduce((x, p) => x + p.tahun.length, 0), 0);

function RencanaPanel({
  items,
  dilewati,
}: {
  items: RencanaProyek[];
  dilewati: (r: RencanaProyek) => boolean;
}) {
  const [batas, setBatas] = useState(30);
  const tanda = (r: RencanaProyek): [string, string] =>
    dilewati(r)
      ? ["Dilewati", "bg-muted text-muted-foreground"]
      : r.aksi === "baru"
        ? ["Proyek baru", "bg-ok/10 text-ok"]
        : [r.paket.some((p) => p.baru) ? "Tambah paket" : "Tambah tahun", "bg-info/10 text-info"];
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="px-4 py-3">
        <p className="text-sm font-semibold">Rencana import ({items.length.toLocaleString("id-ID")} proyek)</p>
        <p className="text-xs text-muted-foreground">
          Proyek baru masuk sebagai draf. Isian proyek yang sudah ada tidak diubah.
        </p>
      </div>
      <ul className="divide-y border-t max-h-80 overflow-y-auto">
        {items.slice(0, batas).map((r, i) => (
          <li key={i} className="space-y-1 px-4 py-3 text-[13px]">
            <div className="flex items-start gap-2.5">
              <span className={cn("w-26 shrink-0 rounded-full py-0.5 text-center text-xs", tanda(r)[1])}>
                {tanda(r)[0]}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold" title={r.namaProyek}>{r.namaProyek}</p>
                <p className="text-muted-foreground truncate">
                  {r.balaiName} · kegiatan {r.kegiatan}
                </p>
              </div>
            </div>
            <ul className="space-y-0.5 text-muted-foreground sm:pl-28.5">
              {r.paket.map((pk, j) => (
                <li key={j} className="truncate" title={pk.nama}>
                  {pk.baru ? "Paket baru" : "Tambah tahun"}: {pk.nama} ·{" "}
                  {pk.tahun.join(", ")}
                </li>
              ))}
            </ul>
          </li>
        ))}
        {items.length > batas && (
          <li className="p-2 text-center">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => setBatas((b) => b + 30)}
            >
              Tampilkan lagi ({items.length - batas} tersisa)
            </Button>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Baris yang sudah ada. Yang isinya berbeda langsung terbuka karena perlu dicek. */
function DuplikatPanel({ items, beda }: { items: Duplikat[]; beda: boolean }) {
  const [terbuka, setTerbuka] = useState(beda);
  const [buka, setBuka] = useState<number | null>(null);
  // File Renstra bisa ribuan duplikat — tampilkan bertahap.
  const [batas, setBatas] = useState(50);
  if (!items.length) return null;
  const garis = beda ? "border-warn/35" : "";
  return (
    <div className={cn("rounded-lg border overflow-hidden", garis, beda && "bg-warn/12")}>
      <button
        type="button"
        aria-expanded={terbuka}
        onClick={() => setTerbuka(!terbuka)}
        className="flex w-full items-start justify-between gap-3 p-3 text-left transition-colors hover:bg-accent/60"
      >
        <span className="flex min-w-0 items-start gap-2">
          {beda ? (
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn-ink" />
          ) : (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-muted-foreground" />
          )}
          <span className="min-w-0">
            <span className={cn("block text-sm font-medium", beda && "text-warn-ink")}>
              {items.length.toLocaleString("id-ID")} baris sudah ada
              {beda ? ", tetapi isinya berbeda" : " dengan isi yang sama, jadi dilewati"}
            </span>
            {beda && (
              <span className="block text-xs text-warn-ink">
                Baris ini tidak diimpor dan data lamanya tidak diubah. Kalau isi Excel yang benar, ubah lewat
                form proyeknya.
              </span>
            )}
          </span>
        </span>
        <span className={cn("shrink-0 text-xs underline", beda ? "text-warn-ink" : "text-muted-foreground")}>
          {terbuka ? "Tutup" : "Lihat daftarnya"}
        </span>
      </button>
      {terbuka && (
        <ul className={cn("divide-y border-t bg-card max-h-80 overflow-y-auto", garis)}>
          {items.slice(0, batas).map((d, i) => (
            <li key={i} className="p-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium truncate">
                    {d.sheet} baris {d.excelRowNumber} · {d.namaPaket}
                  </p>
                  <p className="text-muted-foreground truncate">
                    {d.namaProyek} · {d.balaiName}
                  </p>
                  <p className={cn("mt-0.5", beda ? "text-warn-ink" : "text-muted-foreground")}>{d.alasan}</p>
                </div>
                {beda && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs shrink-0"
                    onClick={() => setBuka(buka === i ? null : i)}
                  >
                    {buka === i ? "Tutup" : "Lihat detail"}
                  </Button>
                )}
              </div>
              {buka === i && <TabelBanding d={d} />}
            </li>
          ))}
          {items.length > batas && (
            <li className="p-2 text-center">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => setBatas((b) => b + 50)}
              >
                Tampilkan lagi ({items.length - batas} tersisa)
              </Button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function unduhGagal(errors: ParseError[]) {
  const rows = errors.map((e) => ({
    Sheet: e.sheet ?? "",
    "Baris Excel": e.excelRowNumber,
    "Nama Proyek": e.namaProyek,
    Balai: e.balaiName,
    Alasan: e.reason,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [{ wch: 10 }, { wch: 12 }, { wch: 40 }, { wch: 30 }, { wch: 50 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Belum masuk");
  XLSX.writeFile(wb, "baris-belum-masuk.xlsx");
}

/** Baris yang tidak bisa masuk beserta alasannya, dibuka kalau perlu. */
function GagalPanel({ errors }: { errors: ParseError[] }) {
  const [buka, setBuka] = useState(false);
  return (
    <div className="rounded-lg border border-destructive/30 bg-destructive/10 overflow-hidden">
      <button
        type="button"
        aria-expanded={buka}
        onClick={() => setBuka(!buka)}
        className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-destructive/10 transition-colors"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-destructive">
          <AlertTriangle size={15} className="shrink-0" />
          {errors.length.toLocaleString("id-ID")} baris tidak bisa diimpor
        </span>
        <span className="shrink-0 text-xs text-destructive underline">
          {buka ? "Tutup" : "Lihat alasannya"}
        </span>
      </button>
      {buka && (
        <div className="border-t border-destructive/30 bg-card">
          <ErrorTable errors={errors} />
          <div className="p-2 border-t border-destructive/30">
            <Button size="sm" variant="outline" className="w-full text-xs h-8" onClick={() => unduhGagal(errors)}>
              <Download size={12} className="mr-1.5" /> Unduh daftarnya
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function InfoPanel({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="rounded-lg border border-primary/30 bg-primary-soft p-3 flex gap-2.5">
      <Info size={15} className="text-primary-ink shrink-0 mt-0.5" />
      <ul className="min-w-0 text-xs text-primary-ink space-y-1 break-words">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

// Tabel error dengan pagination — supaya tidak crash render ribuan baris
function ErrorTable({ errors }: { errors: ParseError[] }) {
  const [page, setPage] = useState(1);
  const perPage = 25;
  const totalPages = Math.ceil(errors.length / perPage);
  const pageData = useMemo(
    () => errors.slice((page - 1) * perPage, page * perPage),
    [errors, page],
  );

  return (
    <div>
      <div className="max-h-56 overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-tier-1">
            <tr>
              <th className="text-left p-2 font-medium">Baris</th>
              <th className="text-left p-2 font-medium">Proyek</th>
              <th className="hidden text-left p-2 font-medium sm:table-cell">Balai</th>
              <th className="text-left p-2 font-medium">Alasan</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {pageData.map((e, i) => (
              <tr key={i}>
                <td className="p-2 whitespace-nowrap text-muted-foreground">
                  {e.sheet && `${e.sheet} · `}{e.excelRowNumber}
                </td>
                <td className="p-2 truncate max-w-[120px]" title={e.namaProyek}>{e.namaProyek}</td>
                <td className="hidden p-2 truncate max-w-[120px] text-muted-foreground sm:table-cell" title={e.balaiName}>
                  {e.balaiName}
                </td>
                <td className="p-2 text-destructive">{e.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 p-2 border-t">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs px-2"
            disabled={page === 1}
            onClick={() => setPage(1)}
            aria-label="Halaman pertama"
          >
            <ChevronsLeft size={13} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Sebelumnya
          </Button>
          <span className="text-xs text-muted-foreground">
            Halaman {page} dari {totalPages}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            disabled={page === totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Berikutnya
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs px-2"
            disabled={page === totalPages}
            onClick={() => setPage(totalPages)}
            aria-label="Halaman terakhir"
          >
            <ChevronsRight size={13} />
          </Button>
        </div>
      )}
    </div>
  );
}

export function ImportExcelDialog({ open, onClose, onSuccess }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"upload" | "balai" | "done">(
    "upload",
  );
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>(
    {},
  );
  const [committing, setCommitting] = useState(false);
  const [result, setResult] = useState<CommitResult | null>(null);
  // Template mengikuti form kegiatannya. Akun satu kegiatan tidak perlu memilih.
  const user = useAuthStore((st) => st.user);
  const akunKegiatanId = user?.kegiatanId ?? (user?.balaiId ? user.balaiKegiatanId : null) ?? "";
  const [kegiatanList, setKegiatanList] = useState<{ id: string; code: string; name: string }[]>([]);
  const [kegiatanId, setKegiatanId] = useState("");
  const [mengunduh, setMengunduh] = useState(false);
  useEffect(() => {
    if (open && !akunKegiatanId) api.get("/master/kegiatan").then((r) => setKegiatanList(r.data)).catch(() => {});
  }, [open, akunKegiatanId]);

  const unduh = async () => {
    setMengunduh(true);
    try {
      const { data } = await api.get<Omit<TemplateExcel, "nama"> & { kegiatan: string }>("/import/template", {
        params: { kegiatanId: akunKegiatanId || kegiatanId },
      });
      await unduhTemplate({ ...data, nama: `template-proyek-${data.kegiatan}` });
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Template gagal diunduh. Coba lagi");
    } finally {
      setMengunduh(false);
    }
  };

  const reset = () => {
    setStep("upload");
    setFile(null);
    setPreview(null);
    setResolutions({});
    setResult(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFileSelect = (selectedFile: File) => {
    if (!selectedFile.name.match(/\.(xlsx|xls)$/i)) {
      toast.error("File harus berformat .xlsx atau .xls");
      return;
    }
    setFile(selectedFile);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post<PreviewResult>("/import/preview", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setPreview(res.data);

      const initialResolutions: Record<string, Resolution> = {};
      // Hanya yang hampir sama (salah ketik) dipilihkan; sisanya dilewati sampai dipilih.
      for (const { excelName, suggestions: [mirip] } of res.data.unmatched)
        initialResolutions[excelName] = {
          excelName,
          useExistingBalaiId: mirip?.score >= 0.75 ? mirip.id : undefined,
        };
      setResolutions(initialResolutions);

      setStep("balai");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal memproses file Excel");
    } finally {
      setUploading(false);
    }
  };

  const handleResolutionChange = (excelName: string, value: string) => {
    if (value === "CREATE_NEW") {
      setResolutions((prev) => ({
        ...prev,
        [excelName]: { excelName, createNew: true },
      }));
    } else if (value === "SKIP") {
      setResolutions((prev) => ({ ...prev, [excelName]: { excelName } }));
    } else {
      setResolutions((prev) => ({
        ...prev,
        [excelName]: { excelName, useExistingBalaiId: Number(value) },
      }));
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setCommitting(true);
    try {
      const res = await api.post<CommitResult>("/import/commit", {
        sessionId: preview.sessionId,
        balaiResolutions: Object.values(resolutions),
      });
      setResult(res.data);
      setStep("done");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal melakukan import");
    } finally {
      setCommitting(false);
    }
  };

  const handleFinish = (lihatHasil?: boolean) => {
    onSuccess(lihatHasil);
    handleClose();
  };

  const bukaProyek = (id: string) => {
    handleFinish();
    router.push(`/proyek?id=${id}`);
  };

  // Balai yang belum dikenali dan dipilih "Lewati": proyeknya tidak ikut masuk.
  const dilewati = (r: RencanaProyek) => {
    const pilihan = resolutions[r.balaiName];
    return !!pilihan && !pilihan.createNew && !pilihan.useExistingBalaiId;
  };
  const masuk = preview?.rencana.filter((r) => !dilewati(r)) ?? [];
  const gagal = [...(preview?.parseErrors ?? []), ...(result?.commitErrors ?? [])];
  const infoBaru = result?.info.filter((t) => !preview?.info.includes(t)) ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) handleClose();
      }}
    >
      <DialogContent
        className="!max-w-3xl !w-[92vw] max-h-[88vh] flex flex-col p-0 gap-0 overflow-hidden"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="shrink-0 border-b px-6 py-5">
          <div className="flex items-start gap-3 pr-8">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
              <FileText size={18} />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-lg font-semibold">Import proyek dari Excel</DialogTitle>
              <DialogDescription className="text-[13.5px]">
                {step === "upload" && "Unggah file Excel. Isinya diperiksa dulu sebelum disimpan."}
                {step === "balai" && "Belum ada yang tersimpan. Periksa isinya, lalu klik Import sekarang."}
                {step === "done" && "Import selesai"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* STEP: Upload */}
          {step === "upload" && (
            <div className="space-y-4">
              <div className="flex gap-2.5 rounded-xl bg-tier-1 px-4 py-3">
                <Info size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="text-[13.5px]">
                    Belum punya file? Unduh templatenya, isi sheet Data, lalu unggah di
                    bawah. Kolomnya mengikuti form proyek kegiatan{" "}
                    {akunKegiatanId || "yang dipilih"}. Aset dan Kinerja serta dokumen tetap
                    diisi lewat form.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!akunKegiatanId && (
                      <Select value={kegiatanId} onValueChange={setKegiatanId}>
                        <SelectTrigger
                          aria-label="Kegiatan untuk template"
                          className="h-8 w-full bg-card text-xs sm:w-80"
                        >
                          <SelectValue placeholder="Pilih kegiatan" />
                        </SelectTrigger>
                        <SelectContent>
                          {kegiatanList.map((k) => (
                            <SelectItem key={k.id} value={k.id}>
                              {k.code} · {k.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      disabled={mengunduh || !(akunKegiatanId || kegiatanId)}
                      onClick={unduh}
                    >
                      {mengunduh ? (
                        <Loader2 size={12} className="mr-1.5 animate-spin" />
                      ) : (
                        <Download size={12} className="mr-1.5" />
                      )}
                      Unduh template
                    </Button>
                  </div>
                </div>
              </div>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files[0];
                  if (f) handleFileSelect(f);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className="cursor-pointer rounded-xl border-[1.5px] border-dashed border-input p-12 text-center transition-colors outline-none hover:border-primary hover:bg-primary-soft/40 focus-visible:border-primary"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const s = e.target.files?.[0];
                    if (s) handleFileSelect(s);
                  }}
                />
                <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-primary-soft text-primary">
                  <Upload size={20} />
                </span>
                <p className="text-sm font-semibold">
                  {file ? file.name : "Klik atau seret file Excel ke sini"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Template di atas, hasil Export Excel yang sudah ditambah, format DB.xlsx dengan kolom
                  Tahun, atau Kertas Kerja Renstra
                </p>
              </div>

              {file && (
                <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border">
                  <FileSpreadsheet
                    size={18}
                    className="text-ok shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(file.size / 1024).toFixed(0)} KB
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label="Batalkan file ini"
                    onClick={() => setFile(null)}
                  >
                    <X size={14} />
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* STEP: Balai resolution */}
          {step === "balai" && preview && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Angka n={masuk.filter((r) => r.aksi === "baru").length} label="Proyek baru" warna="text-ok" />
                <Angka n={masuk.filter((r) => r.aksi !== "baru").length} label="Proyek ditambah" />
                <Angka n={jumlahAlokasi(masuk)} label="Alokasi masuk" />
                <Angka
                  n={preview.summary.totalDuplikat}
                  label="Sudah ada"
                  warna={preview.duplikat.some((d) => d.beda) ? "text-warn-ink" : undefined}
                />
              </div>

              {preview.unmatched.length > 0 && (
                <div className="space-y-3 rounded-xl border border-warn/35 p-4">
                  <div className="flex gap-2">
                    <AlertCircle size={15} className="mt-0.5 shrink-0 text-warn-ink" />
                    <div>
                      <p className="text-sm font-semibold">
                        {preview.unmatched.length} balai belum dikenali
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Pilih balai yang dimaksud. Yang dilewati, proyeknya tidak ikut masuk.
                      </p>
                    </div>
                  </div>
                  {preview.unmatched.map((u) => (
                    <div key={u.excelName} className="space-y-1.5">
                      <p className="text-[13px] font-medium">{u.excelName}</p>
                      <Select
                        value={
                          resolutions[u.excelName]?.createNew
                            ? "CREATE_NEW"
                            : resolutions[u.excelName]?.useExistingBalaiId?.toString() || "SKIP"
                        }
                        onValueChange={(v) => handleResolutionChange(u.excelName, v)}
                      >
                        <SelectTrigger
                          aria-label={`Balai untuk ${u.excelName}`}
                          className="w-full h-9 text-xs"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {u.suggestions.map((s) => (
                            <SelectItem key={s.id} value={s.id.toString()}>
                              {s.name}
                            </SelectItem>
                          ))}
                          {preview.bolehBuatBalai && (
                            <SelectItem value="CREATE_NEW">
                              Tambahkan sebagai balai baru
                            </SelectItem>
                          )}
                          <SelectItem value="SKIP">
                            {preview.bolehBuatBalai
                              ? "Lewati proyek balai ini"
                              : "Lewati proyek balai ini (minta admin menambah balainya)"}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              )}

              {preview.parseErrors.length > 0 && <GagalPanel errors={preview.parseErrors} />}
              <InfoPanel items={preview.info} />

              {preview.peringatanSaldo.length > 0 && (
                <div role="status" className="rounded-lg border border-warn/35 bg-warn/12 p-3 flex gap-2.5">
                  <AlertTriangle size={15} className="text-warn-ink shrink-0 mt-0.5" />
                  <div className="text-xs text-warn-ink space-y-1">
                    <p className="font-semibold">Saldo kegiatan: data tetap bisa diimpor</p>
                    <ul className="space-y-1">
                      {preview.peringatanSaldo.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {preview.rencana.length > 0 ? (
                <RencanaPanel items={preview.rencana} dilewati={dilewati} />
              ) : (
                <p className="rounded-xl border px-4 py-3 text-[13.5px]">
                  Tidak ada data baru di file ini.{" "}
                  {preview.parseErrors.length
                    ? "Perbaiki baris yang tidak bisa diimpor"
                    : "Tambahkan baris tahun atau paket baru"}
                  , lalu unggah lagi.
                </p>
              )}

              {[true, false].map((beda) => (
                <DuplikatPanel key={String(beda)} beda={beda} items={preview.duplikat.filter((d) => d.beda === beda)} />
              ))}

              {preview.matched.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle2 size={14} className="text-ok" />
                    <p className="text-sm font-medium">Balai yang dikenali</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Map(preview.matched.map((m) => [m.balaiId, m.balaiName]))].map(([id, nama]) => (
                      <Badge key={id} variant="secondary" className="max-w-full text-xs">
                        <span className="truncate">{nama}</span>
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP: Done */}
          {step === "done" && result && (
            <div className="space-y-5">
              <div
                role="status"
                className={cn(
                  "flex items-start gap-2.5 rounded-xl px-4 py-3 text-[13.5px]",
                  gagal.length || !result.hasil.length ? "bg-warn/12 text-warn-ink" : "bg-ok/10 text-ok",
                )}
              >
                {gagal.length || !result.hasil.length ? (
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                ) : (
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                )}
                <p>
                  <b>
                    {!result.hasil.length
                      ? "Tidak ada yang masuk."
                      : gagal.length
                        ? `Import selesai, ${gagal.length.toLocaleString("id-ID")} baris belum masuk.`
                        : "Import berhasil."}
                  </b>{" "}
                  <span className="text-foreground">
                    {result.hasil.length
                      ? `${result.createdPaket.toLocaleString("id-ID")} paket baru dan ${result.createdAlokasi.toLocaleString("id-ID")} alokasi tersimpan.`
                      : "Lihat alasannya di bawah, perbaiki filenya, lalu import lagi."}
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Angka n={result.createdProyek} label="Proyek baru" warna="text-ok" />
                <Angka n={result.updatedProyek} label="Proyek ditambah" />
                <Angka n={result.createdAlokasi} label="Alokasi masuk" />
                <Angka n={result.skippedDuplikat} label="Sudah ada" />
              </div>

              {gagal.length > 0 && <GagalPanel errors={gagal} />}
              <InfoPanel items={infoBaru} />

              {result.hasil.length > 0 && (
                <div className="overflow-hidden rounded-xl border bg-card">
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <p className="text-sm font-semibold">Hasil import</p>
                    <span className="text-xs text-muted-foreground">
                      {result.hasil.length.toLocaleString("id-ID")} proyek
                    </span>
                  </div>
                  <ul className="divide-y border-t max-h-64 overflow-y-auto">
                    {result.hasil.slice(0, 200).map((h) => (
                      <li
                        key={h.proyekId}
                        className="flex items-center gap-3 px-4 py-2.5 text-[13px]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{h.namaProyek}</p>
                          <p className="text-xs text-muted-foreground">
                            <span className="font-mono">{h.kodeProyek}</span> ·{" "}
                            {h.aksi === "baru" ? "proyek baru" : "ditambah"} · {h.paketBaru} paket baru ·{" "}
                            {h.alokasiBaru} alokasi
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 shrink-0 text-xs"
                          onClick={() => bukaProyek(h.proyekId)}
                        >
                          <ExternalLink size={12} className="mr-1" /> Buka
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {result.hasil.length > 200 && (
                    <p className="p-2 text-center text-xs text-muted-foreground border-t">
                      {result.hasil.length - 200} proyek lainnya ada di daftar
                      proyek (filter Hasil import terakhir).
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="mx-0 mb-0 shrink-0 border-t bg-background px-6 py-4">
          {step === "upload" && (
            <>
              <Button variant="outline" onClick={handleClose}>
                Batal
              </Button>
              <Button
                onClick={handleUpload}
                disabled={!file || uploading}
              >
                {uploading && <Loader2 size={15} className="mr-2 animate-spin" />}
                {uploading ? "Memproses…" : "Lanjutkan"}
                {!uploading && <ChevronRight size={15} className="ml-1" />}
              </Button>
            </>
          )}
          {step === "balai" && (
            <>
              <Button variant="outline" onClick={() => setStep("upload")}>
                <ChevronLeft size={15} className="mr-1" /> Kembali
              </Button>
              <Button
                onClick={handleCommit}
                disabled={committing || !masuk.length}
              >
                {committing && (
                  <Loader2 size={15} className="mr-2 animate-spin" />
                )}
                {committing ? "Mengimpor…" : "Import sekarang"}
              </Button>
            </>
          )}
          {step === "done" && (
            <>
              <Button variant="outline" onClick={() => handleFinish()}>
                Tutup
              </Button>
              {!!result?.hasil.length && (
                <Button onClick={() => handleFinish(true)}>
                  Lihat di daftar proyek
                  <ChevronRight size={15} className="ml-1" />
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

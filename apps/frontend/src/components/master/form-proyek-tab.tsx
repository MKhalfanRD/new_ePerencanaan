"use client";

import type { KonfigIndikator } from "@/lib/indikator";
import { useEffect, useState } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import {
  Plus,
  Trash2,
  Copy,
  Loader2,
  Settings2,
  X,
  ChevronDown,
  ChevronRight,
  ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import api from "@/lib/api";
import { Textarea } from "@/components/ui/textarea";
import {
  GRID_FORM,
  LEBAR_ISIAN,
  kelasLebar,
  lebarIsian,
  petunjukDiBawah,
  petunjukPilih,
} from "@/lib/form-item-width";
import {
  ProyekFormDialog,
  BAKU_ITEM_KEYS,
  ALWAYS_REQUIRED_BAKU_KEYS,
  hanyaTampil,
  type ProyekFormAdminHandlers,
  type FormItemNode,
  type FormTabNode,
} from "@/components/proyek/proyek-form-dialog";
import {
  OPTION_SOURCES,
  teksBagian,
  sourceRowsFor,
  sumberField,
  SOURCE_OF_BAKU,
  type SourceRow,
  useSourceData,
} from "@/lib/option-sources";
import { SOURCE_EDITORS } from "@/lib/option-source-editors";
import { centangBanyak } from "@/components/master/field-control";
import { nilaiKondisi } from "@/lib/form-condition";
import { PEMAKETAN_INTI_KEYS } from "@/components/proyek/paket-template";
import {
  fmtSkor,
  maksTab,
  OPERATOR_RASIO,
  kunciStandar,
  SATUAN_RP,
  SIMBOL_OPERATOR,
  SUMBER_RASIO,
} from "@/lib/form-score";

const MANUAL = "__MANUAL__";
// Field paket bawaan yang pilihannya bertingkat dari Nomenklatur (bukan
// daftar polos OPTION_SOURCES) — panel cuma menunjukkan sumbernya.
const NOMENKLATUR_SOURCE: Record<string, { label: string; info: string }> = {
  paketRo: {
    label: "RO",
    info: "Pilihan mengikuti kegiatan proyek; KRO ikut dari RO yang dipilih.",
  },
  paketIndikatorRo: { label: "Indikator RO", info: "Pilihan mengikuti RO yang dipilih." },
};
// Field bawaan berpilihan tetap sistem (enum) — value tidak bisa diubah,
// label & skor bisa.
const ENUM_ITEM_KEYS = new Set([
  "statusStudiLayak",
  "statusDed",
  "statusDokumenLingkungan",
  "statusLarap",
  "kewenangan",
  "kebutuhanTanah",
]);

/**
 * Kanvas "Form Proyek" — admin aktif/nonaktifkan bagian form pembuatan
 * Proyek per Kegiatan. TIDAK render tab/field-nya sendiri lagi — kanvas ini
 * cuma nyuplai handler CRUD (toggle/drag/edit/hapus/tambah) ke
 * `ProyekFormDialog` (adminMode), yang JUGA dipakai form "Buat Proyek"
 * asli. Jadi tampilan kanvas admin & form user dijamin 100% identik
 * (satu komponen, satu markup) tanpa 2 file JSX terpisah yang bisa desync.
 */

const FIELD_TYPE_LABEL: Record<string, string> = {
  TEXT: "Teks singkat",
  FIELDBOX: "Teks panjang",
  NUMBER: "Angka",
  DATE: "Tanggal",
  DROPDOWN: "Pilih satu",
  CHECKBOX: "Centang",
  UPLOAD: "Unggah dokumen",
  RASIO: "Rasio",
  INDIKATOR: "Indikator",
};
const FIELD_TYPE_OPTIONS = Object.keys(FIELD_TYPE_LABEL) as Array<
  keyof typeof FIELD_TYPE_LABEL
>;

interface Kegiatan {
  id: string;
  name: string;
  code: string;
}

/** Saklar bergaya switch — dipakai di header tab & section. */
function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-primary" : "bg-muted-foreground/25",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span
        className={cn(
          "inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform",
          checked ? "translate-x-[19px]" : "translate-x-0.5",
        )}
      />
    </button>
  );
}


type DeleteTarget = {
  type: "tab" | "section" | "item" | "option";
  id: string;
  label: string;
  // Jumlah kolom tambahan yang ikut terhapus (item/pilihan).
  turunan?: number;
};

export function FormProyekTab({
  initialKegiatanId,
}: {
  initialKegiatanId?: string;
} = {}) {
  const [kegiatanList, setKegiatanList] = useState<Kegiatan[]>([]);
  const [kegiatanId, setKegiatanId] = useState("");
  // "atur" = kanvas pengaturan; "isi" = coba isi form seperti user.
  const [mode, setMode] = useState<"atur" | "isi">("atur");
  // Tab yang sedang dibuka di kanvas (kunci template) & bagian terpilih —
  // dipakai panel kanan saat belum ada field dipilih.
  const [activeTabKey, setActiveTabKey] = useState("identitas");
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  // Mode admin tidak simpan salinan template sendiri — ProyekFormDialog
  // satu-satunya sumber datanya. Naikkan ini tiap kali mutasi berhasil
  // supaya dialog fetch ulang.
  const [refreshToken, setRefreshToken] = useState(0);
  const bump = () => setRefreshToken((t) => t + 1);

  // Pengaturan field dibuka lewat dialog terpisah (bukan expand inline) —
  // expand inline bikin grid reflow & field lain kelihatan "kegeser"/ambil
  // alih ruang tiap kali satu field diedit.
  const [editItemId, setEditItemId] = useState<string | null>(null);

  const [cloneOpen, setCloneOpen] = useState(false);
  const [cloneSource, setCloneSource] = useState("");
  const [cloning, setCloning] = useState(false);

  // Dialog "Tambah tab" / "Tambah bagian" (tabId terisi = bagian di tab itu).
  const [tambah, setTambah] = useState<{ tabId?: string } | null>(null);
  const [namaBaru, setNamaBaru] = useState("");
  // Tab Pemaketan: bagian baru diisi sekali per proyek / per paket.
  const [newSectionPerPaket, setNewSectionPerPaket] = useState(false);
  const [newItemLabel, setNewItemLabel] = useState("");
  const [newItemType, setNewItemType] =
    useState<(typeof FIELD_TYPE_OPTIONS)[number]>("CHECKBOX");
  const [newItemRequired, setNewItemRequired] = useState(false);
  const [newOptionLabel, setNewOptionLabel] = useState<Record<string, string>>(
    {},
  );
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [saving, setSaving] = useState(false);

  // Baris semua tabel master (utk skor per baris di "Sumber pilihan") &
  // dialog "Kelola data …" yang membuka editor master-nya. masterToken naik
  // tiap dialog ditutup supaya daftar di kanvas & preview form ikut baru.
  const [masterToken, setMasterToken] = useState(0);
  const sourceData = useSourceData(Object.keys(OPTION_SOURCES), masterToken);
  const [masterDialog, setMasterDialog] = useState<string | null>(null);
  // Form kegiatan ini untuk panel kanan (kanvasnya memuat sendiri).
  const [template, setTemplate] = useState<{
    kegiatanId?: string;
    tabs: FormTabNode[];
    tampilSkor?: boolean;
  }>({ tabs: [] });
  useEffect(() => {
    if (!kegiatanId) return;
    let batal = false;
    api
      .get(`/master/form-template/${kegiatanId}`)
      .then((res) => !batal && setTemplate({ ...res.data, kegiatanId }))
      .catch(() => !batal && setTemplate({ kegiatanId, tabs: [] }));
    return () => {
      batal = true;
    };
  }, [kegiatanId, refreshToken]);
  const templateTabs = template.tabs;
  const tampilSkor = !!template.tampilSkor;
  const tabKanvas = templateTabs.find((t) => t.key === activeTabKey) ?? templateTabs[0];
  // Template kegiatan terpilih sudah termuat & benar-benar kosong.
  const templateKosong =
    template.kegiatanId === kegiatanId && templateTabs.every((t) => t.sections.length === 0);
  // Tanpa isian bawaan ini form tidak bisa dipakai membuat proyek.
  const templateKurang =
    template.kegiatanId === kegiatanId &&
    !templateTabs.some((t) => t.sections.some((s) => s.items.some((i) => i.key === "projectName")));
  const [newItemSource, setNewItemSource] = useState<string | null>(null);
  // Dialog "Tambah field" — juga dipakai "+ Kolom tambahan" (parent terisi).
  const [fieldDialog, setFieldDialog] = useState<{
    sectionId: string;
    tabKey: string;
    parent?: { item: FormItemNode; value: string; label: string };
  } | null>(null);
  const [lanjutanOpen, setLanjutanOpen] = useState(false);
  // Status simpan otomatis di kepala kanvas.
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const simpan = async (kerja: () => Promise<unknown>, gagal = "Gagal menyimpan") => {
    setSaveState("saving");
    try {
      await kerja();
      setSaveState("saved");
      bump();
    } catch (err: any) {
      setSaveState("error");
      toast.error(err.response?.data?.message || gagal);
    }
  };

  useEffect(() => {
    api.get("/master/kegiatan").then((res) => {
      setKegiatanList(res.data);
      if (res.data.length)
        setKegiatanId((prev) => prev || initialKegiatanId || res.data[0].id);
    });
  }, []);

  const patchTab = (tabId: string, data: Record<string, unknown>) =>
    simpan(() => api.patch(`/master/form-tab/${tabId}`, data));

  const tutupTambah = () => {
    setTambah(null);
    setNamaBaru("");
    setNewSectionPerPaket(false);
  };
  const submitTambah = async () => {
    const label = namaBaru.trim();
    if (!tambah || !label) return;
    setSaving(true);
    try {
      if (tambah.tabId)
        await api.post("/master/form-section", {
          tabId: tambah.tabId,
          key: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          label,
          perPaket: newSectionPerPaket,
        });
      else {
        const res = await api.post("/master/form-tab", { kegiatanId, label });
        setEditItemId(null);
        setSelectedSectionId(null);
        setActiveTabKey(res.data.key);
      }
      tutupTambah();
      bump();
    } catch (err: any) {
      toast.error(
        err.response?.data?.message || `Gagal menambah ${tambah.tabId ? "bagian" : "tab"}`,
      );
    } finally {
      setSaving(false);
    }
  };
  const patchSection = (sectionId: string, data: Record<string, unknown>) =>
    simpan(() => api.patch(`/master/form-section/${sectionId}`, data));

  // Sumber bertingkat: kalau field induk yang cocok cuma satu, langsung pakai.
  const indukTunggal = (src: string | null) => {
    const parent = src ? OPTION_SOURCES[src]?.parent : undefined;
    if (!parent || parent === "kegiatan") return null;
    const calon = templateTabs.flatMap((t) =>
      t.sections.flatMap((s) => s.items.filter((i) => sumberField(i) === parent)),
    );
    return calon.length === 1 ? calon[0].key : null;
  };
  const submitAddItem = async () => {
    if (!fieldDialog || !newItemLabel.trim()) return;
    const { sectionId, parent } = fieldDialog;
    const pilihan = newItemType === "DROPDOWN" || newItemType === "CHECKBOX";
    setSaving(true);
    setSaveState("saving");
    try {
      const res = await api.post("/master/form-item", {
        sectionId,
        key:
          newItemLabel.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
          "field",
        label: newItemLabel.trim(),
        fieldType: newItemType,
        optionSource: pilihan ? newItemSource : null,
        optionParentKey: pilihan ? indukTunggal(newItemSource) : null,
        ...(newItemType === "RASIO"
          ? {
              rasio: { pembilang: "A", penyebut: "B", operator: "<", satuan: "miliar" },
              thresholdValue: 0,
            }
          : {}),
        ...(newItemType === "INDIKATOR"
          ? { width: "FULL", indikator: { satuan: "Unit", kategori: [], gabung: "JUMLAH" } }
          : {}),
        required: newItemRequired,
        // Kolom tambahan: muncul hanya saat pilihan induknya dipilih.
        conditionItemId: parent?.item.key,
        conditionValue: parent ? JSON.stringify([parent.value]) : undefined,
      });
      setFieldDialog(null);
      setEditItemId(res.data.id);
      setSaveState("saved");
      bump();
    } catch (err: any) {
      setSaveState("error");
      toast.error(err.response?.data?.message || "Gagal menambah isian");
    } finally {
      setSaving(false);
    }
  };
  const patchItem = (itemId: string, data: Record<string, unknown>) =>
    simpan(() => api.patch(`/master/form-item/${itemId}`, data));

  const submitAddOption = async (itemId: string) => {
    const label = (newOptionLabel[itemId] || "").trim();
    if (!label) return;
    try {
      await api.post("/master/form-item-option", {
        itemId,
        value: label,
        label,
      });
      setNewOptionLabel((prev) => ({ ...prev, [itemId]: "" }));
      bump();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal menambah opsi");
    }
  };
  const patchOption = (optionId: string, data: Record<string, unknown>) =>
    simpan(() => api.patch(`/master/form-item-option/${optionId}`, data));

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const path = {
        tab: "form-tab",
        section: "form-section",
        item: "form-item",
        option: "form-item-option",
      }[deleteTarget.type];
      await api.delete(`/master/${path}/${deleteTarget.id}`);
      if (deleteTarget.type === "item" && deleteTarget.id === editItemId)
        setEditItemId(null);
      toast.success("Berhasil dihapus");
      setDeleteTarget(null);
      bump();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal menghapus");
    } finally {
      setSaving(false);
    }
  };

  const doClone = async () => {
    if (!cloneSource) return;
    setCloning(true);
    try {
      await api.post(
        `/master/form-template/${kegiatanId}/clone-from/${cloneSource}`,
      );
      toast.success("Template berhasil disalin");
      setCloneOpen(false);
      bump();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal menyalin template");
    } finally {
      setCloning(false);
    }
  };


  // Nama tab sudah tampil di strip tab; pengaturan tab ada di panel kanan
  // (tampil saat tidak ada field dipilih). Di sini cuma tanda tab tersembunyi.
  const renderAdminTabHeader: ProyekFormAdminHandlers["tabHeader"] = (tab) =>
    tab.isActive === false ? (
      <p className="mb-4 rounded-lg bg-warn/12 px-4 py-2.5 text-sm text-warn-ink">
        Tab ini sedang disembunyikan dari form.
      </p>
    ) : !tab.sections.some((s) => s.items.length) ? (
      <p className="mb-4 rounded-lg bg-muted px-4 py-2.5 text-sm text-muted-foreground">
        Tab ini baru tampil di form setelah ada isiannya.
      </p>
    ) : null;

  // ===== Sumber pilihan (manual / tabel master) — lihat lib/option-sources =====
  // Simpan skor 1 pilihan. Opsi utk baris master dibuat saat skornya pertama
  // kali diisi (value = nilai yang disimpan field).
  const saveOptionScore = async (
    item: FormItemNode,
    row: { value: string; label: string },
    opt: FormItemNode["options"][number] | undefined,
    v: number | null,
  ) => {
    if (opt) {
      if (v !== opt.score) patchOption(opt.id, { score: v });
      return;
    }
    if (v == null) return;
    try {
      await api.post("/master/form-item-option", {
        itemId: item.id,
        value: row.value,
        label: row.label,
        score: v,
      });
      bump();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal menyimpan bobot");
    }
  };

  // Bobot terpakai 1 tab (lib/form-score maksTab) — opsional dengan satu
  // bobot field/pilihan diganti, utk cek batas SEBELUM disimpan.
  type UbahBobot = { itemId: string; value?: string };
  const bobotTerpakai = (tab: FormTabNode, ubah?: UbahBobot & { score: number }) =>
    maksTab(
      tab.sections
        .filter((sec) => sec.isActive !== false)
        .flatMap((sec) => {
          const keys = new Set(sec.items.map((i) => i.key));
          // Bagian bersyarat: field akarnya ikut syarat bagian, jadi set
          // kategori alternatif tidak dijumlah dua kali.
          return sec.items.map((i) =>
            sec.conditionItemId && (!i.conditionItemId || !keys.has(i.conditionItemId))
              ? { ...i, conditionItemId: sec.conditionItemId, conditionValue: sec.conditionValue }
              : i,
          );
        })
        .map((i) => {
          if (!ubah || i.id !== ubah.itemId) return i;
          if (ubah.value == null) return { ...i, score: ubah.score };
          const ada = i.options.some((o) => o.value === ubah.value);
          return {
            ...i,
            options: ada
              ? i.options.map((o) =>
                  o.value === ubah.value ? { ...o, score: ubah.score } : o,
                )
              : [...i.options, { id: "", label: "", value: ubah.value, score: ubah.score, isActive: true }],
          };
        }),
    );
  // Bobot yang sedang DIKETIK (belum disimpan) — progress & info di panel
  // ikut berubah tiap ketukan. bad = bukan angka >= 0.
  const [draftBobot, setDraftBobot] = useState<
    (UbahBobot & { score: number; label: string; bad?: boolean }) | null
  >(null);
  useEffect(() => setDraftBobot(null), [editItemId, activeTabKey]);
  const parseBobot = (teks: string) => {
    const t = teks.trim().replace(",", ".");
    if (!t) return { v: null as number | null, bad: false };
    const v = Number(t);
    return { v, bad: Number.isNaN(v) || v < 0 };
  };
  const lewatBatas = (tab: FormTabNode, ubah: UbahBobot & { score: number }) =>
    tab.bobot != null && bobotTerpakai(tab, ubah) > tab.bobot * 100 + 0.005;

  const scoreInput = (
    defaultValue: number | null | undefined,
    onSave: (v: number | null) => void,
    cek: { tab: FormTabNode; label: string } & UbahBobot,
  ) => {
    const dariSini =
      draftBobot?.itemId === cek.itemId && draftBobot.value === cek.value;
    const merah =
      dariSini && (draftBobot!.bad || lewatBatas(cek.tab, draftBobot!));
    return (
      <span className="flex shrink-0 items-center gap-1">
      <Input
        type="text"
        inputMode="decimal"
        placeholder="bobot"
        aria-invalid={merah || undefined}
        className={cn(
          "h-7 w-16 text-right text-[11px] shrink-0",
          merah && "border-destructive text-destructive focus-visible:ring-destructive/30",
        )}
        defaultValue={defaultValue != null ? fmtSkor(defaultValue) : ""}
        onChange={(e) => {
          const { v, bad } = parseBobot(e.target.value);
          setDraftBobot({ itemId: cek.itemId, value: cek.value, label: cek.label, score: v ?? 0, bad });
        }}
        onBlur={(e) => {
          const { v, bad } = parseBobot(e.target.value);
          // Lewat batas / bukan angka: tidak disimpan, tetap merah (info di
          // bawah progress) sampai diperbaiki.
          if (bad || (v != null && lewatBatas(cek.tab, { ...cek, score: v }))) return;
          setDraftBobot(null);
          onSave(v);
        }}
      />
      <span className="text-[11px] text-muted-foreground">%</span>
      </span>
    );
  };

  // Daftar pilihan sumber bertingkat (RO, Komponen, Satuan RO, ...) di
  // panel — hanya dilihat, seperti daftar Balai. RO ikut kegiatan terpilih;
  // sumber lain dikelompokkan per baris induknya (bisa dibuka/tutup).
  const [grupTerbuka, setGrupTerbuka] = useState<Set<string>>(new Set());
  const NAMA_SUMBER: Record<string, string> = {
    ro: "RO",
    komponen: "Komponen",
    indikatorRo: "Indikator RO",
    satuanRo: "Satuan",
    satuanKomponen: "Satuan",
    satuanIro: "Satuan",
  };
  const barisSumber = (src: string, induk?: string): SourceRow[] => {
    const def = OPTION_SOURCES[src];
    const data = sourceData[src] ?? [];
    if (!def?.rowsBy) return [];
    if (def.parent === "kegiatan") return def.rowsBy(data, kegiatanId);
    return induk ? def.rowsBy(data, induk) : [];
  };
  const barisInduk = (src: string): SourceRow[] => {
    const parent = OPTION_SOURCES[src]?.parent;
    if (!parent || parent === "kegiatan") return [];
    const atas = OPTION_SOURCES[parent]?.parent;
    return atas === "kegiatan"
      ? barisSumber(parent)
      : barisInduk(parent).flatMap((r) => barisSumber(parent, r.value));
  };
  const kotakBaris = (label: string) => {
    // Label RO: "7691 · CBG · 003  Nama" -> kode di atas, nama di bawah.
    const [kode, ...nama] = label.split("  ");
    return nama.length ? (
      <>
        <span className="block font-mono text-[11px] text-muted-foreground">{kode}</span>
        <span className="block">{nama.join("  ")}</span>
      </>
    ) : (
      label
    );
  };
  const renderDaftarSumber = (src: string | undefined) => {
    const def = src ? OPTION_SOURCES[src] : undefined;
    if (!src || !def?.rowsBy) return null;
    if (def.parent === "kegiatan") {
      const baris = barisSumber(src);
      return (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">{baris.length} pilihan</p>
          <div className="max-h-96 space-y-1.5 overflow-y-auto">
            {baris.map((r) => (
              <div key={r.value} className="rounded-md border px-2.5 py-1.5 text-xs">
                {kotakBaris(r.label)}
              </div>
            ))}
          </div>
        </div>
      );
    }
    const induk = barisInduk(src).map((r) => ({ ...r, anak: barisSumber(src, r.value) }));
    const namaInduk = NAMA_SUMBER[def.parent!] ?? def.parent;
    const terisi = induk.filter((r) => r.anak.length).length;
    return (
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">
          {NAMA_SUMBER[src] ?? def.label} per {namaInduk} · {terisi} dari {induk.length}{" "}
          {namaInduk} sudah terisi
        </p>
        <div className="max-h-96 space-y-1.5 overflow-y-auto">
          {induk.map((r) => {
            const k = `${src}:${r.value}`;
            const buka = grupTerbuka.has(k);
            return (
              <div key={r.value} className="rounded-md border text-xs">
                <button
                  type="button"
                  aria-expanded={buka}
                  disabled={!r.anak.length}
                  onClick={() =>
                    setGrupTerbuka((prev) => {
                      const next = new Set(prev);
                      if (next.has(k)) next.delete(k);
                      else next.add(k);
                      return next;
                    })
                  }
                  className="flex w-full items-start gap-1.5 px-2.5 py-1.5 text-left disabled:cursor-default"
                >
                  {buka ? (
                    <ChevronDown size={13} className="mt-0.5 shrink-0" />
                  ) : (
                    <ChevronRight size={13} className="mt-0.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 flex-1">{kotakBaris(r.label)}</span>
                  <span
                    className={cn(
                      "shrink-0 text-[11px]",
                      r.anak.length ? "text-muted-foreground" : "text-warn-ink",
                    )}
                  >
                    {r.anak.length || "belum ada"}
                  </span>
                </button>
                {buka && (
                  <ul className="space-y-1 border-t px-2.5 py-1.5 pl-7 text-muted-foreground">
                    {r.anak.map((a) => (
                      <li key={a.value}>{a.label}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  /** Tab yang hasilnya dijumlah ke skor evaluasi, untuk panel tab Evaluasi. */
  const tabDinilai = templateTabs
    .filter((t) => t.isActive !== false && t.bobot != null)
    .map((t) => t.label);

  // Strip bobot tab yang MENEMPEL di atas panel kanan (sticky) — terpakai /
  // bobot tab, termasuk bobot yang sedang diketik (draftBobot). Merah +
  // angka lebihnya kalau lewat batas. `total` = ikut tampilkan jumlah bobot
  // semua tab yang dinilai (panel Atur tab).
  const stripBobot = (tab: FormTabNode, total = false) => {
    if (!tampilSkor || tab.bobot == null) return null;
    const batas = tab.bobot * 100;
    const draft = draftBobot && !draftBobot.bad ? draftBobot : undefined;
    // Indikator memakai seluruh sisa bobot tab (dibagi rata per kelompok).
    const adaIndikator = tab.sections.some(
      (s) => s.isActive !== false && s.items.some((i) => i.isActive !== false && i.fieldType === "INDIKATOR"),
    );
    const terpakai = bobotTerpakai(tab, draft);
    const pakai = adaIndikator ? Math.max(terpakai, batas) : terpakai;
    const lebih = pakai > batas + 0.005;
    const salahKetik = !!draftBobot?.bad;
    const merah = lebih || salahKetik;
    const semua = templateTabs
      .filter((t) => t.isActive !== false && t.bobot != null)
      .reduce((n, t) => n + t.bobot! * 100, 0);
    const selisih = semua - 100;
    return (
      <div
        className={cn(
          "sticky top-0 z-10 -mx-5 space-y-1.5 border-b px-5 py-3 xl:-top-5",
          merah ? "border-destructive/30 bg-destructive/10" : "bg-white",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={cn("text-sm font-semibold", merah && "text-destructive")}>
            Bobot {tab.label}
          </span>
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
              lebih ? "bg-destructive text-white" : "bg-primary/10 text-primary",
            )}
          >
            {fmtSkor(pakai)} / {fmtSkor(batas)}
          </span>
        </div>
        <div className={cn("h-2 overflow-hidden rounded-full", merah ? "bg-white" : "bg-muted")}>
          <div
            className={cn("grafik-lebar h-full rounded-full", lebih ? "bg-destructive" : "bg-primary")}
            style={{ width: `${batas > 0 ? Math.min(100, (pakai / batas) * 100) : 0}%` }}
          />
        </div>
        <p
          aria-live="polite"
          className={cn("text-[11px]", merah ? "font-semibold text-destructive" : "text-muted-foreground")}
        >
          {salahKetik
            ? "Bobot harus angka 0 atau lebih"
            : lebih
              ? `${draft && lewatBatas(tab, draft) ? `${draft.label} melebihi` : "Melebihi"} ${fmtSkor(pakai - batas)} bobot`
              : adaIndikator
                ? `Dibagi rata per bagian indikator yang punya pengembangan${terpakai > 0 ? ` (${fmtSkor(batas - terpakai)})` : ""}`
                : `Sisa ${fmtSkor(batas - pakai)} bobot`}
        </p>
        {total && (
          <div className="space-y-0.5 border-t pt-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Total bobot semua tab</span>
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  Math.abs(selisih) > 0.005 && "text-destructive",
                )}
              >
                {fmtSkor(semua)} / 100
              </span>
            </div>
            {Math.abs(selisih) > 0.005 && (
              <p className="text-[11px] text-destructive">
                {selisih > 0
                  ? `Lebih ${fmtSkor(selisih)} dari 100. Kurangi bobot tab lain.`
                  : `Kurang ${fmtSkor(-selisih)} dari 100.`}
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  // Select "Sumber pilihan": field bawaan terkunci ke master aslinya (kolom
  // FK di tabel Proyek); field custom bebas Manual / master mana pun.
  const sourceSelect = (
    value: string | null | undefined,
    onChange: (v: string | null) => void,
    locked: boolean,
  ) => (
    <Select
      value={value ?? MANUAL}
      onValueChange={(v) => onChange(v === MANUAL ? null : v)}
      disabled={locked}
    >
      <SelectTrigger className="h-8 text-xs bg-white">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={MANUAL}>Manual (ketik pilihan sendiri)</SelectItem>
        {Object.entries(OPTION_SOURCES).map(([k, d]) => (
          <SelectItem key={k} value={k}>
            Master: {d.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  // Teks kecil di dalam isian (mis. PN/PP/KP, "Tulis keterangan") — kosong =
  // teks bawaan.
  const renderSubLabels = (item: FormItemNode) => {
    const defaults = teksBagian(item);
    if (!Object.keys(defaults).length) return null;
    return (
      <div className="space-y-1">
        <Label className="text-xs">Teks kecil di dalam isian</Label>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(defaults).map(([part, def]) => (
            <Input
              key={part}
              className="h-8 text-xs"
              aria-label={def}
              placeholder={def}
              defaultValue={item.subLabels?.[part] ?? ""}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v === (item.subLabels?.[part] ?? "")) return;
                const next = { ...(item.subLabels ?? {}) };
                if (v) next[part] = v;
                else delete next[part];
                patchItem(item.id, { subLabels: next });
              }}
            />
          ))}
        </div>
      </div>
    );
  };

  // ===== "Tampil jika" — field muncul hanya kalau field pemicu bernilai
  // salah satu pilihan yang dicentang (lihat lib/form-condition.ts). =====
  const pilihanItem = (it: FormItemNode): { value: string; label: string }[] => {
    const defSumber = it.optionSource ? OPTION_SOURCES[it.optionSource] : undefined;
    if (defSumber?.rowsBy && defSumber.parent === "kegiatan")
      return defSumber.rowsBy(sourceData[it.optionSource!] ?? [], kegiatanId);
    if (it.optionSource)
      return sourceRowsFor(it.key, it.optionSource, sourceData[it.optionSource] ?? []);
    if (it.options.length)
      return it.options
        .filter((o) => o.isActive !== false)
        .map((o) => ({ value: o.value, label: o.label }));
    if (it.fieldType === "CHECKBOX") return [{ value: "true", label: "Dicentang" }];
    return [];
  };


  // ===== Panel kanan: pengaturan 1 field terpilih (klik kartu di kiri) =====
  const lokasiItem = (id: string | null) => {
    if (!id) return null;
    for (const tab of templateTabs)
      for (const section of tab.sections) {
        const item = section.items.find((i) => i.id === id);
        if (item) return { tab, section, item };
      }
    return null;
  };
  // Kolom tambahan = field di section yang sama yang muncul dari pilihan
  // field ini (conditionItemId = key field ini).
  const kolomTambahanDari = (
    section: FormTabNode["sections"][number],
    item: FormItemNode,
  ) => section.items.filter((c) => c.conditionItemId === item.key);
  const indukDari = (
    section: FormTabNode["sections"][number],
    item: FormItemNode,
  ) =>
    item.conditionItemId
      ? (section.items.find((p) => p.key === item.conditionItemId) ?? null)
      : null;
  const jumlahTurunan = (
    section: FormTabNode["sections"][number],
    item: FormItemNode,
  ): number =>
    kolomTambahanDari(section, item).reduce(
      (n, c) => n + 1 + jumlahTurunan(section, c),
      0,
    );


  const labelSkor = (item: FormItemNode) =>
    item.fieldType === "UPLOAD"
      ? "Bobot kalau file diunggah"
      : item.fieldType === "CHECKBOX"
        ? "Bobot kalau dicentang"
        : "Bobot kalau diisi";

  const bukaTambahField = (
    sectionId: string,
    tabKey: string,
    parent?: { item: FormItemNode; value: string; label: string },
  ) => {
    setNewItemLabel("");
    setNewItemType("TEXT");
    setNewItemSource(null);
    setNewItemRequired(false);
    setFieldDialog({ sectionId, tabKey, parent });
  };

  // ===== Panel kanan saat belum ada field dipilih: atur tab / bagian =====
  const pilihField = (id: string) => {
    setSelectedSectionId(null);
    setEditItemId(id);
  };

  const pindahUrutan = (
    list: { id: string }[],
    id: string,
    arah: -1 | 1,
    endpoint: "form-tab" | "form-section" | "form-item" | "form-item-option",
  ) => {
    const i = list.findIndex((x) => x.id === id);
    const j = i + arah;
    if (i < 0 || j < 0 || j >= list.length) return;
    const baru = arrayMove(list, i, j);
    simpan(
      () =>
        Promise.all(
          baru.map((x, idx) => api.patch(`/master/${endpoint}/${x.id}`, { order: idx })),
        ),
      "Gagal menyimpan urutan",
    );
  };

  /** Saklar "Tampil di form"; terkunci kalau berisi isian yang selalu wajib. */
  const barisTampil = (tampil: boolean, terkunci: boolean, onChange: (v: boolean) => void) => (
    <div className="flex items-center justify-between gap-3">
      <Label className="flex-col items-start gap-0.5 text-sm font-normal">
        Tampil di form
        {terkunci && (
          <span className="block text-[11px] text-muted-foreground">
            Berisi isian yang selalu wajib, jadi tidak bisa disembunyikan
          </span>
        )}
      </Label>
      <Switch
        label="Tampil di form"
        checked={tampil}
        disabled={terkunci && tampil}
        onChange={onChange}
      />
    </div>
  );

  /** Skor evaluasi tampil atau tidak, untuk seluruh form kegiatan ini. */
  const saklarSkor = () => (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-3">
        <Label className="text-sm font-normal">Tampilkan skor</Label>
        <Switch
          label="Tampilkan skor"
          checked={tampilSkor}
          onChange={(v) =>
            simpan(() => api.patch(`/master/form-template/${kegiatanId}`, { tampilSkor: v }))
          }
        />
      </div>
      <p className="text-[11px] text-muted-foreground">
        {!tampilSkor
          ? "Skor belum terlihat di form, detail proyek, Pemeriksaan, dan export. Bobot yang sudah diisi tetap tersimpan."
          : tabDinilai.length
            ? `Dijumlah dari tab ${tabDinilai.join(", ")}.`
            : "Belum ada tab yang dinilai. Nyalakan \"Tab ini dinilai\" di tab yang ingin dihitung."}
      </p>
    </div>
  );

  const tombolUrutan = (onNaik: (() => void) | null, onTurun: (() => void) | null) => (
    <div className="flex items-center justify-between gap-3">
      <Label className="text-sm font-normal">Urutan</Label>
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!onNaik} onClick={onNaik ?? undefined}>
          ↑ Naik
        </Button>
        <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!onTurun} onClick={onTurun ?? undefined}>
          ↓ Turun
        </Button>
      </div>
    </div>
  );

  const renderTabPanel = () => {
    const tab = tabKanvas;
    if (!tab) return <p className="text-sm text-muted-foreground">Pilih tab di kiri.</p>;
    const idx = templateTabs.indexOf(tab);
    const wajibTetap = tab.sections.some(
      (s) => !s.perPaket && s.items.some((i) => ALWAYS_REQUIRED_BAKU_KEYS.has(i.key)),
    );
    return (
      <div className="space-y-5">
        <div className="space-y-1">
          <p className="text-base font-bold">Atur tab</p>
          <p className="text-xs text-muted-foreground">
            Klik isian di kiri untuk mengatur isiannya.
          </p>
        </div>
        {stripBobot(tab, true)}
        <div className="space-y-1.5">
          <Label htmlFor="panel-nama-tab" className="text-xs">Nama tab</Label>
          <Input
            id="panel-nama-tab"
            key={`${tab.id}-label`}
            className="h-9 text-sm"
            defaultValue={tab.label}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== tab.label &&
              patchTab(tab.id, { label: e.target.value.trim() })
            }
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="panel-desk-tab" className="text-xs">Keterangan di bawah judul tab</Label>
          <Textarea
            id="panel-desk-tab"
            key={`${tab.id}-desc`}
            className="min-h-[64px] text-sm"
            placeholder="Boleh dikosongkan"
            defaultValue={tab.description ?? ""}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== (tab.description ?? ""))
                patchTab(tab.id, { description: v || null });
            }}
          />
        </div>
        {tab.key === "evaluasi" && saklarSkor()}
        {/* Evaluasi = hasil penilaian, tidak bisa dinilai. Pemaketan menunggu
            aturan nilai per paket (lihat memori tab-tanpa-bobot). */}
        {tampilSkor && tab.key !== "evaluasi" && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-sm font-normal">Tab ini dinilai</Label>
              <Switch
                checked={tab.bobot != null}
                disabled={tab.key === "pemaketan"}
                onChange={(v) => patchTab(tab.id, { bobot: v ? 0 : null })}
                label="Masukkan/keluarkan tab ini dari skor evaluasi"
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {tab.key === "pemaketan"
                ? "Bisa dinyalakan setelah aturan penilaian paket ditentukan."
                : tab.bobot == null
                  ? "Tidak masuk skor evaluasi. Bobot isian yang sudah diatur tetap tersimpan."
                  : "Masuk skor evaluasi sesuai bobot di bawah."}
            </p>
          </div>
        )}
        {tampilSkor && tab.bobot != null && (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="panel-bobot-tab" className="text-sm font-normal">
              Bobot maksimal tab
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="panel-bobot-tab"
                key={`${tab.id}-bobot`}
                type="number"
                min={0}
                max={100}
                className="h-8 w-16 text-right text-sm"
                defaultValue={+(tab.bobot * 100).toFixed(2)}
                onBlur={(e) => {
                  const pct = Number(e.target.value);
                  const v = Math.max(0, Math.min(100, pct)) / 100;
                  if (v !== tab.bobot) patchTab(tab.id, { bobot: v });
                }}
              />
              <span className="text-sm text-muted-foreground">%</span>
            </div>
          </div>
        )}
        {barisTampil(tab.isActive !== false, wajibTetap, (v) => patchTab(tab.id, { isActive: v }))}
        {tombolUrutan(
          idx > 0 ? () => pindahUrutan(templateTabs, tab.id, -1, "form-tab") : null,
          idx < templateTabs.length - 1
            ? () => pindahUrutan(templateTabs, tab.id, 1, "form-tab")
            : null,
        )}
        {tab.key === "pemaketan" && (
          <p className="rounded-md bg-muted/60 p-2.5 text-xs text-muted-foreground">
            Bagian &quot;Sekali per proyek&quot; tampil di tab ini. Bagian &quot;Per paket&quot;
            tampil saat pengisi membuka satu paket.
          </p>
        )}
        <Button variant="outline" className="w-full" onClick={() => setTambah({ tabId: tab.id })}>
          <Plus size={14} className="mr-1.5" /> Tambah bagian
        </Button>
        {/* Tab buatan admin (awalan "tab-", dijaga juga di server). */}
        {tab.key.startsWith("tab-") && (
          <Button
            variant="outline"
            className="w-full border-destructive/40 text-destructive hover:bg-destructive/5"
            onClick={() => setDeleteTarget({ type: "tab", id: tab.id, label: tab.label })}
          >
            <Trash2 size={14} className="mr-1.5" /> Hapus tab
          </Button>
        )}
      </div>
    );
  };

  const renderSectionPanel = (sectionId: string) => {
    const tab = templateTabs.find((t) => t.sections.some((s) => s.id === sectionId));
    const section = tab?.sections.find((s) => s.id === sectionId);
    if (!tab || !section) return renderTabPanel();
    const idx = tab.sections.findIndex((s) => s.id === sectionId);
    return (
      <div className="space-y-5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-bold">Atur bagian</p>
            <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 shrink-0 text-muted-foreground"
            title="Tutup"
            aria-label="Tutup pengaturan"
            onClick={() => {
              setEditItemId(null);
              setSelectedSectionId(null);
            }}
          >
            <X size={16} />
          </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Bagian = kelompok isian dengan judul kecil di dalam satu tab.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="panel-nama-bagian" className="text-xs">Nama bagian</Label>
          <Input
            id="panel-nama-bagian"
            key={`${section.id}-label`}
            className="h-9 text-sm"
            defaultValue={section.label}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== section.label &&
              patchSection(section.id, { label: e.target.value.trim() })
            }
          />
        </div>
        {barisTampil(
          section.isActive !== false,
          section.items.some((i) => ALWAYS_REQUIRED_BAKU_KEYS.has(i.key)),
          (v) => patchSection(section.id, { isActive: v }),
        )}
        {tab.key === "pemaketan" &&
          (() => {
            // Bagian berisi field inti tidak bisa ganti jenis (field intinya
            // khusus per proyek / per paket).
            const adaInti = section.items.some((i) => PEMAKETAN_INTI_KEYS.has(i.key));
            return (
              <div className="space-y-1.5">
                <Label className="text-xs">Diisi</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    [false, "Sekali per proyek"],
                    [true, "Per paket"],
                  ].map(([v, l]) => (
                    <Button
                      key={String(v)}
                      type="button"
                      size="sm"
                      variant={!!section.perPaket === v ? "default" : "outline"}
                      disabled={adaInti}
                      onClick={() => patchSection(section.id, { perPaket: v })}
                    >
                      {l as string}
                    </Button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {adaInti
                    ? "Berisi isian bawaan, jadi jenisnya tetap."
                    : "Per paket = tampil saat pengisi membuka satu paket."}
                </p>
              </div>
            );
          })()}
        {/* Indikator punya pilihan kategorinya sendiri di tiap field. */}
        {(tab.key === "valuasi" || tab.key === "kinerja") &&
          !section.items.some((i) => i.fieldType === "INDIKATOR") &&
          (() => {
            // Bagian Valuasi/Kinerja bisa khusus kategori paket tertentu.
            // Tampil kalau minimal satu paket memakai kategori yang dicentang.
            const kategori = templateTabs
              .flatMap((t) => t.sections.flatMap((sec) => sec.items))
              .find((i) => i.key === "paketKategori");
            const dipilih =
              section.conditionItemId === "paketKategori"
                ? nilaiKondisi(section.conditionValue)
                : [];
            return (
              <div className="space-y-2 border-t pt-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold">Berlaku untuk kategori paket</p>
                  <p className="text-[11px] text-muted-foreground">
                    Muncul kalau ada paket berkategori ini. Tidak dicentang = selalu muncul.
                    Daftar kategori diatur di Master Data › Kategori Paket.
                  </p>
                </div>
                {!kategori ? (
                  <p className="text-[11px] text-warn-ink">
                    Belum ada isian Kategori Paket di tab Pemaketan.
                  </p>
                ) : (
                  pilihanItem(kategori).map((o) => (
                    <label key={o.value} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={dipilih.includes(o.value)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...dipilih, o.value]
                            : dipilih.filter((x) => x !== o.value);
                          patchSection(section.id, {
                            conditionItemId: next.length ? "paketKategori" : null,
                            conditionValue: next.length ? JSON.stringify(next) : null,
                          });
                        }}
                      />
                      {o.label}
                    </label>
                  ))
                )}
              </div>
            );
          })()}
        {tombolUrutan(
          idx > 0 ? () => pindahUrutan(tab.sections, section.id, -1, "form-section") : null,
          idx < tab.sections.length - 1
            ? () => pindahUrutan(tab.sections, section.id, 1, "form-section")
            : null,
        )}
        {section.items.some((i) => BAKU_ITEM_KEYS.has(i.key)) ? (
          <p className="text-[11px] text-muted-foreground">
            Bagian ini berisi isian bawaan, jadi hanya bisa disembunyikan, tidak bisa dihapus.
          </p>
        ) : (
          <Button
            variant="outline"
            className="w-full border-destructive/40 text-destructive hover:bg-destructive/5"
            onClick={() =>
              setDeleteTarget({ type: "section", id: section.id, label: section.label })
            }
          >
            <Trash2 size={14} className="mr-1.5" /> Hapus bagian
          </Button>
        )}
      </div>
    );
  };

  // Teks syarat bagian utk kanvas: "Kategori Proyek = Pembangunan jaringan".
  const syaratBagian = (section: FormTabNode["sections"][number]) => {
    const pemicu = templateTabs
      .flatMap((t) => t.sections.flatMap((s) => s.items))
      .find((i) => i.key === section.conditionItemId);
    const nilai = nilaiKondisi(section.conditionValue).map(
      (v) => (pemicu ? pilihanItem(pemicu).find((o) => o.value === v)?.label : null) ?? v,
    );
    return nilai.join(" / ") || "(belum dipilih)";
  };

  const renderPanel = () => {
    const loc = lokasiItem(editItemId);
    if (!loc)
      return selectedSectionId ? renderSectionPanel(selectedSectionId) : renderTabPanel();
    const { tab, section, item } = loc;
    const isBaku = BAKU_ITEM_KEYS.has(item.key);
    const wajibTetap = ALWAYS_REQUIRED_BAKU_KEYS.has(item.key);
    const induk = indukDari(section, item);
    const berskor = tampilSkor && tab.bobot != null;
    const isEnum = ENUM_ITEM_KEYS.has(item.key);
    const tipePilihan = item.fieldType === "DROPDOWN" || item.fieldType === "CHECKBOX";
    const punyaPilihan = isEnum || !!item.optionSource || (!isBaku && tipePilihan);
    const k = item.id; // reset input saat ganti field

    const masterRows = item.optionSource
      ? sourceRowsFor(item.key, item.optionSource, sourceData[item.optionSource] ?? [])
      : [];
    const masterValues = new Set(masterRows.map((r) => r.value));
    const rows = item.optionSource
      ? [
          ...masterRows.map((r) => ({
            ...r,
            opt: item.options.find((o) => o.value === r.value),
            stale: false,
          })),
          ...item.options
            .filter((o) => !masterValues.has(o.value))
            .map((o) => ({ value: o.value, label: o.label, opt: o, stale: true })),
        ]
      : item.options.map((o) => ({ value: o.value, label: o.label, opt: o, stale: false }));
    const labelBisaDiubah = !item.optionSource;
    const manual = !item.optionSource && !isEnum;
    const sumberDef = item.optionSource ? OPTION_SOURCES[item.optionSource] : undefined;
    const editorKey = item.optionSource ? (sumberDef?.editor ?? item.optionSource) : undefined;
    const Editor = editorKey ? SOURCE_EDITORS[editorKey] : undefined;
    // Sumber bertingkat: kandidat field induk = field lain (tab mana pun)
    // yang sumbernya cocok dengan induk sumber ini.
    const calonInduk = (src: string | null) => {
      const parent = src ? OPTION_SOURCES[src]?.parent : undefined;
      if (!parent || parent === "kegiatan") return [];
      return templateTabs.flatMap((t) =>
        t.sections.flatMap((s) =>
          s.items
            .filter((i) => i.id !== item.id && sumberField(i) === parent)
            .map((i) => ({ key: i.key, label: `${i.label} · ${t.label}` })),
        ),
      );
    };
    const indukList = calonInduk(item.optionSource ?? null);
    const butuhInduk = !!sumberDef?.parent && sumberDef.parent !== "kegiatan";
    const anak = kolomTambahanDari(section, item);
    // Centang tunggal (ya/tidak, tanpa daftar pilihan) — mis. kriteria
    // Kinerja, FKB/FKW/MPA: bobot di field itu sendiri & kolom tambahannya
    // muncul saat dicentang (conditionValue "true").
    const centangTunggal = item.fieldType === "CHECKBOX" && !centangBanyak(item);
    const kolomCentang = anak.filter((c) => nilaiKondisi(c.conditionValue).includes("true"));

    return (
      <div className="space-y-5">
        <div className="space-y-1">
          {induk && (
            <button
              type="button"
              onClick={() => pilihField(induk.id)}
              className="text-xs font-medium text-primary hover:underline"
            >
              ← Kembali ke &quot;{induk.label}&quot;
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-bold">Atur isian</p>
            <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 shrink-0 text-muted-foreground"
            title="Tutup"
            aria-label="Tutup pengaturan"
            onClick={() => {
              setEditItemId(null);
              setSelectedSectionId(null);
            }}
          >
            <X size={16} />
          </Button>
          </div>
        </div>
        {stripBobot(tab)}

        {/* Dasar */}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="panel-nama-field" className="text-xs">Nama isian</Label>
            <Input
              id="panel-nama-field"
              key={`${k}-label`}
              className="h-9 text-sm"
              defaultValue={item.label}
              onBlur={(e) =>
                e.target.value.trim() &&
                e.target.value !== item.label &&
                patchItem(item.id, { label: e.target.value.trim() })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Jenis isian</Label>
            <Select
              value={item.fieldType}
              disabled={isBaku || item.fieldType === "RASIO" || item.fieldType === "INDIKATOR"}
              onValueChange={(v) =>
                patchItem(item.id, {
                  fieldType: v,
                  ...(v !== "DROPDOWN" && v !== "CHECKBOX" ? { optionSource: null } : {}),
                })
              }
            >
              <SelectTrigger className="h-9 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FIELD_TYPE_OPTIONS.filter(
                  (ft) =>
                    (tab.key !== "pemaketan" || ft !== "UPLOAD") &&
                    (ft !== "RASIO" || item.fieldType === "RASIO") &&
                    (ft !== "INDIKATOR" || item.fieldType === "INDIKATOR"),
                ).map((ft) => (
                  <SelectItem key={ft} value={ft}>
                    {FIELD_TYPE_LABEL[ft]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!["RASIO", "INDIKATOR"].includes(item.fieldType) && (
            <div className="space-y-1.5">
              <Label htmlFor="panel-petunjuk" className="text-xs">Petunjuk</Label>
              <Input
                id="panel-petunjuk"
                key={`${k}-petunjuk`}
                className="h-9 text-sm"
                placeholder={
                  item.key === "skorEvaluasi"
                    ? "Menyusul"
                    : petunjukDiBawah(item)
                      ? "Boleh dikosongkan"
                      : item.fieldType === "DROPDOWN"
                        ? petunjukPilih({ label: item.label })
                        : item.fieldType === "UPLOAD"
                          ? "Klik untuk unggah dokumen"
                          : "Contoh isian, boleh dikosongkan"
                }
                defaultValue={item.petunjuk ?? ""}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v !== (item.petunjuk ?? "")) patchItem(item.id, { petunjuk: v || null });
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                {item.key === "skorEvaluasi"
                  ? "Tampil selama skor belum ditampilkan."
                  : petunjukDiBawah(item)
                    ? "Tampil kecil di bawah isian ini."
                    : "Tampil di kotaknya selama belum diisi."}
              </p>
            </div>
          )}
          {item.key === "skorEvaluasi" && saklarSkor()}
          {!hanyaTampil(item) && (
            <div className="flex items-center justify-between gap-3">
              <Label className="flex-col items-start gap-0.5 text-sm font-normal">
                Wajib diisi
                <span className="block text-[11px] text-muted-foreground">
                  Proyek tidak bisa disimpan kalau kosong
                </span>
              </Label>
              {wajibTetap ? (
                <span className="text-xs text-muted-foreground">Selalu wajib</span>
              ) : (
                <Switch
                  label="Wajib diisi"
                  checked={item.required === true}
                  onChange={(v) => patchItem(item.id, { required: v })}
                />
              )}
            </div>
          )}
          {!wajibTetap &&
            (() => {
              // Bagian/tab disembunyikan -> field ikut tersembunyi; saklarnya
              // dikunci supaya tidak tampak "menyala tapi tidak tampil".
              const induKTersembunyi =
                tab.isActive === false
                  ? `tab "${tab.label}"`
                  : section.isActive === false
                    ? `bagian "${section.label}"`
                    : null;
              return (
                <div className="flex items-center justify-between gap-3">
                  <Label className="flex-col items-start gap-0.5 text-sm font-normal">
                    Tampil di form
                    {induKTersembunyi && (
                      <span className="block text-[11px] text-muted-foreground">
                        Ikut tersembunyi karena {induKTersembunyi} disembunyikan
                      </span>
                    )}
                  </Label>
                  <Switch
                    label="Tampil di form"
                    checked={!induKTersembunyi && item.isActive !== false}
                    disabled={!!induKTersembunyi}
                    onChange={(v) => patchItem(item.id, { isActive: v })}
                  />
                </div>
              );
            })()}
          {!induk &&
            (() => {
              // Rasio, indikator & isian paket dihitung/ditampilkan khusus di
              // tabnya, jadi cuma pindah antar bagian di tab itu (server juga
              // menolak). Isian lain bebas ke bagian mana pun yang diisi per proyek.
              const inti = PEMAKETAN_INTI_KEYS.has(item.key);
              const tetapDiTab =
                inti || !!section.perPaket || ["RASIO", "INDIKATOR"].includes(item.fieldType);
              const tujuan = templateTabs
                .filter((t) => t.id === tab.id || !tetapDiTab)
                .map((t) => ({
                  tab: t,
                  bagian: t.sections.filter(
                    (s) =>
                      s.id !== section.id &&
                      (t.id === tab.id ? !inti || !!s.perPaket === !!section.perPaket : !s.perPaket),
                  ),
                }))
                .filter((t) => t.bagian.length);
              if (!tujuan.length) return null;
              return (
                <div className="space-y-1.5">
                  <Label className="text-xs">Letak</Label>
                  <Select
                    value=""
                    onValueChange={(v) => {
                      patchItem(item.id, { sectionId: v });
                      // Kanvas ikut ke tab tujuannya.
                      setActiveTabKey(tujuan.find((t) => t.bagian.some((s) => s.id === v))!.tab.key);
                    }}
                  >
                    <SelectTrigger aria-label="Pindah ke bagian lain" className="h-9 w-full min-w-0 text-sm">
                      <SelectValue placeholder={`${tab.label} › ${section.label}`} />
                    </SelectTrigger>
                    <SelectContent>
                      {tujuan.map((t) => (
                        <SelectGroup key={t.tab.id}>
                          <SelectLabel>{t.tab.label}</SelectLabel>
                          {t.bagian.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.label}
                              {t.tab.key === "pemaketan" && (s.perPaket ? " · per paket" : " · per proyek")}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              );
            })()}
          {!induk &&
            (() => {
              const akar = akarDari(section);
              const i = akar.findIndex((x) => x.id === item.id);
              return tombolUrutan(
                i > 0 ? () => pindahUrutan(akar, item.id, -1, "form-item") : null,
                i < akar.length - 1 ? () => pindahUrutan(akar, item.id, 1, "form-item") : null,
              );
            })()}
        </div>

        {induk && nilaiKondisi(item.conditionValue).length === 0 && (
          <div className="space-y-2 rounded-md bg-warn/12 p-2.5 text-xs text-warn-ink">
            <p>
              Isian ini terhubung ke &quot;{induk.label}&quot; tapi belum ke
              pilihan mana pun, jadi tidak pernah muncul di form.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="h-8 bg-white text-xs"
              onClick={() =>
                patchItem(item.id, { conditionItemId: null, conditionValue: null })
              }
            >
              Jadikan isian biasa (selalu tampil)
            </Button>
          </div>
        )}

        {/* Skor field tanpa pilihan */}
        {berskor &&
          !induk &&
          (!punyaPilihan || centangTunggal) &&
          !wajibTetap &&
          item.fieldType !== "INDIKATOR" &&
          item.thresholdValue == null && (
            <div className="flex items-center justify-between gap-3">
              <Label className="text-sm font-normal">{labelSkor(item)}</Label>
              {scoreInput(
                item.score,
                (v) => {
                  if (v !== item.score) patchItem(item.id, { score: v });
                },
                { tab, itemId: item.id, label: item.label },
              )}
            </div>
          )}
        {centangTunggal && !induk && (
          <div className="space-y-2 border-t pt-4">
            <p className="text-sm font-bold">Kolom tambahan saat dicentang</p>
            {kolomCentang.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => pilihField(c.id)}
                className="block w-full rounded-md bg-primary/10 px-2.5 py-1.5 text-left text-xs text-primary hover:bg-primary/15"
              >
                ↳ {c.label} · {FIELD_TYPE_LABEL[c.fieldType] ?? c.fieldType}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                bukaTambahField(section.id, tab.key, { item, value: "true", label: item.label })
              }
              className="text-xs font-semibold text-primary hover:underline"
            >
              + Kolom tambahan
            </button>
          </div>
        )}

        {item.fieldType === "INDIKATOR" && (() => {
          const cfg = item.indikator ?? {};
          const ubah = (patch: KonfigIndikator) =>
            patchItem(item.id, { indikator: { ...cfg, ...patch } });
          const dipilih = cfg.kategori ?? [];
          const kategori = templateTabs
            .flatMap((t) => t.sections.flatMap((sec) => sec.items))
            .find((i) => i.key === "paketKategori");
          return (
            <div className="space-y-4 border-t pt-4">
              <p className="text-sm font-bold">Aturan indikator</p>
              <div className="space-y-1.5">
                <Label htmlFor="panel-satuan" className="text-xs">Satuan</Label>
                <Input
                  id="panel-satuan"
                  key={`${k}-satuan`}
                  className="h-9 text-sm"
                  defaultValue={cfg.satuan ?? ""}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== cfg.satuan) ubah({ satuan: v });
                  }}
                />
              </div>
              <fieldset className="space-y-2">
                <legend className="mb-1 text-xs font-medium">Diisi paket berkategori</legend>
                <p className="text-[11px] text-muted-foreground">
                  Tidak ada yang dicentang = tidak muncul di paket, diisi di proyek saja.
                </p>
                {(kategori ? pilihanItem(kategori) : []).map((o) => (
                  <label key={o.value} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={dipilih.includes(o.value)}
                      onChange={(e) =>
                        ubah({
                          kategori: e.target.checked
                            ? [...dipilih, o.value]
                            : dipilih.filter((x) => x !== o.value),
                        })
                      }
                    />
                    {o.label}
                  </label>
                ))}
              </fieldset>
              {dipilih.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Cara menggabungkan paket</Label>
                  <Select
                    value={cfg.gabung ?? "JUMLAH"}
                    onValueChange={(v) => ubah({ gabung: v as KonfigIndikator["gabung"] })}
                  >
                    <SelectTrigger aria-label="Cara menggabungkan paket" className="h-9 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="JUMLAH">Dijumlah dari semua paket</SelectItem>
                      <SelectItem value="PROYEK">Proyek mengisi angka akhir</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    Persen dan indeks sebaiknya tidak dijumlah: angka paket jadi acuan.
                  </p>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <Label className="text-sm font-normal">Punya kolom Eksisting</Label>
                <Switch
                  label="Punya kolom Eksisting"
                  checked={!cfg.tanpaEksisting}
                  onChange={(v) => ubah({ tanpaEksisting: !v })}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label className="flex-col items-start gap-0.5 text-sm font-normal">
                  Pengembangan mengurangi
                  <span className="block text-[11px] text-muted-foreground">
                    Total = eksisting dikurangi pengembangan
                  </span>
                </Label>
                <Switch
                  label="Pengembangan mengurangi eksisting"
                  checked={!!cfg.turun}
                  onChange={(v) => ubah({ turun: v })}
                />
              </div>
            </div>
          );
        })()}

        {item.thresholdValue != null && (() => {
          // Rasio: rumus dari dropdown (huruf diatur sistem), simbol syarat
          // dropdown, standar + satuan, bobot %. Lihat lib/form-score.ts.
          const cfg = item.rasio ?? {};
          const kunci = kunciStandar(cfg);
          const ubah = (patch: Record<string, string>) =>
            patchItem(item.id, { rasio: { ...cfg, ...patch } });
          const pakaiRupiah = cfg.pembilang === "A" || cfg.penyebut === "A";
          const pilihSumber = (nilai: string | undefined, kunci: "pembilang" | "penyebut") => (
            <Select value={nilai ?? ""} onValueChange={(v) => ubah({ [kunci]: v })}>
              <SelectTrigger className="h-8 min-w-0 flex-1 bg-white text-xs">
                <SelectValue placeholder="Pilih" />
              </SelectTrigger>
              <SelectContent className="min-w-[240px]">
                {Object.entries(SUMBER_RASIO).map(([h, ket]) => (
                  <SelectItem key={h} value={h}>
                    <span className="font-mono font-semibold">{h}</span> · {ket}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
          return (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm font-bold">Rumus rasio</p>
              <p className="text-[11px] text-muted-foreground">
                Dihitung otomatis untuk tiap kategori paket Utama. Pengisi tidak mengisi apa pun.
              </p>
              <div className="flex items-center gap-2">
                {pilihSumber(cfg.pembilang, "pembilang")}
                <span className="text-sm font-semibold">:</span>
                {pilihSumber(cfg.penyebut, "penyebut")}
              </div>
              {cfg.pembilang && cfg.pembilang === cfg.penyebut && (
                <p className="text-[11px] text-warn-ink">Pembilang dan penyebut sama — hasilnya selalu 1.</p>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs">Terpenuhi kalau hasil</Label>
                <div className="flex items-center gap-2">
                  <Select value={cfg.operator ?? "<"} onValueChange={(v) => ubah({ operator: v })}>
                    <SelectTrigger className="h-8 w-16 shrink-0 bg-white font-mono text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {OPERATOR_RASIO.map((op) => (
                        <SelectItem key={op} value={op} className="font-mono">
                          {SIMBOL_OPERATOR[op]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {kunci ? (
                    <span className="shrink-0 text-xs font-semibold">standar {kunci.toUpperCase()}</span>
                  ) : (
                  <Input
                    key={`${k}-threshold`}
                    type="text"
                    inputMode="decimal"
                    aria-label="Standar"
                    className="h-8 w-24 text-right text-xs"
                    defaultValue={item.thresholdValue != null ? fmtSkor(item.thresholdValue) : ""}
                    onBlur={(e) => {
                      const t = e.target.value.trim().replace(",", ".");
                      const v = t ? Number(t) : 0;
                      if (Number.isNaN(v)) return;
                      if (v !== item.thresholdValue) patchItem(item.id, { thresholdValue: v });
                    }}
                  />
                  )}
                  {pakaiRupiah && (
                    <Select value={cfg.satuan ?? "juta"} onValueChange={(v) => ubah({ satuan: v })}>
                      <SelectTrigger className="h-8 min-w-0 flex-1 bg-white text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(SATUAN_RP).map(([v, sat]) => (
                          <SelectItem key={v} value={v}>
                            {sat.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                {pakaiRupiah && (
                  <p className="text-[11px] text-muted-foreground">
                    Satuan standar untuk angka anggaran (A).
                  </p>
                )}
                {kunci && (
                  <div className="flex items-center justify-between gap-2 rounded-md bg-muted/60 px-2.5 py-2 text-[11px] text-muted-foreground">
                    <span>Angka standar {kunci.toUpperCase()} diisi di tiap kategori paket.</span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 shrink-0 text-[11px] text-foreground"
                      onClick={() => setMasterDialog("kategoriProyek")}
                    >
                      Kelola data
                    </Button>
                  </div>
                )}
              </div>
              {berskor && (
                <div className="flex items-center justify-between gap-3">
                  <Label className="text-sm font-normal">Bobot kalau terpenuhi</Label>
                  {scoreInput(
                    item.score,
                    (v) => {
                      if (v !== item.score) patchItem(item.id, { score: v });
                    },
                    { tab, itemId: item.id, label: item.label },
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {NOMENKLATUR_SOURCE[item.key] && (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-bold">Pilihan</p>
            <div className="space-y-1.5">
              <Label className="text-xs">Isi pilihan dari</Label>
              <Select value="nomenklatur" disabled>
                <SelectTrigger className="h-8 text-xs bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nomenklatur">
                    Nomenklatur: {NOMENKLATUR_SOURCE[item.key].label}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-md bg-muted/60 px-2.5 py-2 text-[11px] text-muted-foreground">
              <span>{NOMENKLATUR_SOURCE[item.key].info}</span>
              <Button
                size="sm"
                variant="outline"
                className="h-7 shrink-0 text-[11px] text-foreground"
                onClick={() => setMasterDialog("nomenklatur")}
              >
                Kelola data
              </Button>
            </div>
            {renderDaftarSumber(SOURCE_OF_BAKU[item.key])}
          </div>
        )}

        {/* Pilihan */}
        {punyaPilihan && (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-bold">Pilihan</p>
            {!isEnum && (
              <div className="space-y-1.5">
                <Label className="text-xs">Isi pilihan dari</Label>
                {sourceSelect(
                  item.optionSource,
                  (v) => {
                    // Induk ikut dipilihkan kalau calonnya cuma satu.
                    const calon = calonInduk(v);
                    patchItem(item.id, {
                      optionSource: v,
                      optionParentKey: calon.length === 1 ? calon[0].key : null,
                    });
                  },
                  isBaku,
                )}
                {item.fieldType === "CHECKBOX" && (
                  <p className="text-[11px] text-muted-foreground">
                    Pengisi bisa memilih lebih dari satu.
                    {berskor && " Bobot pilihan yang dicentang dijumlahkan."}
                  </p>
                )}
              </div>
            )}
            {butuhInduk && (
              <div className="space-y-1.5">
                <Label className="text-xs">Mengikuti isian</Label>
                <Select
                  value={item.optionParentKey ?? MANUAL}
                  onValueChange={(v) =>
                    patchItem(item.id, { optionParentKey: v === MANUAL ? null : v })
                  }
                >
                  <SelectTrigger className="h-8 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={MANUAL}>— Pilih isian induk —</SelectItem>
                    {indukList.map((c) => (
                      <SelectItem key={c.key} value={c.key}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!item.optionParentKey && (
                  <p className="text-[11px] text-warn-ink">
                    {indukList.length
                      ? "Pilih isian induknya. Tanpa induk, pilihan di form akan kosong."
                      : "Belum ada isian yang bisa jadi induk. Tambahkan dulu isiannya, lalu pilih di sini."}
                  </p>
                )}
              </div>
            )}
            {item.optionSource && (
              <div className="flex items-center justify-between gap-2 rounded-md bg-muted/60 px-2.5 py-2 text-[11px] text-muted-foreground">
                <span>
                  {sumberDef?.parent === "kegiatan"
                    ? "Pilihan mengikuti kegiatan proyek."
                    : butuhInduk
                      ? "Pilihan mengikuti isian induk di atas."
                      : Editor
                        ? "Daftar mengikuti data master, berlaku untuk semua kegiatan."
                        : "Data referensi resmi, tidak dikelola di aplikasi ini."}
                </span>
                {Editor && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 text-[11px] text-foreground"
                    onClick={() => setMasterDialog(editorKey!)}
                  >
                    Kelola data
                  </Button>
                )}
              </div>
            )}
            {renderDaftarSumber(item.optionSource ?? undefined)}

            {rows.length > 0 && (
              <div className="space-y-2">
                {rows.map((row, i) => {
                  const kolom = anak.filter((c) =>
                    nilaiKondisi(c.conditionValue).includes(row.value),
                  );
                  return (
                    <div key={row.value} className="space-y-1.5 rounded-md border p-2">
                      <div className="flex items-center gap-2">
                        {labelBisaDiubah && row.opt ? (
                          <Input
                            key={`${k}-${row.opt.id}-${row.opt.label}`}
                            className="h-8 min-w-0 flex-1 text-xs"
                            defaultValue={row.label}
                            onBlur={(e) =>
                              e.target.value.trim() &&
                              e.target.value !== row.label &&
                              patchOption(row.opt!.id, { label: e.target.value.trim() })
                            }
                          />
                        ) : (
                          <span
                            className={cn(
                              "min-w-0 flex-1 truncate text-xs",
                              row.stale && "text-muted-foreground line-through",
                            )}
                            title={row.stale ? "Tidak ada lagi di data master" : row.label}
                          >
                            {row.label}
                          </span>
                        )}
                        {berskor &&
                          !row.stale &&
                          scoreInput(
                            row.opt?.score,
                            (v) => saveOptionScore(item, row, row.opt, v),
                            { tab, itemId: item.id, value: row.value, label: row.label },
                          )}
                        {manual && row.opt && rows.length > 1 && (
                          <span className="flex shrink-0">
                            {([[-1, ChevronUp, "Naikkan"], [1, ChevronDown, "Turunkan"]] as const).map(
                              ([arah, Ikon, kata]) => (
                                <Button
                                  key={arah}
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-6 text-muted-foreground"
                                  aria-label={`${kata} ${row.label}`}
                                  disabled={arah < 0 ? i === 0 : i === rows.length - 1}
                                  onClick={() => pindahUrutan(item.options, row.opt!.id, arah, "form-item-option")}
                                >
                                  <Ikon size={13} />
                                </Button>
                              ),
                            )}
                          </span>
                        )}
                        {(manual || row.stale) && row.opt && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0 text-muted-foreground/70 hover:text-destructive"
                            title="Hapus pilihan"
                            onClick={() =>
                              setDeleteTarget({
                                type: "option",
                                id: row.opt!.id,
                                label: row.label,
                                turunan: kolom.length,
                              })
                            }
                          >
                            <Trash2 size={12} />
                          </Button>
                        )}
                      </div>
                      {kolom.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => pilihField(c.id)}
                          className="block w-full rounded-md bg-primary/10 px-2.5 py-1.5 text-left text-xs text-primary hover:bg-primary/15"
                        >
                          ↳ {c.label} · {FIELD_TYPE_LABEL[c.fieldType] ?? c.fieldType}
                        </button>
                      ))}
                      {!row.stale && (
                        <button
                          type="button"
                          onClick={() =>
                            bukaTambahField(section.id, tab.key, {
                              item,
                              value: row.value,
                              label: row.label,
                            })
                          }
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          + Kolom tambahan
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {rows.length === 0 && !item.optionSource && (
              <p className="text-[11px] text-muted-foreground">
                {centangTunggal
                  ? "Belum ada pilihan. Tanpa pilihan, isian ini tampil sebagai satu kotak centang ya/tidak."
                  : "Belum ada pilihan."}
              </p>
            )}
            {manual && (
              <div className="flex items-center gap-2">
                <Input
                  className="h-8 flex-1 text-xs"
                  placeholder="Tambah pilihan baru..."
                  value={newOptionLabel[item.id] ?? ""}
                  onChange={(e) =>
                    setNewOptionLabel((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      submitAddOption(item.id);
                    }
                  }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 shrink-0 text-xs"
                  onClick={() => submitAddOption(item.id)}
                >
                  <Plus size={12} className="mr-1" /> Tambah
                </Button>
              </div>
            )}
            {/* Bentuk centang di form (lihat pilihan-centang.tsx). Tagging di
                dialog paket punya tampilan sendiri. */}
            {item.fieldType === "CHECKBOX" && !centangTunggal && tab.key !== "pemaketan" &&
              (
                [
                  ["tambahSendiri", "Pengisi boleh menambah pilihan sendiri", "Hanya berlaku di proyek yang diisi"],
                  ["lampiran", "Tiap pilihan punya keterangan dan dokumen", "Muncul di bawah pilihan yang dicentang"],
                ] as const
              ).map(([kunci, judul, ket]) => (
                <div key={kunci} className="flex items-center justify-between gap-3">
                  <Label className="flex-col items-start gap-0.5 text-sm font-normal">
                    {judul}
                    <span className="block text-[11px] text-muted-foreground">{ket}</span>
                  </Label>
                  <Switch
                    label={judul}
                    checked={!!item[kunci]}
                    onChange={(v) => patchItem(item.id, { [kunci]: v })}
                  />
                </div>
              ))}
          </div>
        )}

        {/* Lanjutan */}
        {(!induk || Object.keys(teksBagian(item)).length > 0) && (
        <div className="border-t pt-3">
          <button
            type="button"
            onClick={() => setLanjutanOpen((v) => !v)}
            className="text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            {lanjutanOpen ? "▾" : "▸"} Pengaturan lanjutan
          </button>
          {lanjutanOpen && (
            <div className="mt-3 space-y-3">
              {!induk && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Lebar di form</Label>
                  <Select
                    value={lebarIsian(item)}
                    onValueChange={(v) => patchItem(item.id, { width: v })}
                  >
                    <SelectTrigger aria-label="Lebar di form" className="h-9 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(LEBAR_ISIAN).map(([v, l]) => (
                        <SelectItem key={v} value={v}>
                          {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {renderSubLabels(item)}
            </div>
          )}
        </div>
        )}

        {!isBaku && (
          <Button
            variant="outline"
            className="w-full border-destructive/40 text-destructive hover:bg-destructive/5"
            onClick={() =>
              setDeleteTarget({
                type: "item",
                id: item.id,
                label: item.label,
                turunan: jumlahTurunan(section, item),
              })
            }
          >
            <Trash2 size={14} className="mr-1.5" /> Hapus isian
          </Button>
        )}
      </div>
    );
  };

  // Kolom tambahan di kanvas kiri: menjorok di dalam kartu induknya.
  const renderAnakKanvas = (
    section: FormTabNode["sections"][number],
    item: FormItemNode,
    renderItem: (item: FormItemNode) => React.ReactNode,
  ): React.ReactNode => {
    const anak = kolomTambahanDari(section, item);
    if (!anak.length) return null;
    return (
      <div className="mt-3 space-y-2 border-l-2 border-primary/30 pl-3">
        {anak.map((c) => (
          <div
            key={c.id}
            onClick={(e) => {
              e.stopPropagation();
              pilihField(c.id);
            }}
            className={cn(
              "cursor-pointer rounded-lg border bg-white p-2.5",
              c.isActive === false && "opacity-40",
              editItemId === c.id
                ? "border-primary ring-1 ring-primary/30"
                : "border-input hover:border-primary/60",
            )}
          >
            {item.fieldType === "CHECKBOX" &&
            !centangBanyak(item) &&
            nilaiKondisi(c.conditionValue).includes("true") ? (
              <p className="mb-1.5 text-[11px] font-semibold text-primary">
                ↳ Muncul jika dicentang
              </p>
            ) : nilaiKondisi(c.conditionValue).length > 0 ? (
              <p className="mb-1.5 text-[11px] font-semibold text-primary">
                ↳ Muncul jika &quot;
                {nilaiKondisi(c.conditionValue)
                  .map((v) => pilihanItem(item).find((o) => o.value === v)?.label ?? v)
                  .join(", ")}
                &quot; {item.fieldType === "CHECKBOX" ? "dicentang" : "dipilih"}
              </p>
            ) : (
              <p className="mb-1.5 text-[11px] font-semibold text-warn-ink">
                ↳ Belum terhubung ke pilihan mana pun, jadi tidak muncul di form
              </p>
            )}
            <div inert className="pointer-events-none select-none">
              {renderItem(c)}
            </div>
            {renderAnakKanvas(section, c, renderItem)}
          </div>
        ))}
      </div>
    );
  };

  // Field akar section (bukan kolom tambahan field lain di section ini).
  const akarDari = (section: FormTabNode["sections"][number]) => {
    const keys = new Set(section.items.map((i) => i.key));
    return section.items.filter(
      (i) => !i.conditionItemId || !keys.has(i.conditionItemId),
    );
  };

  const renderAdminSectionsBody: ProyekFormAdminHandlers["sectionsBody"] = (tab, renderItem) => {
    return (
      <div className="space-y-5">
        {tab.sections.map((section) => {
          const akar = akarDari(section);
          const terpilih = selectedSectionId === section.id;
          return (
            <section
              key={section.id}
              aria-label={`Bagian ${section.label}`}
              className={cn(
                "space-y-3 rounded-[14px] bg-tier-2 p-4",
                terpilih ? "border-2 border-primary" : "border border-input",
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <span className="text-sm font-bold">{section.label}</span>
                  {tab.key === "pemaketan" && (
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 text-[10px] font-normal",
                        section.perPaket ? "border-primary/40 text-primary" : "text-muted-foreground",
                      )}
                    >
                      {section.perPaket ? "Per paket" : "Sekali per proyek"}
                    </Badge>
                  )}
                  {section.isActive === false && (
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">
                      Disembunyikan
                    </Badge>
                  )}
                  {section.conditionItemId && (
                    <p className="w-full text-xs text-muted-foreground">
                      Hanya muncul untuk {syaratBagian(section)}
                    </p>
                  )}
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 shrink-0 text-muted-foreground hover:bg-white hover:text-foreground"
                  title="Atur bagian"
                  aria-label={`Atur bagian ${section.label}`}
                  onClick={() => {
                    setEditItemId(null);
                    setSelectedSectionId(section.id);
                  }}
                >
                  <Settings2 size={16} />
                </Button>
              </div>
              <div className={cn("space-y-3", section.isActive === false && "opacity-60")}>
              {akar.length === 0 && (
                <p className="text-xs text-muted-foreground italic">
                  Belum ada isian di bagian ini.
                </p>
              )}
              <div className={GRID_FORM}>
                {akar.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => pilihField(item.id)}
                    className={cn(
                      "min-w-0 cursor-pointer rounded-xl bg-white p-4 transition-colors",
                      // Kolom tambahannya ikut di dalam kartu, jadi butuh selebar penuh.
                      kolomTambahanDari(section, item).length ? "col-span-full" : kelasLebar(item),
                      item.isActive === false && "opacity-50",
                      editItemId === item.id
                        ? "border-2 border-primary"
                        : "border border-input shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-primary/60",
                    )}
                  >
                    {item.isActive === false && (
                      <Badge variant="outline" className="mb-2 text-[10px]">
                        Disembunyikan
                      </Badge>
                    )}
                    <div inert className="pointer-events-none select-none">
                      {renderItem(item)}
                    </div>
                    {renderAnakKanvas(section, item, renderItem)}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => bukaTambahField(section.id, tab.key)}
                className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-input text-sm font-semibold text-foreground transition-colors hover:border-primary/60 hover:bg-white hover:text-primary"
              >
                <Plus size={14} /> Tambah isian
              </button>
              </div>
            </section>
          );
        })}
        <button
          type="button"
          onClick={() => setTambah({ tabId: tab.id })}
          className="flex h-14 w-full items-center justify-center gap-1.5 rounded-[14px] border-2 border-dashed border-input text-sm font-semibold text-foreground transition-colors hover:border-primary/60 hover:bg-white hover:text-primary"
        >
          <Plus size={15} /> Tambah bagian
        </button>
      </div>
    );
  };

  const adminHandlers: ProyekFormAdminHandlers = {
    tabHeader: renderAdminTabHeader,
    sectionsBody: renderAdminSectionsBody,
    ujungTab: (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mb-1.5 shrink-0"
        onClick={() => setTambah({})}
      >
        <Plus size={13} className="mr-1" /> Tab
      </Button>
    ),
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="max-w-md flex-1 min-w-[240px]">
          <Select value={kegiatanId} onValueChange={setKegiatanId}>
            <SelectTrigger className="h-10 w-full min-w-0 bg-card shadow-sm *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1">
              <SelectValue placeholder="Pilih kegiatan" />
            </SelectTrigger>
            <SelectContent>
              {kegiatanList.map((k) => (
                <SelectItem key={k.id} value={k.id}>
                  <span className="font-mono text-[10px] mr-1 shrink-0">
                    {k.code}
                  </span>
                  <span className="truncate">{k.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-10"
          onClick={() => setCloneOpen(true)}
        >
          <Copy size={13} className="mr-1.5" /> Salin dari kegiatan lain
        </Button>
        <div
          role="group"
          aria-label="Mode kanvas"
          className="order-last flex overflow-hidden rounded-lg border border-input bg-card"
        >
          {(
            [
              ["atur", "Atur form"],
              ["isi", "Coba isi form"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "h-9 px-3.5 text-sm transition-colors",
                mode === m
                  ? "bg-foreground font-medium text-background"
                  : "text-foreground hover:bg-accent",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <span
          className={cn(
            "ml-auto text-xs font-medium",
            saveState === "error" ? "text-destructive" : saveState === "saved" ? "text-primary" : "text-muted-foreground",
          )}
          aria-live="polite"
        >
          {saveState === "saving"
            ? "Menyimpan…"
            : saveState === "saved"
              ? "✓ Tersimpan"
              : saveState === "error"
                ? "Gagal menyimpan — coba lagi"
                : ""}
        </span>
      </div>

      {kegiatanId && templateKosong && (
        <div className="mx-auto max-w-xl rounded-[14px] border border-input bg-white px-8 py-10 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <p className="text-lg font-bold">Kegiatan ini belum punya Form Proyek</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Cara tercepat: salin form dari kegiatan lain yang sudah lengkap,
            lalu sesuaikan isian dan pilihannya di sini.
          </p>
          <Button className="mt-6" onClick={() => setCloneOpen(true)}>
            <Copy size={14} className="mr-1.5" /> Salin dari kegiatan lain
          </Button>
        </div>
      )}

      {templateKurang && !templateKosong && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warn/12 px-4 py-2.5 text-sm text-warn-ink">
          <p>
            Form ini belum lengkap: isian Balai dan Nama Proyek belum ada, jadi belum bisa dipakai
            membuat proyek.
          </p>
          <Button size="sm" variant="outline" className="bg-white" onClick={() => setCloneOpen(true)}>
            Salin dari kegiatan lain
          </Button>
        </div>
      )}

      {kegiatanId && !templateKosong && mode === "isi" && (
        <div className="space-y-2">
          <p className="rounded-lg bg-primary/10 px-4 py-2.5 text-sm text-primary">
            Mode coba: ini tampilan yang dilihat pengisi saat membuat proyek.
            Isian di sini tidak tersimpan.
          </p>
          <ProyekFormDialog
            key={`${kegiatanId}-isi-${refreshToken}-${masterToken}`}
            open
            embedded
            previewMode
            onClose={() => {}}
            onSuccess={() => {}}
            initialKegiatanId={kegiatanId}
          />
        </div>
      )}

      {kegiatanId && !templateKosong && mode === "atur" && (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          <div className="min-w-0 flex-1">
            <ProyekFormDialog
              key={kegiatanId}
              open
              embedded
              onClose={() => {}}
              onSuccess={() => {}}
              adminMode
              adminHandlers={adminHandlers}
              adminRefreshToken={refreshToken}
              masterRefreshToken={masterToken}
              tabKey={activeTabKey}
              onActiveTabChange={(k) => {
                setActiveTabKey(k);
                setEditItemId(null);
                setSelectedSectionId(null);
              }}
              initialKegiatanId={kegiatanId}
            />
          </div>
          <aside
            aria-label="Pengaturan isian"
            className="w-full rounded-[14px] border border-input bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:w-[400px] xl:shrink-0 xl:overflow-y-auto">
            {renderPanel()}
          </aside>
        </div>
      )}

      {/* Dialog: tambah field / kolom tambahan */}
      <Dialog open={!!fieldDialog} onOpenChange={(o) => !o && setFieldDialog(null)}>
        <DialogContent
          className="sm:max-w-lg"
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>
              {fieldDialog?.parent
                ? `Kolom tambahan untuk "${fieldDialog.parent.label}"`
                : "Tambah isian"}
            </DialogTitle>
          </DialogHeader>
          {fieldDialog?.parent && (
            <p className="rounded-md bg-primary/10 p-2.5 text-xs text-primary">
              Kolom ini hanya muncul di form kalau &quot;{fieldDialog.parent.label}&quot;{" "}
              {fieldDialog.parent.item.fieldType === "CHECKBOX" ? "dicentang" : "dipilih"}.
              {tampilSkor &&
                " Kolom tambahan tidak punya bobot sendiri: bobot pilihan itu baru masuk setelah kolom ini diisi."}
            </p>
          )}
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="field-dialog-nama">Nama isian</Label>
              <Input
                id="field-dialog-nama"
                autoFocus
                value={newItemLabel}
                onChange={(e) => setNewItemLabel(e.target.value)}
                placeholder="Contoh: Sebutkan sumber lainnya"
                onKeyDown={(e) => e.key === "Enter" && submitAddItem()}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Jenis isian</Label>
              <div className="flex flex-wrap gap-2">
                {FIELD_TYPE_OPTIONS.filter(
                  (ft) =>
                    (fieldDialog?.tabKey !== "pemaketan" || ft !== "UPLOAD") &&
                    // Rasio dihitung dari total paket (Pemaketan) — hanya di
                    // tab Valuasi, bukan kolom tambahan.
                    (ft !== "RASIO" ||
                      (fieldDialog?.tabKey === "valuasi" && !fieldDialog?.parent)) &&
                    (ft !== "INDIKATOR" ||
                      (fieldDialog?.tabKey === "kinerja" && !fieldDialog?.parent)),
                ).map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setNewItemType(ft)}
                    className={cn(
                      "h-9 rounded-full border px-3.5 text-sm",
                      newItemType === ft
                        ? "border-primary bg-primary font-semibold text-primary-foreground"
                        : "border-input bg-white hover:border-primary/50",
                    )}
                  >
                    {FIELD_TYPE_LABEL[ft]}
                  </button>
                ))}
              </div>
            </div>
            {(newItemType === "DROPDOWN" || newItemType === "CHECKBOX") && (
              <div className="space-y-1.5">
                <Label>Isi pilihan dari</Label>
                {sourceSelect(newItemSource, setNewItemSource, false)}
                <p className="text-xs text-muted-foreground">
                  Pilihannya diatur setelah isian dibuat, di panel kanan.
                </p>
              </div>
            )}
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-primary"
                checked={newItemRequired}
                onChange={(e) => setNewItemRequired(e.target.checked)}
              />
              <span className="text-sm">
                Wajib diisi
                <span className="block text-xs text-muted-foreground">
                  Pengisi tidak bisa menyimpan proyek kalau isian ini kosong.
                </span>
              </span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFieldDialog(null)}>
              Batal
            </Button>
            <Button disabled={!newItemLabel.trim() || saving} onClick={submitAddItem}>
              {saving && <Loader2 size={14} className="mr-2 animate-spin" />}
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: kelola isi tabel master langsung dari kanvas — editor yang
          SAMA dengan tab master-nya (berlaku utk semua kegiatan). */}
      <Dialog
        open={!!masterDialog}
        onOpenChange={(o) => {
          if (o) return;
          setMasterDialog(null);
          setMasterToken((t) => t + 1);
        }}
      >
        <DialogContent className="sm:max-w-5xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Kelola data{" "}
              {masterDialog &&
                (OPTION_SOURCES[masterDialog]?.label ?? "Nomenklatur")}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground -mt-2">
            Perubahan di sini langsung tersimpan ke Master Data dan berlaku
            untuk semua kegiatan.
          </p>
          {masterDialog &&
            (() => {
              const Editor = SOURCE_EDITORS[masterDialog];
              return Editor ? <Editor /> : null;
            })()}
        </DialogContent>
      </Dialog>

      {/* Dialog: tambah tab / bagian */}
      <Dialog open={!!tambah} onOpenChange={(v) => !v && tutupTambah()}>
        <DialogContent onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{tambah?.tabId ? "Tambah bagian" : "Tambah tab"}</DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-2">
            <Label htmlFor="tambah-nama">Nama {tambah?.tabId ? "bagian" : "tab"}</Label>
            <Input
              id="tambah-nama"
              autoFocus
              value={namaBaru}
              onChange={(e) => setNamaBaru(e.target.value)}
              placeholder={tambah?.tabId ? "Contoh: Kelengkapan proyek" : "Contoh: Manfaat Proyek"}
              onKeyDown={(e) => e.key === "Enter" && submitTambah()}
            />
            {!tambah?.tabId && (
              <p className="text-xs text-muted-foreground">
                Tab baru ada di urutan terakhir dan bisa dipindah lewat panel kanan.
              </p>
            )}
            {!!tambah?.tabId && templateTabs.find((t) => t.id === tambah.tabId)?.key === "pemaketan" && (
              <div className="space-y-1.5 pt-2">
                <Label>Diisi</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    [false, "Sekali per proyek"],
                    [true, "Per paket"],
                  ].map(([v, l]) => (
                    <Button
                      key={String(v)}
                      type="button"
                      variant={newSectionPerPaket === v ? "default" : "outline"}
                      onClick={() => setNewSectionPerPaket(v as boolean)}
                    >
                      {l as string}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={tutupTambah}>
              Batal
            </Button>
            <Button disabled={!namaBaru.trim() || saving} onClick={submitTambah}>
              {saving && <Loader2 size={14} className="mr-2 animate-spin" />}
              Tambah
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: salin dari kegiatan lain */}
      <Dialog open={cloneOpen} onOpenChange={setCloneOpen}>
        <DialogContent onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Salin Template dari Kegiatan Lain</DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-2">
            <p className="text-xs text-muted-foreground">
              Seluruh pengaturan kegiatan sumber akan disalin ke kegiatan yang
              sedang dipilih, MENIMPA pengaturan yang ada sekarang.
            </p>
            <Select value={cloneSource} onValueChange={setCloneSource}>
              <SelectTrigger className="w-full h-10">
                <SelectValue placeholder="Pilih kegiatan sumber" />
              </SelectTrigger>
              <SelectContent>
                {kegiatanList
                  .filter((k) => k.id !== kegiatanId)
                  .map((k) => (
                    <SelectItem key={k.id} value={k.id}>
                      {k.code} — {k.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloneOpen(false)}>
              Batal
            </Button>
            <Button disabled={!cloneSource || cloning} onClick={doClone}>
              {cloning && <Loader2 size={14} className="mr-2 animate-spin" />}
              Salin
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi hapus */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus &quot;{deleteTarget?.label}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.type === "section"
                ? "Semua isian di dalam bagian ini ikut terhapus. Tindakan ini tidak bisa dibatalkan."
                : deleteTarget?.turunan
                  ? `${deleteTarget.turunan} kolom tambahannya ikut terhapus. Tindakan ini tidak bisa dibatalkan.`
                  : "Tindakan ini tidak bisa dibatalkan."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

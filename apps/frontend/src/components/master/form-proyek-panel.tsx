"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Ellipsis,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { bagianPerTahun, KEY_PER_TAHUN, PEMAKETAN_INTI_KEYS } from "@/components/proyek/paket-template";
import {
  ALWAYS_REQUIRED_BAKU_KEYS,
  BAKU_ITEM_KEYS,
  hanyaTampil,
  ISIAN_TAMPIL,
  type FormItemNode,
  type FormItemOption,
  type FormTabNode,
} from "@/components/proyek/proyek-form-dialog";
import { idBaru, JENIS_KOLOM, type JenisKolom, type KolomDaftar } from "@/lib/daftar-isian";
import { nilaiKondisi } from "@/lib/form-condition";
import { LEBAR_ISIAN, lebarIsian, petunjukDiBawah, petunjukPilih } from "@/lib/form-item-width";
import {
  fmtSkor,
  kunciStandar,
  maksTab,
  OPERATOR_RASIO,
  SATUAN_RP,
  SIMBOL_OPERATOR,
  SUMBER_RASIO,
} from "@/lib/form-score";
import { nilaiAkhir, type KonfigIndikator } from "@/lib/indikator";
import { SOURCE_EDITORS } from "@/lib/option-source-editors";
import { KEY_TAGGING, JENIS_TAGGING } from "@/lib/tagging-paket";
import {
  DAFTAR_PANJANG,
  OPTION_SOURCES,
  SOURCE_OF_BAKU,
  sourceRowsFor,
  sumberField,
  teksBagian,
  type SourceRow,
} from "@/lib/option-sources";
import { cn } from "@/lib/utils";
import { centangBanyak } from "./field-control";
import {
  Pegangan,
  PilihJenis,
  Segmen,
  TambahIsian,
  TAUTAN,
  useSetelahTutup,
  type PilihanDari,
} from "./form-proyek-kanvas";
import { NamaEdit } from "./nama-isian";
import {
  akarDari,
  BAWAAN,
  JENIS_ISIAN,
  jenisUntuk,
  lanjutanDari,
  letak,
  turunanDari,
  type Bagian,
  type FormProyek,
  type Jenis,
} from "./use-form-proyek";

/** Panel kanan "Atur form": pengaturan tab, bagian, atau isian yang diklik. */

const KETIK = "__ketik__";
const TANPA = "__tanpa__";
// Isian paket yang pilihannya bertingkat dari Nomenklatur.
const NOMENKLATUR: Record<string, string> = {
  paketRo: "Mengikuti kegiatan proyek. KRO ikut dari RO yang dipilih.",
  paketIndikatorRo: "Mengikuti RO yang dipilih.",
  paketKomponen: "Mengikuti RO yang dipilih.",
};
// Pilihannya tetap; yang bisa diganti namanya.
const PILIHAN_TETAP = new Set(["kewenangan", "kebutuhanTanah"]);

export interface PanelProps {
  f: FormProyek;
  kegiatanId: string;
  sourceData: Record<string, any[]>;
  pilihanDari: PilihanDari;
  /** Buka editor Master Data sumber pilihan. */
  onKelola: (sumber: string) => void;
  onTerapkan: (jenis: "tab" | "bagian" | "isian", id: string, label: string) => void;
  onHapus: (jenis: Jenis, id: string, label: string, lanjutan?: number) => void;
}

export function FormProyekPanel(props: PanelProps) {
  const { f } = props;
  // Tetap terbuka saat berpindah isian: biasanya yang diatur sama.
  const lainnya = useState(false);
  const l = letak(f.tabs, f.terpilih ?? undefined);
  if (l?.isian)
    return (
      <PanelIsian key={l.isian.id} {...props} lainnya={lainnya} tab={l.tab} bagian={l.bagian!} item={l.isian} />
    );
  if (l?.bagian)
    return <PanelBagian key={l.bagian.id} {...props} tab={l.tab} bagian={l.bagian} />;
  return f.tab ? <PanelTab key={f.tab.id} {...props} tab={f.tab} /> : null;
}
type BukaLainnya = [boolean, (v: boolean) => void];

// ===== Potongan kecil =====

const Blok = ({ children }: { children: React.ReactNode }) => (
  <div className="space-y-4 px-5 py-4">{children}</div>
);
const Kecil = ({ children, warn }: { children: React.ReactNode; warn?: boolean }) => (
  <p className={cn("text-xs", warn ? "text-warn-ink" : "text-muted-foreground")}>{children}</p>
);

function Kepala({
  judul,
  jenis,
  onTutup,
  children,
}: {
  judul: string;
  jenis: string;
  onTutup?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="px-5 pt-5 pb-1">
      {children}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base leading-snug font-semibold break-words">{judul}</h2>
          <Kecil>{jenis}</Kecil>
        </div>
        {onTutup && (
          <Button size="icon-sm" variant="ghost" aria-label="Tutup pengaturan" onClick={onTutup}>
            <X />
          </Button>
        )}
      </div>
    </div>
  );
}

function Saklar({
  judul,
  ket,
  nilai,
  terkunci,
  onUbah,
}: {
  judul: string;
  ket?: string | false;
  nilai: boolean;
  terkunci?: boolean;
  onUbah: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>
        {judul}
        {ket && <span className="block text-xs text-muted-foreground">{ket}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={nilai}
        disabled={terkunci}
        onClick={() => onUbah(!nilai)}
        className={cn(
          "relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
          nilai ? "bg-primary" : "bg-muted-foreground/25",
        )}
      >
        <span
          className={cn(
            "size-4.5 rounded-full bg-white shadow-sm transition-transform",
            nilai ? "translate-x-[19px]" : "translate-x-0.5",
          )}
        />
      </button>
    </label>
  );
}

/** Kotak teks yang tersimpan saat ditinggalkan atau Enter. */
function Kotak({
  label,
  nilai,
  placeholder,
  ket,
  panjang,
  onSimpan,
}: {
  label: string;
  nilai: string;
  placeholder?: string;
  ket?: string;
  panjang?: boolean;
  onSimpan: (v: string) => void;
}) {
  const id = useId();
  const kotak = useRef<any>(null);
  // Nilainya bisa berubah dari luar (Urungkan).
  useEffect(() => {
    kotak.current.value = nilai;
  }, [nilai]);
  const Isi = panjang ? Textarea : Input;
  const simpan = (v: string) => v.trim() !== nilai && onSimpan(v.trim());
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Isi
        ref={kotak}
        id={id}
        className={panjang ? "min-h-16 text-sm" : "h-9"}
        placeholder={placeholder}
        defaultValue={nilai}
        aria-describedby={ket && `${id}-ket`}
        onBlur={(e: React.FocusEvent<HTMLInputElement & HTMLTextAreaElement>) => simpan(e.target.value)}
        onKeyDown={(e: React.KeyboardEvent<HTMLInputElement & HTMLTextAreaElement>) => {
          if (e.key === "Enter" && !panjang) simpan(e.currentTarget.value);
        }}
      />
      {ket && (
        <p id={`${id}-ket`} className="text-xs text-muted-foreground">
          {ket}
        </p>
      )}
    </div>
  );
}

function Pilih({
  label,
  nilai,
  onUbah,
  disabled,
  children,
  samping,
}: {
  label: string;
  nilai: string;
  onUbah: (v: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
  samping?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <div className="flex gap-1.5">
        <Select value={nilai} onValueChange={onUbah} disabled={disabled}>
          <SelectTrigger
            id={id}
            className="h-9 w-full min-w-0 flex-1 bg-background text-sm *:data-[slot=select-value]:truncate"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>{children}</SelectContent>
        </Select>
        {samping}
      </div>
    </div>
  );
}

/** Pindah satu langkah, untuk yang tidak bisa menyeret. */
function TombolGeser({
  f,
  jenis,
  id,
  mendatar,
}: {
  f: FormProyek;
  jenis: Jenis;
  id: string;
  mendatar?: boolean;
}) {
  return (
    <span className="flex shrink-0 gap-1.5">
      {(
        [
          [-1, mendatar ? ArrowLeft : ArrowUp, mendatar ? "Geser ke kiri" : "Naikkan"],
          [1, mendatar ? ArrowRight : ArrowDown, mendatar ? "Geser ke kanan" : "Turunkan"],
        ] as const
      ).map(([arah, Ikon, kata]) => (
        <Button
          key={arah}
          type="button"
          variant="outline"
          size="icon-lg"
          aria-label={kata}
          title={kata}
          onClick={() => f.geser(jenis, id, arah)}
        >
          <Ikon />
        </Button>
      ))}
    </span>
  );
}
const Urutan = (props: React.ComponentProps<typeof TombolGeser>) => (
  <div className="flex items-center justify-between gap-3 text-sm">
    Urutan
    <TombolGeser {...props} />
  </div>
);

function Lainnya({
  isi,
  buka: [buka, setBuka],
  children,
}: {
  isi: string;
  buka: BukaLainnya;
  children: React.ReactNode;
}) {
  return (
    <Blok>
      <button
        type="button"
        aria-expanded={buka}
        onClick={() => setBuka(!buka)}
        className="flex w-full items-center justify-between gap-3 rounded-sm text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <span>
          Lainnya
          <span className="block text-xs text-muted-foreground">{isi}</span>
        </span>
        <ChevronRight size={16} aria-hidden className={cn("shrink-0 transition-transform", buka && "rotate-90")} />
      </button>
      {buka && children}
    </Blok>
  );
}

function Kaki({ onTerapkan, onHapus, ket }: { onTerapkan: () => void; onHapus?: () => void; ket?: string }) {
  return (
    <Blok>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <button type="button" className={TAUTAN} onClick={onTerapkan}>
          Terapkan ke kegiatan lain
        </button>
        {onHapus && (
          <button
            type="button"
            className="rounded-sm text-sm font-medium text-destructive hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            onClick={onHapus}
          >
            Hapus
          </button>
        )}
      </div>
      {ket && <Kecil>{ket}</Kecil>}
    </Blok>
  );
}

/** Kategori paket yang dipakai; daftar lengkapnya baru terbuka saat ditambah. */
function PilihKategori({
  label,
  ket,
  nilai,
  pilihan,
  onUbah,
}: {
  label: string;
  ket: string;
  nilai: string[];
  pilihan: SourceRow[];
  onUbah: (v: string[]) => void;
}) {
  const ganti = (kode: string) =>
    onUbah(nilai.includes(kode) ? nilai.filter((x) => x !== kode) : [...nilai, kode]);
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {nilai.map((kode) => {
          const nama = pilihan.find((o) => o.value === kode)?.label ?? kode;
          return (
            <span
              key={kode}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted py-1 pr-1 pl-2.5 text-sm"
            >
              <span className="truncate" title={nama}>
                {nama}
              </span>
              <button
                type="button"
                aria-label={`Lepas ${nama}`}
                className="shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => ganti(kode)}
              >
                <X size={14} />
              </button>
            </span>
          );
        })}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <Plus /> Kategori paket
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-74 p-1.5">
            {pilihan.map((o) => (
              <DropdownMenuCheckboxItem
                key={o.value}
                className="py-1.5"
                checked={nilai.includes(o.value)}
                onCheckedChange={() => ganti(o.value)}
                onSelect={(e) => e.preventDefault()}
              >
                {o.label}
              </DropdownMenuCheckboxItem>
            ))}
            {!pilihan.length && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                Kegiatan ini belum punya kategori di Master Data › Kategori Paket.
              </p>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Kecil>{ket}</Kecil>
    </div>
  );
}

const kategoriPaket = (f: FormProyek, pilihanDari: PilihanDari) => {
  const item = f.tabs
    .flatMap((t) => t.sections.flatMap((s) => s.items))
    .find((i) => i.key === "paketKategori");
  return item ? pilihanDari(item) : [];
};
const berisiSelaluWajib = (items: FormItemNode[]) =>
  items.some((i) => ALWAYS_REQUIRED_BAKU_KEYS.has(i.key));

// ===== Bobot (hanya kalau skor ditampilkan) =====

type SasaranBobot = { itemId: string; value?: string; label: string };
type DrafBobot = SasaranBobot & { score: number; salah?: boolean };
type Bobot = [DrafBobot | null, (d: DrafBobot | null) => void];

/** Bobot terpakai satu tab; `ubah` = satu bobot diganti, untuk cek batas sebelum disimpan. */
const bobotTerpakai = (tab: FormTabNode, ubah?: DrafBobot | null) =>
  maksTab(
    tab.sections
      .filter((s) => s.isActive !== false)
      .flatMap((s) => {
        const akar = new Set(akarDari(s));
        // Bagian bersyarat: isiannya ikut syarat bagian, jadi kategori
        // alternatif tidak dijumlah dua kali.
        return s.items.map((i) =>
          s.conditionItemId && akar.has(i)
            ? { ...i, conditionItemId: s.conditionItemId, conditionValue: s.conditionValue }
            : i,
        );
      })
      .map((i) => {
        if (!ubah || i.id !== ubah.itemId) return i;
        if (ubah.value == null) return { ...i, score: ubah.score };
        const lain = i.options.filter((o) => o.value !== ubah.value);
        return { ...i, options: [...lain, { value: ubah.value, score: ubah.score }] };
      }),
  );
const lewatBatas = (tab: FormTabNode, d: DrafBobot) =>
  tab.bobot != null && bobotTerpakai(tab, d) > tab.bobot * 100 + 0.005;

function InputBobot({
  tab,
  sasaran,
  nilai,
  bobot: [draf, setDraf],
  onSimpan,
}: {
  tab: FormTabNode;
  sasaran: SasaranBobot;
  nilai: number | null | undefined;
  bobot: Bobot;
  onSimpan: (v: number | null) => void;
}) {
  const baca = (teks: string) => {
    const t = teks.trim().replace(",", ".");
    const v = t ? Number(t) : null;
    return { v, salah: v != null && !(v >= 0) };
  };
  const dariSini = draf?.itemId === sasaran.itemId && draf.value === sasaran.value;
  const merah = dariSini && (draf.salah || lewatBatas(tab, draf));
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
      <Input
        key={nilai}
        inputMode="decimal"
        placeholder="bobot"
        aria-label={`Bobot ${sasaran.label}`}
        aria-invalid={merah || undefined}
        className={cn("h-7 w-15 text-right text-xs", merah && "text-destructive")}
        defaultValue={nilai != null ? fmtSkor(nilai) : ""}
        onChange={(e) => {
          const { v, salah } = baca(e.target.value);
          setDraf({ ...sasaran, score: v ?? 0, salah });
        }}
        onBlur={(e) => {
          const { v, salah } = baca(e.target.value);
          // Salah ketik atau lewat batas: tetap merah sampai dibetulkan.
          if (salah || (v != null && lewatBatas(tab, { ...sasaran, score: v }))) return;
          setDraf(null);
          if (v !== (nilai ?? null)) onSimpan(v);
        }}
      />
      %
    </span>
  );
}

/** Bobot terpakai tab ini, ikut berubah selagi diketik. `semua` = plus total semua tab. */
function StripBobot({ f, tab, draf, semua }: { f: FormProyek; tab: FormTabNode; draf: DrafBobot | null; semua?: boolean }) {
  if (!f.tampilSkor || tab.bobot == null) return null;
  const batas = tab.bobot * 100;
  // Indikator memakai seluruh sisa bobot tab (dibagi rata per kelompok).
  const adaIndikator = tab.sections.some(
    (s) => s.isActive !== false && s.items.some((i) => i.isActive !== false && i.fieldType === "INDIKATOR"),
  );
  const terpakai = bobotTerpakai(tab, draf?.salah ? null : draf);
  const pakai = adaIndikator ? Math.max(terpakai, batas) : terpakai;
  const lebih = pakai > batas + 0.005;
  const merah = lebih || !!draf?.salah;
  const total = f.tabs
    .filter((t) => t.isActive !== false && t.bobot != null)
    .reduce((n, t) => n + t.bobot! * 100, 0);
  const selisih = total - 100;
  return (
    <div
      className={cn(
        "sticky top-0 z-10 space-y-1.5 border-b px-5 py-3",
        merah ? "border-destructive/30 bg-[color-mix(in_oklch,var(--destructive)_10%,var(--card))]" : "bg-card",
      )}
    >
      <div className={cn("flex items-center justify-between gap-2 text-sm font-semibold", merah && "text-destructive")}>
        Bobot {tab.label}
        <span className="shrink-0 text-xs tabular-nums">
          {fmtSkor(pakai)} / {fmtSkor(batas)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("grafik-lebar h-full rounded-full", lebih ? "bg-destructive" : "bg-primary")}
          style={{ width: `${batas > 0 ? Math.min(100, (pakai / batas) * 100) : 0}%` }}
        />
      </div>
      <p aria-live="polite" className={cn("text-xs", merah ? "font-medium text-destructive" : "text-muted-foreground")}>
        {draf?.salah
          ? "Bobot harus angka 0 atau lebih"
          : lebih
            ? `Lebih ${fmtSkor(pakai - batas)} dari bobot tab`
            : adaIndikator
              ? "Dibagi rata ke kelompok indikator yang terisi"
              : `Sisa ${fmtSkor(batas - pakai)}`}
      </p>
      {semua && (
        <p className={cn("border-t pt-1.5 text-xs", Math.abs(selisih) > 0.005 ? "text-destructive" : "text-muted-foreground")}>
          Total semua tab {fmtSkor(total)} dari 100
          {selisih > 0.005 && `, lebih ${fmtSkor(selisih)}`}
          {selisih < -0.005 && `, kurang ${fmtSkor(-selisih)}`}
        </p>
      )}
    </div>
  );
}

/** Skor evaluasi tampil atau tidak, untuk seluruh form kegiatan ini. */
function SaklarSkor({ f }: { f: FormProyek }) {
  const dinilai = f.tabs.filter((t) => t.isActive !== false && t.bobot != null).map((t) => t.label);
  return (
    <Saklar
      judul="Tampilkan skor"
      ket={
        !f.tampilSkor
          ? "Skor belum terlihat di form, detail proyek, Pemeriksaan, dan export. Bobot yang sudah diisi tetap tersimpan."
          : dinilai.length
            ? `Dijumlah dari tab ${dinilai.join(", ")}.`
            : "Belum ada tab yang dinilai. Nyalakan “Tab ini dinilai” di tab yang ingin dihitung."
      }
      nilai={f.tampilSkor}
      onUbah={f.ubahTampilSkor}
    />
  );
}

// ===== Panel tab =====

function PanelTab({ f, tab, onTerapkan, onHapus }: PanelProps & { tab: FormTabNode }) {
  const ubah = (data: Partial<FormTabNode>) => f.ubah("tab", tab.id, data);
  const terkunci = berisiSelaluWajib(tab.sections.filter((s) => !s.perPaket).flatMap((s) => s.items));
  const jumlah = tab.sections.flatMap((s) => s.items).length;
  // Tab buatan admin (dijaga juga di server).
  const buatan = tab.key.startsWith("tab-");
  return (
    <div className="divide-y">
      <StripBobot f={f} tab={tab} draf={null} semua />
      <div>
        <Kepala judul={tab.label} jenis="Tab" />
        <Blok>
          <Kotak
            label="Keterangan"
            nilai={tab.description ?? ""}
            placeholder="Boleh dikosongkan"
            ket="Tampil di bawah judul tab."
            panjang
            onSimpan={(v) => ubah({ description: v || null })}
          />
          <Saklar
            judul="Tampil di form"
            ket={terkunci && "Berisi isian yang selalu wajib, jadi tidak bisa disembunyikan"}
            nilai={tab.isActive !== false}
            terkunci={terkunci && tab.isActive !== false}
            onUbah={(v) => ubah({ isActive: v })}
          />
          <Urutan f={f} jenis="tab" id={tab.id} mendatar />
        </Blok>
      </div>
      {tab.key === "evaluasi" ? (
        <Blok>
          <SaklarSkor f={f} />
        </Blok>
      ) : (
        f.tampilSkor && (
          <Blok>
            <Saklar
              judul="Tab ini dinilai"
              ket={
                tab.key === "pemaketan"
                  ? "Bisa dinyalakan setelah aturan penilaian paket ditentukan."
                  : tab.bobot == null && "Tidak masuk skor. Bobot isian yang sudah diatur tetap tersimpan."
              }
              nilai={tab.bobot != null}
              terkunci={tab.key === "pemaketan"}
              onUbah={(v) => ubah({ bobot: v ? 0 : null })}
            />
            {tab.bobot != null && (
              <Kotak
                label="Bobot maksimal tab (%)"
                nilai={fmtSkor(tab.bobot * 100)}
                onSimpan={(v) => {
                  const n = Number(v.replace(",", "."));
                  if (!(n >= 0 && n <= 100)) return toast.error("Bobot tab harus angka 0 sampai 100");
                  ubah({ bobot: n / 100 });
                }}
              />
            )}
          </Blok>
        )
      )}
      <Kaki
        onTerapkan={() => onTerapkan("tab", tab.id, tab.label)}
        onHapus={buatan && !jumlah ? () => onHapus("tab", tab.id, tab.label) : undefined}
        ket={
          buatan && jumlah
            ? "Tab ini bisa dihapus setelah isiannya dipindah atau dihapus."
            : undefined
        }
      />
    </div>
  );
}

// ===== Panel bagian =====

function PanelBagian({
  f,
  tab,
  bagian,
  pilihanDari,
  onTerapkan,
  onHapus,
}: PanelProps & { tab: FormTabNode; bagian: Bagian }) {
  const ubah = (data: Partial<Bagian>) => f.ubah("bagian", bagian.id, data);
  const terkunci = berisiSelaluWajib(bagian.items);
  const adaInti = bagian.items.some((i) => PEMAKETAN_INTI_KEYS.has(i.key));
  const adaBawaan = bagian.items.some((i) => BAKU_ITEM_KEYS.has(i.key));
  // Indikator punya kategorinya sendiri di tiap isian.
  const berkategori =
    ["valuasi", "kinerja"].includes(tab.key) && !bagian.items.some((i) => i.fieldType === "INDIKATOR");
  return (
    <div className="divide-y">
      <div>
        <Kepala judul={bagian.label} jenis="Bagian" onTutup={() => f.pilih(null)} />
        <Blok>
          <Saklar
            judul="Tampil di form"
            ket={terkunci && "Berisi isian yang selalu wajib, jadi tidak bisa disembunyikan"}
            nilai={bagian.isActive !== false}
            terkunci={terkunci && bagian.isActive !== false}
            onUbah={(v) => ubah({ isActive: v })}
          />
          {tab.key === "pemaketan" && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium">Diisi</p>
              <Segmen
                label="Diisi"
                className="flex"
                pilihan={[
                  [false, "Sekali per proyek"],
                  [true, "Di setiap paket"],
                ]}
                nilai={!!bagian.perPaket}
                disabled={adaInti}
                onPilih={(v) => {
                  ubah({ perPaket: v });
                  f.lihatPerPaket(v);
                }}
              />
              {adaInti && (
                <Kecil>
                  {bagianPerTahun(bagian)
                    ? "Diulang untuk tiap tahun paket, jadi isiannya tetap di bagian ini."
                    : "Berisi isian bawaan, jadi tempat mengisinya tetap."}
                </Kecil>
              )}
            </div>
          )}
          {berkategori && (
            <PilihKategori
              label="Hanya untuk paket berkategori"
              ket="Bagian ini muncul kalau proyek punya paket berkategori itu. Kosong = selalu muncul."
              pilihan={kategoriPaket(f, pilihanDari)}
              nilai={bagian.conditionItemId === "paketKategori" ? nilaiKondisi(bagian.conditionValue) : []}
              onUbah={(v) =>
                ubah({
                  conditionItemId: v.length ? "paketKategori" : null,
                  conditionValue: v.length ? JSON.stringify(v) : null,
                })
              }
            />
          )}
          <Urutan f={f} jenis="bagian" id={bagian.id} />
        </Blok>
      </div>
      <Kaki
        onTerapkan={() => onTerapkan("bagian", bagian.id, bagian.label)}
        onHapus={
          adaBawaan ? undefined : () => onHapus("bagian", bagian.id, bagian.label, bagian.items.length)
        }
        ket={
          adaBawaan && !terkunci ? "Berisi isian bawaan, jadi hanya bisa disembunyikan." : undefined
        }
      />
    </div>
  );
}

// ===== Panel isian =====

type IsianProps = PanelProps & { tab: FormTabNode; bagian: Bagian; item: FormItemNode };

function PanelIsian({ lainnya, ...props }: IsianProps & { lainnya: BukaLainnya }) {
  const { f, tab, bagian, item, onTerapkan, onHapus } = props;
  const bobot = useState<DrafBobot | null>(null);
  const ubah = (data: Partial<FormItemNode>) => f.ubah("isian", item.id, data);

  const bawaan = BAKU_ITEM_KEYS.has(item.key);
  const selaluWajib = ALWAYS_REQUIRED_BAKU_KEYS.has(item.key);
  const indikator = item.fieldType === "INDIKATOR";
  const rasio = item.fieldType === "RASIO" || item.thresholdValue != null;
  const berpilihan = item.fieldType === "DROPDOWN" || item.fieldType === "CHECKBOX";
  const tetap = PILIHAN_TETAP.has(item.key);
  const adaPilihan = tetap || !!item.optionSource || (!bawaan && berpilihan);
  const centangTunggal = item.fieldType === "CHECKBOX" && !centangBanyak(item);
  const berskor = f.tampilSkor && tab.bobot != null;
  const induk = bagian.items.find((p) => p.key === item.conditionItemId);
  const tersembunyiOleh =
    tab.isActive === false ? `tab ${tab.label}` : bagian.isActive === false ? `bagian ${bagian.label}` : null;

  const lebar = <Lebar item={item} onUbah={(width) => ubah({ width })} />;
  // Isian berdaftar panjang: lebarnya di Lainnya supaya panelnya ringkas.
  const lebarDiLainnya = adaPilihan && !item.optionSource;

  return (
    <div className="divide-y">
      <StripBobot f={f} tab={tab} draf={bobot[0]} />
      <div>
        <Kepala
          judul={item.label}
          jenis={hanyaTampil(item) && !rasio ? "Terisi otomatis" : (JENIS_ISIAN[item.fieldType]?.nama ?? item.fieldType)}
          onTutup={() => f.pilih(null)}
        >
          {induk && (
            <button type="button" className={cn(TAUTAN, "mb-1.5 text-xs")} onClick={() => f.pilih(induk.id)}>
              <ArrowLeft size={13} aria-hidden /> {induk.label}
            </button>
          )}
        </Kepala>
        <Blok>
          {indikator && <AturIndikator {...props} ubah={ubah} />}
          {!rasio && !indikator && (
            <Kotak
              label="Petunjuk"
              nilai={item.petunjuk ?? ""}
              placeholder={
                ISIAN_TAMPIL[item.key]?.petunjuk ??
                (petunjukDiBawah(item)
                  ? "Boleh dikosongkan"
                  : item.fieldType === "DROPDOWN"
                    ? petunjukPilih({ label: item.label })
                    : item.fieldType === "UPLOAD"
                      ? "Klik untuk unggah dokumen"
                      : "Contoh isian, boleh dikosongkan")
              }
              ket={
                ISIAN_TAMPIL[item.key]?.ket ??
                (petunjukDiBawah(item) ? "Tampil kecil di bawah isian ini." : undefined)
              }
              onSimpan={(v) => ubah({ petunjuk: v || null })}
            />
          )}
          {item.key === "skorEvaluasi" && <SaklarSkor f={f} />}
          {!hanyaTampil(item) &&
            (selaluWajib ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                Wajib diisi <span className="text-xs text-muted-foreground">Selalu wajib</span>
              </div>
            ) : (
              <Saklar judul="Wajib diisi" nilai={!!item.required} onUbah={(v) => ubah({ required: v })} />
            ))}
          {!selaluWajib && (
            <Saklar
              judul="Tampil di form"
              ket={!!tersembunyiOleh && `Ikut tersembunyi karena ${tersembunyiOleh} disembunyikan`}
              nilai={!tersembunyiOleh && item.isActive !== false}
              terkunci={!!tersembunyiOleh}
              onUbah={(v) => ubah({ isActive: v })}
            />
          )}
          {!induk && !indikator && !rasio && !lebarDiLainnya && lebar}
          {berskor && !induk && !selaluWajib && !indikator && (!adaPilihan || centangTunggal || rasio) && (
            <div className="flex items-center justify-between gap-3 text-sm">
              Bobot kalau{" "}
              {rasio
                ? "terpenuhi"
                : item.fieldType === "UPLOAD"
                  ? "diunggah"
                  : item.fieldType === "CHECKBOX"
                    ? "dicentang"
                    : "diisi"}
              <InputBobot
                tab={tab}
                sasaran={{ itemId: item.id, label: item.label }}
                nilai={item.score}
                bobot={bobot}
                onSimpan={(score) => ubah({ score })}
              />
            </div>
          )}
        </Blok>
      </div>
      {rasio && <AturRasio {...props} ubah={ubah} />}
      {(adaPilihan || centangTunggal || NOMENKLATUR[item.key]) && (
        <AturPilihan {...props} bobot={bobot} berskor={berskor} />
      )}
      {item.fieldType === "DAFTAR" && <AturKolom {...props} ubah={ubah} />}
      {item.fieldType === "CHECKBOX" && centangBanyak(item) && tab.key !== "pemaketan" && (
        <Blok>
          <Saklar
            judul="Pengisi boleh menambah sendiri"
            ket="Tambahannya hanya ada di proyek itu"
            nilai={!!item.tambahSendiri}
            onUbah={(v) => ubah({ tambahSendiri: v })}
          />
          <Saklar
            judul="Keterangan dan dokumen per pilihan"
            ket="Muncul di pilihan yang dicentang"
            nilai={!!item.lampiran}
            onUbah={(v) => ubah({ lampiran: v })}
          />
        </Blok>
      )}
      {(!bawaan || item.tagging) && tab.key !== "pemaketan" && JENIS_TAGGING.includes(item.fieldType) && (
        <Blok>
          <Pilih
            label="Muncul di tagging paket"
            nilai={item.tagging ?? TANPA}
            onUbah={(v) => ubah({ tagging: v === TANPA ? null : v })}
          >
            <SelectItem value={TANPA}>Tidak</SelectItem>
            {f.tabs
              .flatMap((t) => t.sections.flatMap((s) => s.items))
              .filter((i) => KEY_TAGGING.includes(i.key))
              .map((i) => (
                <SelectItem key={i.key} value={i.key}>
                  Di {i.label}
                </SelectItem>
              ))}
          </Pilih>
          {item.tagging && <Kecil>Yang diisi di sini jadi pilihan saat mengisi paket.</Kecil>}
        </Blok>
      )}
      <AturLainnya {...props} lainnya={lainnya} lebar={lebarDiLainnya && !induk ? lebar : null} ubah={ubah} />
      <Kaki
        onTerapkan={() => onTerapkan("isian", item.id, item.label)}
        onHapus={
          bawaan
            ? undefined
            : () => onHapus("isian", item.id, item.label, turunanDari(bagian, item).length)
        }
      />
    </div>
  );
}

function Lebar({ item, onUbah }: { item: FormItemNode; onUbah: (v: keyof typeof LEBAR_ISIAN) => void }) {
  const kini = lebarIsian(item);
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium">Lebar</legend>
      <div className="grid grid-cols-5 gap-1.5">
        {(Object.keys(LEBAR_ISIAN) as (keyof typeof LEBAR_ISIAN)[]).map((v) => (
          <label
            key={v}
            title={LEBAR_ISIAN[v].label}
            className={cn(
              "flex h-9 cursor-pointer items-center gap-0.5 rounded-lg border px-2 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
              v === kini ? "border-primary" : "border-input hover:border-primary/45",
            )}
          >
            <input
              type="radio"
              name={`lebar-${item.id}`}
              className="sr-only"
              aria-label={LEBAR_ISIAN[v].label}
              checked={v === kini}
              onChange={() => onUbah(v)}
            />
            {Array.from({ length: LEBAR_ISIAN[v].bagi }, (_, n) => (
              <span
                key={n}
                aria-hidden
                className={cn(
                  "h-3.5 flex-1 rounded-xs",
                  n ? "bg-muted-foreground/25" : v === kini ? "bg-primary" : "bg-muted-foreground/60",
                )}
              />
            ))}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Ubah = { ubah: (data: Partial<FormItemNode>) => void };

/** Kolom tabel isian "Daftar". Kolom pertama selalu nama barisnya. */
function AturKolom({ item, ubah }: IsianProps & Ubah) {
  const kolom = item.konfig?.kolom ?? [];
  const simpan = (baru: KolomDaftar[]) => ubah({ konfig: { kolom: baru } });
  const ganti = (key: string, patch: Partial<KolomDaftar>) =>
    simpan(kolom.map((k) => (k.key === key ? { ...k, ...patch } : k)));
  const pindah = (i: number, arah: -1 | 1) => {
    const baru = [...kolom];
    [baru[i], baru[i + arah]] = [baru[i + arah], baru[i]];
    simpan(baru);
  };
  const tambah = (label: string) =>
    label.trim() && simpan([...kolom, { key: idBaru(), label: label.trim().slice(0, 100), jenis: "TEKS" }]);
  const BARIS = "gap-2.5 px-2.5 py-2";

  return (
    <Blok>
      <h3 className="text-sm font-semibold">Kolom</h3>
      <ul className="border-t">
        {kolom.map((k, i) => {
          const sembunyi = k.aktif === false;
          return (
            <li key={k.key} className="flex min-h-10 items-center gap-1 border-b py-1">
              <span className={cn("min-w-0 flex-1 text-sm", sembunyi && "text-muted-foreground")}>
                <NamaEdit nama={k.label} potong maxLength={100} onSimpan={(label) => ganti(k.key, { label })} />
              </span>
              {sembunyi && <EyeOff size={14} aria-label="Disembunyikan" className="shrink-0 text-muted-foreground" />}
              {i === 0 ? (
                <span className="px-2 text-xs text-muted-foreground">Selalu ada</span>
              ) : (
                <>
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="ghost" className="shrink-0" aria-label={`Jenis kolom ${k.label}`}>
                        {JENIS_KOLOM[k.jenis].nama} <ChevronDown className="text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52 p-1.5">
                      {(Object.keys(JENIS_KOLOM) as JenisKolom[]).map((j) => (
                        <DropdownMenuCheckboxItem
                          key={j}
                          className="py-1.5"
                          checked={j === k.jenis}
                          onCheckedChange={() => j !== k.jenis && ganti(k.key, { jenis: j })}
                        >
                          {JENIS_KOLOM[j].nama}
                          <span className="ml-auto text-xs text-muted-foreground">{JENIS_KOLOM[j].contoh}</span>
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="shrink-0 text-muted-foreground"
                        aria-label={`Tindakan untuk kolom ${k.label}`}
                      >
                        <Ellipsis />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52 p-1.5">
                      <DropdownMenuItem className={BARIS} disabled={i === 1} onSelect={() => pindah(i, -1)}>
                        <ArrowUp className="text-muted-foreground" /> Naikkan
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className={BARIS}
                        disabled={i === kolom.length - 1}
                        onSelect={() => pindah(i, 1)}
                      >
                        <ArrowDown className="text-muted-foreground" /> Turunkan
                      </DropdownMenuItem>
                      <DropdownMenuItem className={BARIS} onSelect={() => ganti(k.key, { aktif: sembunyi })}>
                        {sembunyi ? (
                          <Eye className="text-muted-foreground" />
                        ) : (
                          <EyeOff className="text-muted-foreground" />
                        )}
                        {sembunyi ? "Tampilkan" : "Sembunyikan"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        className={BARIS}
                        onSelect={() => simpan(kolom.filter((x) => x.key !== k.key))}
                      >
                        <Trash2 /> Hapus
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <Input
        data-fokus={`pilihan-${item.id}`}
        className="h-9"
        aria-label="Kolom baru"
        placeholder="Tulis nama kolom, lalu Enter"
        maxLength={100}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          tambah(e.currentTarget.value);
          e.currentTarget.value = "";
        }}
      />
      <Saklar
        judul="Dokumen di setiap baris"
        ket="Menambah kolom untuk mengunggah dokumen"
        nilai={!!item.lampiran}
        onUbah={(v) => ubah({ lampiran: v })}
      />
    </Blok>
  );
}

function AturIndikator({ f, item, pilihanDari, ubah }: IsianProps & Ubah) {
  const cfg = item.indikator ?? {};
  const atur = (patch: KonfigIndikator) => ubah({ indikator: { ...cfg, ...patch } });
  return (
    <>
      <Kotak
        label="Satuan"
        nilai={cfg.satuan ?? ""}
        placeholder="Boleh dikosongkan"
        onSimpan={(satuan) => atur({ satuan })}
      />
      <PilihKategori
        label="Diisi oleh paket"
        ket={
          cfg.kategori?.length
            ? "Angkanya diisi di paket berkategori itu."
            : "Belum ada kategori, jadi angkanya diisi di proyek saja."
        }
        pilihan={kategoriPaket(f, pilihanDari)}
        nilai={cfg.kategori ?? []}
        onUbah={(kategori) => atur({ kategori })}
      />
      {!!cfg.kategori?.length && (
        <div className="space-y-1.5">
          <Pilih
            label="Angka totalnya"
            nilai={cfg.gabung ?? "JUMLAH"}
            onUbah={(v) => atur({ gabung: v as KonfigIndikator["gabung"] })}
          >
            <SelectItem value="JUMLAH">Eksisting dan semua paket dijumlahkan</SelectItem>
            <SelectItem value="AKHIR">Nilai dari paket paling akhir</SelectItem>
            <SelectItem value="PROYEK">Tambahannya diisi di proyek</SelectItem>
          </Pilih>
          {cfg.gabung === "AKHIR" && (
            <Kecil>Dipakai paket yang tahunnya paling akhir. Cocok untuk persen dan indeks.</Kecil>
          )}
        </div>
      )}
    </>
  );
}

function AturRasio({ item, ubah, onKelola }: IsianProps & Ubah) {
  const cfg = item.rasio ?? {};
  const kunci = kunciStandar(cfg);
  const atur = (patch: Record<string, string>) => ubah({ rasio: { ...cfg, ...patch } });
  const sumber = (sisi: "pembilang" | "penyebut", label: string) => (
    <Pilih label={label} nilai={cfg[sisi] ?? ""} onUbah={(v) => atur({ [sisi]: v })}>
      {Object.entries(SUMBER_RASIO).map(([h, nama]) => (
        <SelectItem key={h} value={h}>
          {nama}
        </SelectItem>
      ))}
    </Pilih>
  );
  return (
    <Blok>
      <div>
        <h3 className="text-sm font-semibold">Rumus</h3>
        <Kecil>Dihitung otomatis untuk tiap kategori paket Utama. Pengisi tidak mengisi apa pun.</Kecil>
      </div>
      {sumber("pembilang", "Yang dibagi")}
      {sumber("penyebut", "Pembagi")}
      {cfg.pembilang && cfg.pembilang === cfg.penyebut && (
        <Kecil warn>Yang dibagi dan pembaginya sama, jadi hasilnya selalu 1.</Kecil>
      )}
      {!kunci && (cfg.pembilang === "A" || cfg.penyebut === "A") && (
        <Pilih label="Anggaran dihitung dalam" nilai={cfg.satuan ?? "juta"} onUbah={(v) => atur({ satuan: v })}>
          {Object.entries(SATUAN_RP).map(([v, s]) => (
            <SelectItem key={v} value={v}>
              {s.label}
            </SelectItem>
          ))}
        </Pilih>
      )}
      <Pilih
        label="Terpenuhi kalau hasilnya"
        nilai={cfg.operator ?? "<"}
        onUbah={(v) => atur({ operator: v })}
        samping={
          kunci ? (
            <span className="flex shrink-0 items-center px-1 text-sm">standar {kunci.toUpperCase()}</span>
          ) : (
            <Input
              key={item.thresholdValue}
              inputMode="decimal"
              aria-label="Standar"
              className="h-9 w-24 text-right"
              defaultValue={fmtSkor(item.thresholdValue ?? 0)}
              onBlur={(e) => {
                const v = Number(e.target.value.trim().replace(",", ".") || 0);
                if (Number.isNaN(v)) toast.error("Standar harus berupa angka");
                else if (v !== item.thresholdValue) ubah({ thresholdValue: v });
              }}
            />
          )
        }
      >
        {OPERATOR_RASIO.map((op) => (
          <SelectItem key={op} value={op}>
            {SIMBOL_OPERATOR[op]}
          </SelectItem>
        ))}
      </Pilih>
      {kunci && (
        <KotakSumber
          teks={`Nilai dan satuan standar ${kunci.toUpperCase()} diisi di tiap kategori paket`}
          onKelola={() => onKelola("kategoriProyek")}
        />
      )}
    </Blok>
  );
}

const KotakSumber = ({ teks, onKelola }: { teks: string; onKelola?: () => void }) => (
  <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2.5 text-sm">
    {teks}
    {onKelola && (
      <Button variant="outline" onClick={onKelola}>
        Kelola data
      </Button>
    )}
  </div>
);

/** Sumber bertingkat: isian lain yang bisa menentukan daftar pilihannya. */
const calonInduk = (f: FormProyek, item: FormItemNode, sumber: string | null | undefined) => {
  const parent = sumber ? OPTION_SOURCES[sumber]?.parent : undefined;
  if (!parent || parent === "kegiatan") return [];
  return f.tabs.flatMap((t) =>
    t.sections.flatMap((s) =>
      s.items
        .filter((i) => i.id !== item.id && sumberField(i) === parent)
        .map((i) => ({
          key: i.key,
          label: `${i.label}${KEY_PER_TAHUN.has(i.key) ? " tahun pertama" : ""} · ${t.label}`,
        })),
    ),
  );
};

type BarisPilihan = SourceRow & { opsi?: FormItemOption; usang?: boolean };

function AturPilihan({
  f,
  tab,
  bagian,
  item,
  kegiatanId,
  sourceData,
  bobot,
  berskor,
  onKelola,
  onHapus,
}: IsianProps & { bobot: Bobot; berskor: boolean }) {
  const [buka, setBuka] = useState(berskor);
  const { nanti, onCloseAutoFocus } = useSetelahTutup();
  const sumber = item.optionSource ?? (NOMENKLATUR[item.key] ? SOURCE_OF_BAKU[item.key] : null);
  const def = sumber ? OPTION_SOURCES[sumber] : undefined;
  const editor = sumber ? (def?.editor ?? sumber) : "";
  const tetap = PILIHAN_TETAP.has(item.key);
  const diketik = !sumber && !tetap && !BAKU_ITEM_KEYS.has(item.key);
  const centang = item.fieldType === "CHECKBOX";
  const jenisLanjutan = jenisUntuk(tab.key, true);
  const mulaiLanjutan = (fieldType: string, nilai: string) =>
    f.mulaiTambah({ jenis: "isian", sectionId: bagian.id, fieldType, induk: { key: item.key, nilai } });

  const master = item.optionSource
    ? sourceRowsFor(item.key, item.optionSource, sourceData[item.optionSource] ?? [])
    : [];
  // Yang ikut kegiatan dihitung untuk kegiatan ini saja, sama dengan di form.
  const jumlah =
    item.optionSource && def?.rowsBy
      ? def.parent === "kegiatan"
        ? def.rowsBy(sourceData[item.optionSource] ?? [], kegiatanId).length
        : 0
      : master.length;
  const baris: BarisPilihan[] = !item.optionSource
    ? item.options.map((o) => ({ value: o.value, label: o.label, opsi: o }))
    : [
        ...master.map((r) => ({ ...r, opsi: item.options.find((o) => o.value === r.value) })),
        // Pernah diberi bobot, tetapi sudah tidak ada di Master Data.
        ...item.options
          .filter((o) => !def?.rowsBy && master.length && !master.some((r) => r.value === o.value))
          .map((o) => ({ value: o.value, label: o.label, opsi: o, usang: true })),
      ];

  const tambah = (teks: string[]) => {
    const ada = new Set(item.options.map((o) => o.label.trim().toLowerCase()));
    const baru = teks
      .map((t) => t.replace(/\s+/g, " ").trim().slice(0, 255))
      .filter((t) => t && !ada.has(t.toLowerCase()) && ada.add(t.toLowerCase()));
    if (baru.length) f.tambahPilihan(item, baru.map((label) => ({ value: label, label })));
    else if (teks.some((t) => t.trim())) toast.info("Pilihan itu sudah ada");
  };

  const daftar = (
    <ul className="border-t">
      {baris.map((r) => {
        const lanjutan = lanjutanDari(bagian, item).filter((c) =>
          nilaiKondisi(c.conditionValue).includes(r.value),
        );
        const tersembunyi = r.opsi?.isActive === false;
        return (
          <li
            key={r.value}
            data-jatuh="pilihan"
            data-id={r.opsi?.id}
            className="relative border-b py-1 [--garis:-1px]"
          >
            <div className="flex min-h-8 items-center gap-1">
              {diketik && r.opsi && (
                <Pegangan f={f} jenis="pilihan" id={r.opsi.id} nama={r.label} className="h-7 w-5 shrink-0" />
              )}
              <span
                className={cn(
                  "min-w-0 flex-1 text-sm",
                  (tersembunyi || r.usang) && "text-muted-foreground",
                  r.usang && "line-through",
                )}
                title={r.usang ? "Sudah tidak ada di Master Data" : r.label}
              >
                {!item.optionSource && r.opsi ? (
                  <NamaEdit
                    key={r.opsi.id}
                    nama={r.label}
                    potong
                    onSimpan={(label) => f.ubah("pilihan", r.opsi!.id, { label })}
                  />
                ) : (
                  <span className="block truncate">{r.label}</span>
                )}
              </span>
              {tersembunyi && (
                <EyeOff size={14} aria-label="Disembunyikan" className="shrink-0 text-muted-foreground" />
              )}
              {berskor && !r.usang && !tersembunyi && (
                <InputBobot
                  tab={tab}
                  sasaran={{ itemId: item.id, value: r.value, label: r.label }}
                  nilai={r.opsi?.score}
                  bobot={bobot}
                  onSimpan={(score) =>
                    r.opsi
                      ? f.ubah("pilihan", r.opsi.id, { score })
                      : score != null && f.tambahPilihan(item, [{ value: r.value, label: r.label, score }])
                  }
                />
              )}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="shrink-0 text-muted-foreground"
                    aria-label={`Tindakan untuk ${r.label}`}
                  >
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-60 p-1.5"
                  onCloseAutoFocus={onCloseAutoFocus}
                >
                  {!r.usang && (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger className="gap-2.5 px-2.5 py-2">
                        <CornerDownRight className="text-muted-foreground" /> Tambah isian lanjutan
                      </DropdownMenuSubTrigger>
                      <DropdownMenuPortal>
                        <DropdownMenuSubContent className="w-60 p-1.5">
                          {jenisLanjutan.map((j) => (
                            <PilihJenis
                              key={j}
                              jenis={j}
                              onPilih={() => nanti(() => mulaiLanjutan(j, r.value))}
                            />
                          ))}
                        </DropdownMenuSubContent>
                      </DropdownMenuPortal>
                    </DropdownMenuSub>
                  )}
                  {diketik && r.opsi && (
                    <DropdownMenuItem
                      className="gap-2.5 px-2.5 py-2"
                      onSelect={() => f.ubah("pilihan", r.opsi!.id, { isActive: tersembunyi })}
                    >
                      {tersembunyi ? (
                        <Eye className="text-muted-foreground" />
                      ) : (
                        <EyeOff className="text-muted-foreground" />
                      )}
                      {tersembunyi ? "Tampilkan" : "Sembunyikan"}
                    </DropdownMenuItem>
                  )}
                  {(diketik || r.usang) && r.opsi && (
                    <DropdownMenuItem
                      variant="destructive"
                      className="gap-2.5 px-2.5 py-2"
                      onSelect={() => onHapus("pilihan", r.opsi!.id, r.label, lanjutan.length)}
                    >
                      <Trash2 /> Hapus
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {lanjutan.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => f.pilih(c.id)}
                className={cn(TAUTAN, "mb-1 ml-6 max-w-full text-xs")}
              >
                <CornerDownRight size={13} className="shrink-0" aria-hidden />
                <span className="truncate">{c.label}</span>
              </button>
            ))}
          </li>
        );
      })}
    </ul>
  );

  return (
    <Blok>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">
          {sumber || tetap || diketik ? "Pilihan" : "Isian lanjutan"}
        </h3>
        <span className="text-xs text-muted-foreground">
          {diketik ? "Diketik sendiri" : tetap ? "Pilihan bawaan" : jumlah > 0 && `${jumlah} pilihan`}
        </span>
      </div>

      {sumber && (
        <>
          <KotakSumber
            teks={
              SOURCE_EDITORS[editor]
                ? `Dari Master Data › ${def?.label ?? sumber}`
                : "Data referensi resmi, tidak dikelola di aplikasi ini"
            }
            onKelola={SOURCE_EDITORS[editor] ? () => onKelola(editor) : undefined}
          />
          {NOMENKLATUR[item.key] && <Kecil>{NOMENKLATUR[item.key]}</Kecil>}
          {item.optionSource && !!def?.parent && def.parent !== "kegiatan" && (
            <MengikutiIsian f={f} item={item} />
          )}
          {(master.length > 0 || def?.rowsBy) && (
            <button
              type="button"
              aria-expanded={buka}
              className={TAUTAN}
              onClick={() => setBuka(!buka)}
            >
              {buka ? "Tutup daftarnya" : "Lihat daftarnya"}
            </button>
          )}
          {buka && (def?.rowsBy ? <DaftarBertingkat {...{ sumber, sourceData, kegiatanId }} /> : daftar)}
        </>
      )}
      {!sumber && baris.length > 0 && daftar}
      {diketik && (
        <div className="space-y-1.5">
          <Input
            data-fokus={`pilihan-${item.id}`}
            className="h-9"
            aria-label="Pilihan baru"
            placeholder="Tulis pilihan, lalu Enter"
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              tambah([e.currentTarget.value]);
              e.currentTarget.value = "";
            }}
            onPaste={(e) => {
              const teks = e.clipboardData.getData("text").split(/\r?\n/);
              if (teks.filter((t) => t.trim()).length < 2) return;
              e.preventDefault();
              tambah(teks);
            }}
          />
          <Kecil>
            {centang && !baris.length
              ? "Tanpa pilihan, isian ini tampil sebagai satu kotak centang."
              : "Bisa menempel beberapa baris sekaligus."}
          </Kecil>
        </div>
      )}
      {centang && !centangBanyak(item) && !item.conditionItemId && (
        <div className="space-y-1.5">
          {lanjutanDari(bagian, item).map((c) => (
            <button key={c.id} type="button" onClick={() => f.pilih(c.id)} className={cn(TAUTAN, "flex text-xs")}>
              <CornerDownRight size={13} aria-hidden /> {c.label}
            </button>
          ))}
          <TambahIsian
            teks="Isian lanjutan kalau dicentang"
            jenis={jenisLanjutan}
            onPilih={(j) => mulaiLanjutan(j, "true")}
          />
        </div>
      )}
    </Blok>
  );
}

function MengikutiIsian({ f, item }: { f: FormProyek; item: FormItemNode }) {
  const calon = calonInduk(f, item, item.optionSource);
  // Yang diikuti bisa tidak ada: terhapus, atau isian ini diterapkan dari kegiatan lain.
  const diikuti = calon.find((c) => c.key === item.optionParentKey);
  return (
    <>
      <Pilih
        label="Mengikuti isian"
        nilai={diikuti?.key ?? TANPA}
        onUbah={(v) => f.ubah("isian", item.id, { optionParentKey: v === TANPA ? null : v })}
      >
        <SelectItem value={TANPA}>Belum dipilih</SelectItem>
        {calon.map((c) => (
          <SelectItem key={c.key} value={c.key}>
            {c.label}
          </SelectItem>
        ))}
      </Pilih>
      {!diikuti && (
        <Kecil warn>
          {calon.length
            ? "Pilih isian yang diikuti. Tanpa itu, pilihannya kosong di form."
            : "Belum ada isian yang bisa diikuti. Tambahkan dulu isiannya, lalu pilih di sini."}
        </Kecil>
      )}
    </>
  );
}

const NAMA_SUMBER: Record<string, string> = {
  ro: "RO",
  komponen: "Komponen",
  indikatorRo: "Indikator RO",
  satuanRo: "Satuan",
  satuanKomponen: "Satuan",
  satuanIro: "Satuan",
};
/** Isi sumber yang bergantung pada kegiatan atau isian lain, untuk dilihat saja. */
function DaftarBertingkat({
  sumber,
  sourceData,
  kegiatanId,
}: {
  sumber: string;
  sourceData: Record<string, any[]>;
  kegiatanId: string;
}) {
  const isi = (src: string, induk: string) =>
    OPTION_SOURCES[src].rowsBy?.(sourceData[src] ?? [], induk) ?? [];
  const semua = (src: string): SourceRow[] => {
    const parent = OPTION_SOURCES[src].parent!;
    return parent === "kegiatan" ? isi(src, kegiatanId) : semua(parent).flatMap((r) => isi(src, r.value));
  };
  // Label RO: "7691 · CBG · 003  Nama" -> kode di atas, nama di bawah.
  const teks = (label: string) => {
    const [kode, ...nama] = label.split("  ");
    return nama.length ? (
      <>
        <span className="block text-xs text-muted-foreground">{kode}</span>
        {nama.join("  ")}
      </>
    ) : (
      label
    );
  };
  const parent = OPTION_SOURCES[sumber].parent!;
  const baris = parent === "kegiatan" ? semua(sumber) : semua(parent);
  return (
    <div className="space-y-1.5">
      {parent !== "kegiatan" && (
        <Kecil>
          {NAMA_SUMBER[sumber]} per {NAMA_SUMBER[parent]}
        </Kecil>
      )}
      <ul className="max-h-96 divide-y overflow-y-auto border-y text-sm">
        {baris.map((r) => {
          if (parent === "kegiatan")
            return (
              <li key={r.value} className="py-2">
                {teks(r.label)}
              </li>
            );
          const anak = isi(sumber, r.value);
          return (
            <li key={r.value} className="py-2">
              <details className="group/rincian">
                <summary className="flex cursor-pointer list-none items-start gap-1.5">
                  <ChevronDown
                    size={14}
                    aria-hidden
                    className="mt-0.5 shrink-0 -rotate-90 transition-transform group-open/rincian:rotate-0"
                  />
                  <span className="min-w-0 flex-1">{teks(r.label)}</span>
                  <span className={cn("shrink-0 text-xs", anak.length ? "text-muted-foreground" : "text-warn-ink")}>
                    {anak.length || "belum ada"}
                  </span>
                </summary>
                <ul className="mt-1 space-y-1 pl-5 text-xs text-muted-foreground">
                  {anak.map((a) => (
                    <li key={a.value}>{a.label}</li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AturLainnya({
  f,
  tab,
  bagian,
  item,
  lainnya,
  lebar,
  pilihanDari,
  ubah,
}: IsianProps & Ubah & { lainnya: BukaLainnya; lebar: React.ReactNode }) {
  const bawaan = BAKU_ITEM_KEYS.has(item.key);
  const inti = PEMAKETAN_INTI_KEYS.has(item.key);
  const khusus = ["RASIO", "INDIKATOR"].includes(item.fieldType);
  const berpilihan = item.fieldType === "DROPDOWN" || item.fieldType === "CHECKBOX";
  const induk = bagian.items.find((p) => p.key === item.conditionItemId);
  const cfg = item.indikator ?? {};

  // Rasio, indikator, dan isian paket hanya bisa di tabnya sendiri.
  const tetapDiTab = inti || khusus || !!bagian.perPaket;
  const tujuan = f.tabs
    .filter((t) => t.id === tab.id || !tetapDiTab)
    .map((t) => ({
      tab: t,
      bagian: t.sections.filter(
        (s) =>
          s.id === bagian.id ||
          (bagianPerTahun(s) === bagianPerTahun(bagian) &&
            (t.id === tab.id ? !inti || !!s.perPaket === !!bagian.perPaket : !s.perPaket)),
      ),
    }))
    .filter((t) => t.bagian.length);

  const turunan = turunanDari(bagian, item);
  const pemicu = bagian.items.filter(
    (i) =>
      i.id !== item.id &&
      !turunan.includes(i) &&
      ["DROPDOWN", "CHECKBOX"].includes(i.fieldType) &&
      pilihanDari(i).length,
  );
  const bisaBersyarat = !khusus && !ALWAYS_REQUIRED_BAKU_KEYS.has(item.key) && (!!induk || pemicu.length > 0);
  const nilaiSyarat = nilaiKondisi(item.conditionValue);
  const pilihanSyarat = induk ? pilihanDari(induk) : [];

  const { cari, ...teksLain } = teksBagian(item);
  const teksKecil: Record<string, string> =
    cari && pilihanDari(item).length > DAFTAR_PANJANG ? { cari, ...teksLain } : teksLain;
  const isi = [
    lebar && "lebar",
    indikator(item) && "kolom eksisting, cara menghitung total",
    !induk && "letak",
    !bawaan && !khusus && "jenis isian",
    !bawaan && berpilihan && "sumber pilihan",
    bisaBersyarat && "syarat tampil",
    Object.keys(teksKecil).length > 0 && "teks kecil",
  ].filter((x): x is string => !!x);
  if (!isi.length) return null;
  const kalimat = isi.length > 1 ? `${isi.slice(0, -1).join(", ")}${isi.length > 2 ? "," : ""} dan ${isi.at(-1)}` : isi[0];

  return (
    <Lainnya isi={kalimat[0].toUpperCase() + kalimat.slice(1)} buka={lainnya}>
      {lebar}
      {indikator(item) && (
        <>
          <Saklar
            judul="Punya kolom eksisting"
            nilai={!cfg.tanpaEksisting}
            onUbah={(v) => ubah({ indikator: { ...cfg, tanpaEksisting: !v } })}
          />
          {!nilaiAkhir(cfg) && (
            <Saklar
              judul="Angka dari paket mengurangi"
              ket="Total = eksisting dikurangi angka dari paket"
              nilai={!!cfg.turun}
              onUbah={(v) => ubah({ indikator: { ...cfg, turun: v } })}
            />
          )}
        </>
      )}
      {!induk && (
        <Pilih
          label="Letak"
          nilai={bagian.id}
          onUbah={(v) => f.lepas("isian", item.id, `akhir:${v}`, true)}
          samping={<TombolGeser f={f} jenis="isian" id={item.id} />}
        >
          {tujuan.map((t) => (
            <SelectGroup key={t.tab.id}>
              <SelectLabel>{t.tab.label}</SelectLabel>
              {t.bagian.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                  {t.tab.key === "pemaketan" && (s.perPaket ? " (di setiap paket)" : " (sekali per proyek)")}
                  {(t.tab.isActive === false || s.isActive === false) && " (disembunyikan)"}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </Pilih>
      )}
      {!bawaan && !khusus && (
        <Pilih
          label="Jenis isian"
          nilai={item.fieldType}
          onUbah={(v) =>
            ubah({
              fieldType: v,
              ...(!["DROPDOWN", "CHECKBOX"].includes(v) && item.optionSource
                ? { optionSource: null, optionParentKey: null }
                : {}),
              ...(v === "DAFTAR" && !item.konfig ? BAWAAN.DAFTAR : {}),
            })
          }
        >
          {jenisUntuk(tab.key, true).map((j) => (
            <SelectItem key={j} value={j}>
              {JENIS_ISIAN[j].nama}
            </SelectItem>
          ))}
        </Pilih>
      )}
      {!bawaan && berpilihan && (
        <Pilih
          label="Isi pilihan dari"
          nilai={item.optionSource ?? KETIK}
          onUbah={(v) => {
            const optionSource = v === KETIK ? null : v;
            const calon = calonInduk(f, item, optionSource);
            ubah({ optionSource, optionParentKey: calon.length === 1 ? calon[0].key : null });
          }}
        >
          <SelectItem value={KETIK}>Diketik sendiri</SelectItem>
          <SelectGroup>
            <SelectLabel>Master Data</SelectLabel>
            {Object.entries(OPTION_SOURCES)
              .filter(([, d]) => d.endpoint)
              .map(([k, d]) => (
                <SelectItem key={k} value={k}>
                  {d.label}
                </SelectItem>
              ))}
          </SelectGroup>
        </Pilih>
      )}
      {bisaBersyarat && (
        <div className="space-y-2">
          <Pilih
            label="Muncul kalau"
            nilai={induk?.key ?? TANPA}
            onUbah={(v) => {
              const baru = pemicu.find((i) => i.key === v);
              ubah({
                conditionItemId: baru?.key ?? null,
                conditionValue: baru ? JSON.stringify([pilihanDari(baru)[0].value]) : null,
              });
            }}
          >
            <SelectItem value={TANPA}>Selalu tampil</SelectItem>
            {(induk && !pemicu.includes(induk) ? [induk, ...pemicu] : pemicu).map((i) => (
              <SelectItem key={i.id} value={i.key}>
                {i.label}
              </SelectItem>
            ))}
          </Pilih>
          {induk && !nilaiSyarat.length && (
            <Kecil warn>Belum terhubung ke pilihan mana pun, jadi tidak pernah muncul di form.</Kecil>
          )}
          {induk && (
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {pilihanSyarat.map((o) => {
                const dipilih = nilaiSyarat.includes(o.value);
                return (
                  <label key={o.value} className="flex cursor-pointer items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      checked={dipilih}
                      // Minimal satu; untuk melepas semuanya ada "Selalu tampil".
                      disabled={dipilih && nilaiSyarat.length === 1}
                      onChange={() =>
                        ubah({
                          conditionValue: JSON.stringify(
                            dipilih ? nilaiSyarat.filter((x) => x !== o.value) : [...nilaiSyarat, o.value],
                          ),
                        })
                      }
                    />
                    {o.label}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
      {Object.entries(teksKecil).map(([kunci, teksBawaan]) => (
        <Kotak
          key={kunci}
          label={`Teks “${teksBawaan}”`}
          nilai={item.subLabels?.[kunci] ?? ""}
          placeholder={teksBawaan}
          onSimpan={(v) => {
            const baru = { ...item.subLabels };
            if (v) baru[kunci] = v;
            else delete baru[kunci];
            ubah({ subLabels: baru });
          }}
        />
      ))}
    </Lainnya>
  );
}
const indikator = (item: FormItemNode) => item.fieldType === "INDIKATOR";

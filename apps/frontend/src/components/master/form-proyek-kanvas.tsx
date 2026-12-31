"use client";

import { useRef, useState } from "react";
import { ChevronDown, EyeOff, GripVertical, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { bagianPerTahun } from "@/components/proyek/paket-template";
import { SectionHeader, type FormItemNode } from "@/components/proyek/proyek-form-dialog";
import { TabelIndikator } from "@/components/proyek/tabel-indikator";
import { nilaiKondisi } from "@/lib/form-condition";
import { GRID_FORM, ikonTab, jorokTab, KELAS_LANJUTAN, kelasLebar } from "@/lib/form-item-width";
import { mulaiSeret } from "@/lib/seret";
import { cn } from "@/lib/utils";
import { IsiMati, KonteksNama, NamaEdit } from "./nama-isian";
import {
  akarDari,
  ID_DRAF,
  isianDraf,
  JENIS_ISIAN,
  jenisUntuk,
  lanjutanDari,
  type Bagian,
  type Draf,
  type FormProyek,
  type Jenis,
} from "./use-form-proyek";

export type PilihanDari = (item: FormItemNode) => { value: string; label: string }[];
interface Props {
  f: FormProyek;
  /** Isian persis seperti di form pengisi (renderItem milik ProyekFormDialog). */
  gambar: (item: FormItemNode) => React.ReactNode;
  pilihanDari: PilihanDari;
}

const aktif = (x: { isActive?: boolean }) => x.isActive !== false;
export const TAUTAN =
  "inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Tombol berpasangan: satu yang menyala. */
export function Segmen<T extends string | boolean>({
  label,
  pilihan,
  nilai,
  onPilih,
  disabled,
  className,
}: {
  label: string;
  pilihan: (readonly [T, string])[];
  nilai: T;
  onPilih: (v: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex overflow-hidden rounded-lg border border-input bg-card", className)}
    >
      {pilihan.map(([v, teks]) => (
        <button
          key={teks}
          type="button"
          aria-pressed={nilai === v}
          disabled={disabled}
          onClick={() => nilai !== v && onPilih(v)}
          className={cn(
            "h-9 flex-1 px-3.5 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed",
            nilai === v
              ? "bg-foreground font-medium text-background"
              : "hover:bg-accent disabled:text-muted-foreground",
          )}
        >
          {teks}
        </button>
      ))}
    </div>
  );
}

/** Gagang untuk memindah: diseret, atau tombol panah di keyboard. */
export function Pegangan({
  f,
  jenis,
  id,
  nama,
  className,
}: {
  f: FormProyek;
  jenis: Jenis;
  id: string;
  nama: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-fokus={`pegangan-${id}`}
      title="Seret untuk memindah"
      aria-label={`Pindahkan ${nama}: seret, atau pakai tombol panah`}
      className={cn(
        "flex cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground select-none hover:text-primary focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing",
        "scroll-m-6 max-xl:scroll-mb-[calc(45vh+7rem)]",
        className,
      )}
      onPointerDown={(e) => mulaiSeret(e, jenis, id, nama, (d, s) => f.lepas(jenis, id, d, s))}
      onKeyDown={(e) => {
        const arah = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
        if (!arah) return;
        e.preventDefault();
        f.fokus.current = `pegangan-${id}`;
        f.geser(jenis, id, arah as -1 | 1);
      }}
    >
      <GripVertical size={14} aria-hidden />
    </button>
  );
}

/** Pilihan menu yang memindah kursor (menambah isian) dikerjakan setelah
 * menunya tertutup; sebelum itu menunya masih merebut fokus. */
export function useSetelahTutup() {
  const kerja = useRef<(() => void) | null>(null);
  return {
    nanti: (k: () => void) => {
      kerja.current = k;
    },
    onCloseAutoFocus: (e: Event) => {
      if (!kerja.current) return;
      e.preventDefault();
      kerja.current();
      kerja.current = null;
    },
  };
}

/** Menu jenis isian; yang dipilih langsung muncul di form, siap diberi nama. */
export function TambahIsian({
  teks,
  jenis,
  onPilih,
  className,
}: {
  teks: string;
  jenis: string[];
  onPilih: (jenis: string) => void;
  className?: string;
}) {
  const { nanti, onCloseAutoFocus } = useSetelahTutup();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn(TAUTAN, className)}>
        <Plus size={14} aria-hidden /> {teks}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-66 p-1.5" onCloseAutoFocus={onCloseAutoFocus}>
        {jenis.map((j) => (
          <PilihJenis key={j} jenis={j} onPilih={() => nanti(() => onPilih(j))} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
export function PilihJenis({ jenis, onPilih }: { jenis: string; onPilih: () => void }) {
  const { nama, contoh, ikon: Ikon } = JENIS_ISIAN[jenis];
  return (
    <DropdownMenuItem className="gap-2.5 px-2.5 py-2" onSelect={onPilih}>
      <Ikon className="text-muted-foreground" aria-hidden />
      {nama}
      {contoh && <span className="ml-auto text-xs text-muted-foreground">{contoh}</span>}
    </DropdownMenuItem>
  );
}

function TombolSembunyi({
  teks,
  buka,
  onBuka,
}: {
  teks: string;
  buka: boolean;
  onBuka: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={buka}
      onClick={onBuka}
      className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <EyeOff size={14} aria-hidden /> {teks} disembunyikan
      <ChevronDown size={14} aria-hidden className={cn("transition-transform", buka && "rotate-180")} />
    </button>
  );
}

/**
 * "Atur form": form pengisi yang bisa diatur langsung di tempatnya. Nama
 * diklik untuk diganti, isian diseret untuk dipindah, dan yang diklik diatur
 * di panel kanan (form-proyek-panel.tsx).
 */
export function FormProyekKanvas({ f, gambar, pilihanDari }: Props) {
  const tab = f.tab!;
  const pemaketan = tab.key === "pemaketan";
  const [bukaSembunyi, setBukaSembunyi] = useState(false);
  const bagian = tab.sections.filter((b) => !pemaketan || !!b.perPaket === f.perPaket);
  const tampil = bagian.filter(aktif);
  const sembunyi = bagian.filter((b) => !aktif(b));
  // Form baru menulis judul bagian kalau isinya lebih dari satu; di jendela
  // paket judulnya selalu ada.
  const adaJudul =
    (pemaketan && f.perPaket) || tampil.filter((b) => b.items.some(aktif)).length > 1;

  const nama = (item: { id: string; label: string }) =>
    item.id === ID_DRAF ? (
      <NamaEdit
        nama={item.label}
        mulai={!item.label}
        placeholder="Tulis nama isian"
        onSimpan={f.tambah}
        onBatal={f.batalTambah}
      />
    ) : (
      <NamaEdit nama={item.label} onSimpan={(label) => f.ubah("isian", item.id, { label })} />
    );

  return (
    <KonteksNama.Provider value={nama}>
      <div className="rounded-[14px] border border-input bg-card px-6 pt-2 pb-6">
        <DeretanTab f={f} />
        <div className="space-y-6 pt-5">
          <div className="space-y-3">
            <div className="cursor-pointer" onClick={() => f.pilih(null)}>
              <SectionHeader
                icon={ikonTab(tab.key)}
                title={
                  <NamaEdit
                    key={tab.id}
                    nama={tab.label}
                    maxLength={150}
                    onSimpan={(label) => f.ubah("tab", tab.id, { label })}
                  />
                }
                description={tab.description}
              />
            </div>
            {!aktif(tab) && (
              <Catatan>
                Tab ini disembunyikan dari form.{" "}
                <button
                  type="button"
                  className="font-medium underline underline-offset-2"
                  onClick={() => f.ubah("tab", tab.id, { isActive: true })}
                >
                  Tampilkan
                </button>
              </Catatan>
            )}
            {tab.key === "lokasi" && adaJudul && (
              <p className="text-xs text-muted-foreground sm:pl-12">
                Di form, tiap bagian tab ini jadi satu tombol, dan isinya tampil setelah tombolnya diklik.
              </p>
            )}
            {pemaketan && (
              <div className="pl-12">
                <Segmen
                  label="Isian yang dilihat"
                  pilihan={[
                    [false, "Sekali per proyek"],
                    [true, "Di setiap paket"],
                  ]}
                  nilai={f.perPaket}
                  onPilih={f.setPerPaket}
                />
              </div>
            )}
          </div>

          {tampil.map((b) => (
            <BagianForm
              key={b.id}
              {...{ f, gambar, pilihanDari }}
              bagian={b}
              judulTampil={adaJudul}
            />
          ))}
          {f.draf?.jenis === "bagian" && (
            <p className={cn(jorokTab(tab.key), "text-sm font-semibold")}>
              <NamaEdit
                nama={f.draf.label ?? ""}
                mulai={!f.draf.label}
                placeholder="Tulis nama bagian"
                maxLength={150}
                onSimpan={f.tambah}
                onBatal={f.batalTambah}
              />
            </p>
          )}
          {!tampil.some((b) => b.items.length) && !f.draf && (
            <p className={cn(jorokTab(tab.key), "text-sm text-muted-foreground")}>
              Tab ini baru tampil di form setelah ada isiannya.
            </p>
          )}

          <div className={cn(jorokTab(tab.key), "flex flex-wrap gap-x-5 gap-y-2 border-t pt-4")}>
            <button type="button" className={TAUTAN} onClick={() => f.mulaiTambah({ jenis: "bagian" })}>
              <Plus size={14} aria-hidden /> Tambah bagian
            </button>
            {sembunyi.length > 0 && (
              <TombolSembunyi
                teks={`${sembunyi.length} bagian`}
                buka={bukaSembunyi}
                onBuka={() => setBukaSembunyi(!bukaSembunyi)}
              />
            )}
          </div>
          {sembunyi
            // Yang sedang diatur tetap terlihat walau daftarnya ditutup.
            .filter((b) => bukaSembunyi || b.id === f.terpilih || b.items.some((i) => i.id === f.terpilih))
            .map((b) => (
              <BagianForm key={b.id} {...{ f, gambar, pilihanDari }} bagian={b} judulTampil />
            ))}
        </div>
      </div>
    </KonteksNama.Provider>
  );
}

const Catatan = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-lg bg-warn/12 px-4 py-2.5 text-sm text-warn-ink">{children}</p>
);

function DeretanTab({ f }: { f: FormProyek }) {
  return (
    <nav aria-label="Tab form" className="flex flex-wrap gap-x-1 border-b">
      {f.tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          data-jatuh="tab"
          data-id={t.id}
          data-fokus={`pegangan-${t.id}`}
          aria-current={t.id === f.tab?.id ? "true" : undefined}
          onPointerDown={(e) =>
            mulaiSeret(e, "tab", t.id, t.label, (d, s) => f.lepas("tab", t.id, d, s))
          }
          onClick={() => f.bukaTab(t.key)}
          className={cn(
            "relative -mb-px flex h-11 touch-pan-y items-center gap-1.5 border-b-2 px-2.5 text-sm font-medium transition-colors [--garis:-3px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            t.id === f.tab?.id
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
            !aktif(t) && "font-normal italic",
          )}
        >
          {!aktif(t) && <EyeOff size={14} aria-label="Disembunyikan:" />}
          {t.label}
        </button>
      ))}
      {f.draf?.jenis === "tab" && (
        <span className="flex h-11 items-center px-2.5 text-sm font-medium">
          <NamaEdit
            nama={f.draf.label ?? ""}
            mulai={!f.draf.label}
            placeholder="Tulis nama tab"
            maxLength={150}
            onSimpan={f.tambah}
            onBatal={f.batalTambah}
          />
        </span>
      )}
      <button
        type="button"
        aria-label="Tambah tab"
        onClick={() => f.mulaiTambah({ jenis: "tab" })}
        className="flex h-11 items-center gap-1.5 px-2.5 text-sm font-medium hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <Plus size={15} aria-hidden /> Tab
      </button>
    </nav>
  );
}

function BagianForm({
  f,
  bagian,
  judulTampil,
  gambar,
  pilihanDari,
}: Props & {
  bagian: Bagian;
  /** Judulnya ikut tampil di form pengisi. */
  judulTampil: boolean;
}) {
  const [bukaSembunyi, setBukaSembunyi] = useState(false);
  const tab = f.tab!;
  const kinerja = tab.key === "kinerja";
  const tahunan = bagianPerTahun(bagian);
  const jorok = jorokTab(tab.key);
  const dipilih = f.terpilih === bagian.id && !f.draf;
  const sembunyi = bagian.items.filter((i) => !aktif(i));
  const lihatSembunyi = bukaSembunyi || sembunyi.some((i) => i.id === f.terpilih);

  const draf = f.draf?.jenis === "isian" && f.draf.sectionId === bagian.id ? f.draf : null;
  const drafIsian = draf && isianDraf(draf);
  const tambah = (fieldType: string, induk?: Extract<Draf, { jenis: "isian" }>["induk"]) =>
    f.mulaiTambah({ jenis: "isian", sectionId: bagian.id, fieldType, induk });

  const isian = [...akarDari(bagian).filter(aktif), ...(drafIsian && !draf.induk ? [drafIsian] : [])];
  const indikator = isian.filter((i) => i.fieldType === "INDIKATOR");

  const labelNilai = (item: FormItemNode | undefined, nilai: string | null | undefined) =>
    nilaiKondisi(nilai).map(
      (v) => (item && pilihanDari(item).find((o) => o.value === v)?.label) ?? v,
    );
  const semuaIsian = f.tabs.flatMap((t) => t.sections.flatMap((s) => s.items));
  const kategoriPaket = semuaIsian.find((i) => i.key === "paketKategori");
  const pengisi = (item: FormItemNode) => {
    const [satu, ...lain] = labelNilai(
      kategoriPaket,
      JSON.stringify(item.indikator?.kategori ?? []),
    );
    if (!satu) return "Diisi di proyek saja";
    return `Paket ${satu}${lain.length ? ` dan ${lain.length} lainnya` : ""}`;
  };

  /** Satu isian beserta isian lanjutannya, bertingkat seperti di form. */
  const kotak = (item: FormItemNode, induk?: FormItemNode, tingkat = 0): React.ReactNode[] => {
    const terpilih = f.terpilih === item.id && !f.draf;
    const baru = item.id === ID_DRAF;
    const nilai = labelNilai(induk, item.conditionValue ?? (baru && draf?.induk ? draf.induk.nilai : null));
    const satuCentang = induk?.fieldType === "CHECKBOX" && nilai[0] === "Dicentang";
    return [
      <div
        key={item.id}
        data-jatuh={induk || baru ? undefined : "isian"}
        data-id={item.id}
        onClick={baru ? undefined : () => f.pilih(item.id)}
        style={tingkat > 1 ? { marginLeft: (tingkat - 1) * 16 } : undefined}
        className={cn(
          "group/isian relative min-w-0 cursor-pointer before:pointer-events-none before:absolute before:-inset-1.5 before:rounded-[10px] before:border before:border-transparent before:transition-colors",
          induk ? KELAS_LANJUTAN : kelasLebar(item),
          terpilih || baru
            ? "before:border-2 before:border-primary"
            : "hover:before:border-primary/45 focus-within:before:border-primary/45",
        )}
      >
        {induk && (
          <p className={cn("mb-1.5 text-xs", nilai.length ? "text-muted-foreground" : "text-warn-ink")}>
            {satuCentang
              ? `Muncul kalau ${induk.label} dicentang`
              : nilai.length
                ? `Muncul kalau “${nilai.join("” atau “")}” ${induk.fieldType === "CHECKBOX" ? "dicentang" : "dipilih"}`
                : "Belum terhubung ke pilihan mana pun, jadi tidak pernah muncul di form"}
          </p>
        )}
        {!induk && !baru && (
          <Pegangan
            f={f}
            jenis="isian"
            id={item.id}
            nama={item.label}
            className={cn(
              "absolute -top-[17px] right-2 z-10 h-5.5 w-7 border bg-card opacity-0 transition-opacity group-hover/isian:opacity-100 focus-visible:opacity-100",
              terpilih ? "border-primary text-primary opacity-100" : "border-primary/45",
            )}
          />
        )}
        <IsiMati>{gambar(item)}</IsiMati>
      </div>,
      ...lanjutanDari(bagian, item)
        .filter(aktif)
        .flatMap((c) => kotak(c, item, tingkat + 1)),
      ...(drafIsian && draf.induk?.key === item.key ? kotak(drafIsian, item, tingkat + 1) : []),
    ];
  };

  const barisIndikator = (item: FormItemNode, kelas: string, isi: React.ReactNode) => {
    const baru = item.id === ID_DRAF;
    return (
      <div
        key={item.id}
        data-jatuh={baru ? undefined : "isian"}
        data-id={item.id}
        onClick={baru ? undefined : () => f.pilih(item.id)}
        className={cn(
          "relative cursor-pointer border-b transition-colors [--garis:-1px] last:border-b-0",
          f.terpilih === item.id || baru ? "bg-primary-soft" : "hover:bg-primary-soft/50",
        )}
      >
        {!baru && (
          <Pegangan
            f={f}
            jenis="isian"
            id={item.id}
            nama={item.label}
            className="absolute top-2 left-1.5 h-6 w-5"
          />
        )}
        <IsiMati className={cn(kelas, "[&>:first-child]:pl-4")}>{isi}</IsiMati>
      </div>
    );
  };

  return (
    <section
      aria-label={bagian.label}
      data-jatuh="bagian"
      data-id={bagian.id}
      className={cn(
        jorok,
        "relative space-y-3 [--garis:-13px]",
        dipilih &&
          "before:pointer-events-none before:absolute before:-inset-y-2.5 before:-right-2.5 before:rounded-[10px] before:border-2 before:border-primary",
        dipilih && (jorok ? "before:left-9.5" : "before:-left-2.5"),
      )}
    >
      <div
        onClick={() => f.pilih(bagian.id)}
        className="group/bagian relative flex cursor-pointer flex-wrap items-baseline gap-x-2.5 gap-y-0.5"
      >
        <Pegangan
          f={f}
          jenis="bagian"
          id={bagian.id}
          nama={bagian.label}
          className={cn(
            "absolute -left-6 h-5 w-5 self-center opacity-0 transition-opacity group-hover/bagian:opacity-100 focus-visible:opacity-100",
            dipilih && "text-primary opacity-100",
          )}
        />
        <h3 className={cn("text-sm font-semibold", !judulTampil && "text-muted-foreground")}>
          <NamaEdit
            nama={bagian.label}
            maxLength={150}
            onSimpan={(label) => f.ubah("bagian", bagian.id, { label })}
          />
        </h3>
        {!judulTampil && (
          <span className="text-xs text-muted-foreground">
            Judul ini baru tampil di form kalau ada dua bagian yang berisi
          </span>
        )}
        {!aktif(bagian) && (
          <span className="text-xs text-muted-foreground">
            Disembunyikan ·{" "}
            <button
              type="button"
              className="font-medium text-primary-ink hover:underline"
              onClick={(e) => {
                e.stopPropagation();
                f.ubah("bagian", bagian.id, { isActive: true });
              }}
            >
              Tampilkan
            </button>
          </span>
        )}
        {bagian.conditionItemId && (
          <p className="w-full text-xs text-muted-foreground">
            Hanya muncul untuk{" "}
            {labelNilai(
              semuaIsian.find((i) => i.key === bagian.conditionItemId),
              bagian.conditionValue,
            ).join(" atau ") || "(belum dipilih)"}
          </p>
        )}
      </div>

      {isian.length > 0 && (
        <div className={cn(tahunan && "rounded-lg border p-3")}>
          {tahunan && (
            // Kepala kotak tahun, seperti di jendela paket.
            <p className="mb-3 flex items-center gap-2 text-sm">
              <span className="font-semibold">Pilih tahun</span>
              <ChevronDown size={16} className="text-muted-foreground" aria-hidden />
              <span className="ml-auto text-muted-foreground tabular-nums">Rp 0</span>
            </p>
          )}
          <div className={GRID_FORM}>
            {isian.flatMap<React.ReactNode>((item) =>
              item.fieldType !== "INDIKATOR"
                ? kotak(item)
                : // Indikator satu bagian = satu tabel, seperti di form.
                  item !== indikator[0]
                  ? []
                  : [
                      <div key="indikator" className="col-span-full">
                        <TabelIndikator
                          items={indikator}
                          nilai={{}}
                          paket={[]}
                          onChange={() => {}}
                          keterangan={pengisi}
                          baris={barisIndikator}
                        />
                      </div>,
                    ],
            )}
          </div>
        </div>
      )}

      <div
        data-jatuh="isian"
        data-id={`akhir:${bagian.id}`}
        className="relative flex flex-wrap items-center gap-x-5 gap-y-2 [--garis:-6px]"
      >
        {kinerja && (
          <button type="button" className={TAUTAN} onClick={() => tambah("INDIKATOR")}>
            <Plus size={14} aria-hidden /> Tambah indikator
          </button>
        )}
        {tahunan ? (
          <p className="text-xs text-muted-foreground">Kotak ini diulang untuk tiap tahun paket</p>
        ) : (
          <TambahIsian
            teks={kinerja ? "Isian lain" : "Tambah isian"}
            jenis={jenisUntuk(tab.key).filter((j) => j !== "INDIKATOR")}
            onPilih={tambah}
            className={kinerja ? "font-normal text-muted-foreground" : undefined}
          />
        )}
        {sembunyi.length > 0 && (
          <TombolSembunyi
            teks={`${sembunyi.length} isian`}
            buka={lihatSembunyi}
            onBuka={() => setBukaSembunyi(!lihatSembunyi)}
          />
        )}
      </div>
      {lihatSembunyi && (
        <ul className="divide-y rounded-lg border">
          {sembunyi.map((i) => (
            <li
              key={i.id}
              className={cn(
                "flex items-center gap-3 px-3 py-2 text-sm",
                f.terpilih === i.id && "bg-primary-soft",
              )}
            >
              <button
                type="button"
                onClick={() => f.pilih(i.id)}
                className="min-w-0 flex-1 truncate text-left hover:underline"
              >
                {i.label}
              </button>
              <span className="shrink-0 text-xs text-muted-foreground">
                {JENIS_ISIAN[i.fieldType]?.nama}
              </span>
              <button
                type="button"
                aria-label={`Tampilkan ${i.label}`}
                onClick={() => f.ubah("isian", i.id, { isActive: true })}
                className="shrink-0 text-xs font-medium text-primary-ink hover:underline"
              >
                Tampilkan
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

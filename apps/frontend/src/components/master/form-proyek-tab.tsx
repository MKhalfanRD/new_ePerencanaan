"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProyekFormDialog } from "@/components/proyek/proyek-form-dialog";
import api from "@/lib/api";
import { SOURCE_EDITORS } from "@/lib/option-source-editors";
import { OPTION_SOURCES, sourceRowsFor, useSourceData } from "@/lib/option-sources";
import { cn } from "@/lib/utils";
import {
  DialogHapus,
  DialogSalin,
  DialogTerapkan,
  type Hapus,
  type Kegiatan,
  type Terapkan,
} from "./form-proyek-dialog";
import { FormProyekKanvas, Segmen, type PilihanDari } from "./form-proyek-kanvas";
import { FormProyekPanel, type PanelProps } from "./form-proyek-panel";
import { useFormProyek } from "./use-form-proyek";

/**
 * Master Data › Form Proyek. "Atur form" menampilkan form pengisi yang bisa
 * diatur langsung (form-proyek-kanvas.tsx) dengan panel pengaturan di kanan;
 * "Coba isi form" menampilkan form yang sama untuk dicoba.
 */
export function FormProyekTab({ initialKegiatanId }: { initialKegiatanId?: string } = {}) {
  const [daftar, setDaftar] = useState<Kegiatan[]>([]);
  const [kegiatanId, setKegiatanId] = useState("");
  const [mode, setMode] = useState<"atur" | "isi">("atur");
  const [salin, setSalin] = useState(false);
  const [terapkan, setTerapkan] = useState<Terapkan | null>(null);
  const [hapus, setHapus] = useState<Hapus | null>(null);
  // Editor Master Data yang dibuka dari panel; ditutup = daftarnya dimuat ulang.
  const [kelola, setKelola] = useState<string | null>(null);
  const [versiMaster, setVersiMaster] = useState(0);
  const sourceData = useSourceData(Object.keys(OPTION_SOURCES), versiMaster);
  const f = useFormProyek(kegiatanId);

  useEffect(() => {
    api.get("/master/kegiatan").then((res) => {
      setDaftar(res.data);
      setKegiatanId((id) => id || initialKegiatanId || res.data[0]?.id || "");
    });
  }, []);

  // Yang baru ditambah atau dipindah lewat keyboard tetap memegang fokus.
  useEffect(() => {
    const el =
      f.fokus.current && document.querySelector<HTMLElement>(`[data-fokus="${f.fokus.current}"]`);
    if (!el) return;
    f.fokus.current = "";
    el.focus();
  });

  // Yang dipilih selalu terlihat, juga setelah Urungkan atau saat panelnya di
  // bawah layar, dan panelnya mulai dari atas lagi.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
    document
      .querySelector(`[data-fokus="pegangan-${f.terpilih}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [f.terpilih]);

  useEffect(() => {
    const tekan = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;
      // Selagi mengetik, Ctrl+Z milik kotak teksnya.
      const mengetik = "input:not([type=checkbox], [type=radio]), textarea, [role=dialog]";
      if (mode !== "atur" || (e.target as Element).closest?.(mengetik)) return;
      e.preventDefault();
      f.urungkan();
    };
    window.addEventListener("keydown", tekan);
    return () => window.removeEventListener("keydown", tekan);
  });

  const kosong = !!f.form && !f.form.gagal && f.tabs.every((t) => !t.sections.length);
  // Tanpa isian bawaan ini form belum bisa dipakai membuat proyek.
  const kurang =
    !!f.form &&
    !kosong &&
    !f.tabs.some((t) => t.sections.some((s) => s.items.some((i) => i.key === "projectName")));

  const pilihanDari: PilihanDari = (item) => {
    const def = item.optionSource ? OPTION_SOURCES[item.optionSource] : undefined;
    if (item.optionSource) {
      const data = sourceData[item.optionSource] ?? [];
      return def?.rowsBy
        ? def.parent === "kegiatan"
          ? def.rowsBy(data, kegiatanId)
          : []
        : sourceRowsFor(item.key, item.optionSource, data);
    }
    if (item.options.length)
      return item.options.filter((o) => o.isActive !== false).map(({ value, label }) => ({ value, label }));
    return item.fieldType === "CHECKBOX" ? [{ value: "true", label: "Dicentang" }] : [];
  };

  const mintaHapus: PanelProps["onHapus"] = async (jenis, id, label, ikut = 0) => {
    // Tab yang bisa dihapus sudah pasti kosong.
    const res =
      jenis !== "tab" && (await api.get(`/master/form-jawaban/${jenis}/${id}`).catch(() => null));
    setHapus({ jenis, id, label, ikut, proyek: res ? res.data.proyek : 0 });
  };
  const kegiatan = daftar.find((k) => k.id === kegiatanId);
  const EditorMaster = kelola ? SOURCE_EDITORS[kelola] : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Select value={kegiatanId} onValueChange={setKegiatanId}>
          <SelectTrigger
            aria-label="Kegiatan"
            className="h-10 w-full max-w-md min-w-0 bg-card *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1"
          >
            <SelectValue placeholder="Pilih kegiatan" />
          </SelectTrigger>
          <SelectContent>
            {daftar.map((k) => (
              <SelectItem key={k.id} value={k.id}>
                <span className="mr-1 shrink-0 text-xs">{k.code}</span>
                <span className="truncate">{k.name}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!kosong && (
          <Button variant="outline" className="h-10 bg-card px-3" onClick={() => setSalin(true)}>
            <Copy /> Salin dari kegiatan lain
          </Button>
        )}
        <div className={cn("ml-auto flex flex-wrap items-center gap-x-4 gap-y-2", kosong && "hidden")}>
          <p className="sr-only" aria-live="polite">
            {f.pesan}
          </p>
          {mode === "atur" && (
            <>
              <span
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 text-sm",
                  f.status === "tersimpan"
                    ? "text-ok"
                    : f.status === "gagal"
                      ? "text-destructive"
                      : "text-muted-foreground",
                )}
              >
                {f.status === "menyimpan" ? (
                  "Menyimpan…"
                ) : f.status === "gagal" ? (
                  "Belum tersimpan"
                ) : (
                  f.status && (
                    <>
                      <Check size={15} aria-hidden /> Tersimpan
                    </>
                  )
                )}
              </span>
              <button
                type="button"
                disabled={!f.urung}
                title={f.urung ? `Urungkan: ${f.urung.teks} (Ctrl+Z)` : "Belum ada yang bisa diurungkan"}
                onClick={f.urungkan}
                className="rounded-sm text-sm font-medium text-primary-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:text-muted-foreground disabled:no-underline"
              >
                Urungkan
              </button>
            </>
          )}
          <Segmen
            label="Mode"
            pilihan={[
              ["atur", "Atur form"],
              ["isi", "Coba isi form"],
            ]}
            nilai={mode}
            // Form yang dicoba dibaca dari server: tunggu semuanya tersimpan.
            onPilih={(m) => f.tuntas().then(() => setMode(m))}
          />
        </div>
      </div>

      {f.form?.gagal && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          Form belum bisa dimuat. Periksa koneksi, lalu{" "}
          <button type="button" className="font-medium underline" onClick={f.muatUlang}>
            coba lagi
          </button>
          .
        </p>
      )}
      {kosong && (
        <div className="mx-auto max-w-xl rounded-[14px] border border-input bg-card px-8 py-10 text-center">
          <p className="text-lg font-semibold">Kegiatan ini belum punya Form Proyek</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Salin form dari kegiatan lain yang sudah lengkap, lalu sesuaikan isian dan pilihannya
            di sini.
          </p>
          <Button className="mt-6" onClick={() => setSalin(true)}>
            <Copy /> Salin dari kegiatan lain
          </Button>
        </div>
      )}
      {kurang && (
        <p className="rounded-lg bg-warn/12 px-4 py-2.5 text-sm text-warn-ink">
          Form ini belum punya isian Nama Proyek, jadi belum bisa dipakai membuat proyek. Salin dulu
          dari kegiatan lain.
        </p>
      )}

      {!f.form && kegiatanId && (
        <Loader2 className="mx-auto my-20 animate-spin text-muted-foreground" aria-label="Memuat form" />
      )}

      {f.tab && !kosong && mode === "isi" && (
        <>
          <p className="text-sm text-muted-foreground">
            Ini yang dilihat pengisi saat membuat proyek. Isian di sini tidak tersimpan.
          </p>
          <ProyekFormDialog
            key={kegiatanId}
            open
            embedded
            previewMode
            onClose={() => {}}
            onSuccess={() => {}}
            initialKegiatanId={kegiatanId}
          />
        </>
      )}

      {f.form && f.tab && !kosong && mode === "atur" && (
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
          <div className="min-w-0 flex-1">
            <ProyekFormDialog
              key={kegiatanId}
              open
              embedded
              onClose={() => {}}
              onSuccess={() => {}}
              kanvas={{
                template: f.form,
                render: (gambar) => <FormProyekKanvas {...{ f, gambar, pilihanDari }} />,
              }}
              masterRefreshToken={versiMaster}
              initialKegiatanId={kegiatanId}
            />
          </div>
          <aside
            aria-label="Pengaturan"
            ref={panel}
            className={cn(
              "w-full rounded-[14px] border border-input bg-card xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:w-84 xl:shrink-0 xl:overflow-y-auto",
              // Layar sempit: panelnya di bawah form, jadi ditempel supaya terlihat.
              f.terpilih &&
                "max-xl:sticky max-xl:bottom-0 max-xl:z-20 max-xl:max-h-[45vh] max-xl:overflow-y-auto max-xl:shadow-lg",
            )}
          >
            <FormProyekPanel
              {...{ f, kegiatanId, sourceData, pilihanDari }}
              onKelola={setKelola}
              onTerapkan={(jenis, id, label) =>
                f.tuntas().then(() => setTerapkan({ jenis, id, label }))
              }
              onHapus={mintaHapus}
            />
          </aside>
        </div>
      )}

      {terapkan && kegiatan && (
        <DialogTerapkan
          sasaran={terapkan}
          kegiatan={kegiatan}
          daftar={daftar}
          tampilSkor={f.tampilSkor}
          onTutup={() => setTerapkan(null)}
        />
      )}
      {hapus && (
        <DialogHapus
          sasaran={hapus}
          onTutup={() => setHapus(null)}
          onHapus={() => f.hapus(hapus.jenis, hapus.id)}
          onSembunyikan={() => f.ubah(hapus.jenis, hapus.id, { isActive: false })}
        />
      )}
      {salin && (
        <DialogSalin
          {...{ kegiatanId, daftar, kosong }}
          onSelesai={f.muatUlang}
          onTutup={() => setSalin(false)}
        />
      )}
      <Dialog
        open={!!kelola}
        onOpenChange={(o) => {
          if (o) return;
          setKelola(null);
          setVersiMaster((v) => v + 1);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              Kelola data {kelola && (OPTION_SOURCES[kelola]?.label ?? "Nomenklatur")}
            </DialogTitle>
            <DialogDescription>
              Langsung tersimpan ke Master Data dan berlaku untuk semua kegiatan.
            </DialogDescription>
          </DialogHeader>
          {EditorMaster && <EditorMaster />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

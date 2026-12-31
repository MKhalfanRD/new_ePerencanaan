"use client";

import {
  angkaIndikator,
  hitungIndikator,
  nilaiAkhir,
  pengembanganDiProyek,
  type IsianIndikator,
  type PaketIndikator,
} from "@/lib/indikator";
import { NamaIsian } from "@/components/master/nama-isian";
import { cn } from "@/lib/utils";
import { AngkaInput } from "@/components/ui/angka-input";
import type { FormValuesMap } from "./paket-template";
import type { FormItemNode } from "./proyek-form-dialog";

const KOLOM =
  "sm:grid-cols-[minmax(9rem,1fr)_minmax(6.5rem,9.5rem)_minmax(8rem,1fr)_minmax(5rem,7.5rem)]";

/** Input angka dengan satuannya di kanan. `besar` = setinggi isian form lain. */
export function InputSatuan({
  satuan,
  besar,
  ...rest
}: { satuan?: React.ReactNode; besar?: boolean } & Omit<
  React.ComponentProps<typeof AngkaInput>,
  "desimal" | "className"
>) {
  return (
    <div
      className={cn(
        "flex items-center border bg-background",
        besar
          ? "h-10 rounded-lg border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
          : "rounded-md focus-within:ring-2 focus-within:ring-ring/50",
      )}
    >
      <AngkaInput
        placeholder="0"
        {...rest}
        desimal
        className={cn(
          "min-w-0 border-0 bg-transparent shadow-none focus-visible:ring-0",
          !besar && "h-8 text-xs",
        )}
      />
      {satuan && (
        <span
          className={cn(
            "shrink-0 text-muted-foreground",
            besar ? "max-w-1/2 truncate pr-2.5" : "border-l px-2 text-[11px]",
          )}
        >
          {satuan}
        </span>
      )}
    </div>
  );
}

/** Tab Aset dan Kinerja: Eksisting (proyek) + Dari paket = Total, per bagian. */
export function TabelIndikator({
  items,
  nilai,
  onChange,
  paket,
  sorot,
  keterangan,
  baris,
}: {
  items: FormItemNode[];
  nilai: FormValuesMap;
  onChange: (key: string, v: IsianIndikator | undefined) => void;
  paket: PaketIndikator[];
  /** Key kolom wajib yang disorot. */
  sorot?: string | null;
  /** Halaman Form Proyek: teks kecil di bawah nama, dan pembungkus tiap baris. */
  keterangan?: (item: FormItemNode) => string;
  baris?: (item: FormItemNode, kelas: string, isi: React.ReactNode) => React.ReactNode;
}) {
  const judul = "text-[11px] text-muted-foreground sm:hidden";
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className={cn("hidden gap-6 border-b bg-muted/50 px-3 py-2 text-xs font-semibold text-muted-foreground sm:grid", KOLOM)}>
        <span>Indikator</span>
        <span className="text-right">Eksisting</span>
        <span>Dari paket</span>
        <span className="text-right">Total</span>
      </div>
      {items.map((item) => {
        const cfg = item.indikator;
        const isian = nilai[item.key]?.value;
        const [eks, pgb] = Array.isArray(isian) ? (isian as IsianIndikator) : [null, null];
        const h = hitungIndikator(item, isian, paket);
        const ubah = (e: number | null, p: number | null) =>
          onChange(item.key, e == null && p == null ? undefined : [e, p]);
        const manual = pengembanganDiProyek(cfg);
        const rincian = h.dariPaket.map((p) => `${p.name} ${angkaIndikator(p.nilai)}`).join(" + ");
        const asal = !cfg?.kategori?.length
          ? "Diisi di proyek"
          : !rincian
            ? "Belum diisi di paket"
            : nilaiAkhir(cfg)
              ? `Nilai akhir, dari paket tahun ${h.tahun ?? "terakhir"}`
              : manual
                ? `Acuan paket: ${rincian}`
                : h.dariPaket.length > 1
                  ? rincian
                  : h.dariPaket[0].name;
        const angka = (v: number | null) => (v == null ? "–" : `${angkaIndikator(v)} ${cfg?.satuan ?? ""}`.trim());
        const kelas = cn("grid grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-2.5 text-xs sm:gap-x-6", KOLOM);
        const isi = (
          <>
            <div className={cn("col-span-2 min-w-0 sm:col-span-1", !keterangan && "sm:pt-2")}>
              <NamaIsian item={item} />
              {item.required && <span className="text-destructive"> *</span>}
              {keterangan && <span className="block text-[11px] text-muted-foreground">{keterangan(item)}</span>}
              {cfg?.turun && !nilaiAkhir(cfg) && <span className="block text-[11px] text-muted-foreground">Angka dari paket mengurangi eksisting</span>}
            </div>
            <div className="min-w-0 space-y-1">
              <p className={judul}>Eksisting</p>
              {cfg?.tanpaEksisting ? (
                <p className="text-muted-foreground sm:pt-2 sm:text-right">–</p>
              ) : (
                <InputSatuan
                  aria-label={`Eksisting ${item.label}`}
                  satuan={cfg?.satuan}
                  value={eks}
                  onChange={(v) => ubah(v ?? null, pgb ?? null)}
                />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <p className={judul}>Dari paket</p>
              {manual ? (
                <div className="max-w-[9.5rem]">
                  <InputSatuan
                    aria-label={`Tambahan ${item.label}`}
                    satuan={cfg?.satuan}
                    value={pgb}
                    onChange={(v) => ubah(eks ?? null, v ?? null)}
                  />
                </div>
              ) : (
                <p className="font-semibold tabular-nums sm:pt-2">{angka(h.pengembangan)}</p>
              )}
              <p className="break-words text-[11px] text-muted-foreground">{asal}</p>
            </div>
            <div className="col-span-2 flex items-baseline justify-between gap-2 sm:col-span-1 sm:block sm:pt-2 sm:text-right">
              <span className={judul}>Total</span>
              <span className={cn("font-semibold tabular-nums", (h.total ?? 0) < 0 && "text-destructive")}>
                {angka(h.total)}
              </span>
            </div>
          </>
        );
        return baris ? (
          baris(item, kelas, isi)
        ) : (
          <div
            key={item.id}
            data-item-key={item.key}
            className={cn("border-b last:border-b-0", kelas, sorot === item.key && "sorot-kolom")}
          >
            {isi}
          </div>
        );
      })}
    </div>
  );
}

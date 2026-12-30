"use client";

import { angkaIndikator, hitungIndikator, pengembanganDiProyek, type IsianIndikator, type PaketIndikator } from "@/lib/indikator";
import { NamaIsian } from "@/components/master/nama-isian";
import { cn } from "@/lib/utils";
import { AngkaInput } from "./paket-dialog";
import type { FormValuesMap } from "./paket-template";
import type { FormItemNode } from "./proyek-form-dialog";

const KOLOM =
  "sm:grid-cols-[minmax(9rem,1fr)_minmax(6.5rem,9.5rem)_minmax(6.5rem,9.5rem)_minmax(5.5rem,8.5rem)]";

/** Input angka dengan satuan terkunci di kanan. */
export function InputSatuan({
  satuan,
  ...rest
}: { satuan?: string } & Omit<React.ComponentProps<typeof AngkaInput>, "desimal" | "className">) {
  return (
    <div className="flex items-center rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring/50">
      <AngkaInput
        {...rest}
        desimal
        placeholder="0"
        className="h-8 min-w-0 border-0 text-xs shadow-none focus-visible:ring-0"
      />
      <span className="shrink-0 border-l px-2 text-[11px] text-muted-foreground">{satuan || "–"}</span>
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
      <div className={cn("hidden gap-3 border-b bg-muted/50 px-3 py-2 text-xs font-semibold text-muted-foreground sm:grid", KOLOM)}>
        <span>Indikator</span>
        <span>Eksisting</span>
        <span className="text-right">Dari paket</span>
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
        const angka = (v: number | null) => (v == null ? "–" : `${angkaIndikator(v)} ${cfg?.satuan ?? ""}`.trim());
        const kelas = cn("grid grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-2.5 text-xs", KOLOM);
        const isi = (
          <>
            <div className={cn("col-span-2 min-w-0 sm:col-span-1", !keterangan && "sm:pt-2")}>
              <NamaIsian item={item} />
              {item.required && <span className="text-destructive"> *</span>}
              {keterangan && <span className="block text-[11px] text-muted-foreground">{keterangan(item)}</span>}
              {cfg?.turun && <span className="block text-[11px] text-muted-foreground">Angka dari paket mengurangi eksisting</span>}
            </div>
            <div className="min-w-0 space-y-1">
              <p className={judul}>Eksisting</p>
              {cfg?.tanpaEksisting ? (
                <p className="text-muted-foreground sm:pt-2">–</p>
              ) : (
                <InputSatuan
                  aria-label={`Eksisting ${item.label}`}
                  satuan={cfg?.satuan}
                  value={eks}
                  onChange={(v) => ubah(v ?? null, pgb ?? null)}
                />
              )}
            </div>
            <div className="min-w-0 space-y-1 sm:text-right">
              <p className={judul}>Dari paket</p>
              {manual ? (
                <InputSatuan
                  aria-label={`Tambahan ${item.label}`}
                  satuan={cfg?.satuan}
                  value={pgb}
                  onChange={(v) => ubah(eks ?? null, v ?? null)}
                />
              ) : (
                <p className="font-medium tabular-nums sm:pt-2">{angka(h.pengembangan)}</p>
              )}
              <p className="break-words text-[11px] text-muted-foreground">
                {!cfg?.kategori?.length
                  ? "Diisi di proyek"
                  : rincian
                    ? manual
                      ? `Acuan paket: ${rincian}`
                      : `Dari ${rincian}`
                    : "Belum diisi di paket"}
              </p>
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

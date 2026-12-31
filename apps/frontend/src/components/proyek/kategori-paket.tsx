import {
  fmtSkor,
  hasilRasio,
  kodeKategori,
  ringkasPerKategori,
  totalProyek,
  type FieldRasio,
  type PaketRingkas,
  type RingkasKategori,
} from "@/lib/form-score";
import { formatRupiahShort } from "@/lib/format-rupiah";
import { cn } from "@/lib/utils";

/** Status kategori paket: Utama (dihitung di Valuasi) / Pendukung. */
export function JenisKategori({ jenis }: { jenis: string }) {
  const utama = jenis === "UTAMA";
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-1.5 py-px text-[10px] font-semibold",
        utama ? "bg-ok/10 text-ok" : "bg-muted text-muted-foreground",
      )}
    >
      {utama ? "Utama" : "Pendukung"}
    </span>
  );
}

const SEL = "px-3 py-2 max-sm:p-0";
/** Nama kolom di atas isinya, hanya di layar sempit (tabelnya tanpa kepala). */
const Judul = ({ children }: { children: string }) => (
  <span className="block text-[11px] font-normal text-muted-foreground sm:hidden">{children}</span>
);

/** Tab Valuasi: total seluruh proyek, lalu rasio tiap kategori Utama. */
export function ValuasiPerKategori({
  rasio,
  ringkas,
  paket,
  tabPaket,
  tampilSkor,
  className,
}: {
  rasio: FieldRasio[];
  ringkas: PaketRingkas[];
  paket: { name: string; kategoriId?: string | null }[];
  /** Nama tab tempat paket diisi. */
  tabPaket: string;
  tampilSkor?: boolean;
  className?: string;
}) {
  const perKategori = ringkasPerKategori(ringkas);
  const utama = perKategori.filter((k) => k.kategori.jenis === "UTAMA");
  const idPendukung = new Set(perKategori.filter((k) => !utama.includes(k)).map((k) => k.kategori.id));
  const pendukung = paket.filter((p) => p.kategoriId && idPendukung.has(p.kategoriId)).map((p) => p.name);
  const tanpaKategori = paket.filter((p) => !p.kategoriId).length;
  const total = totalProyek(ringkas);
  const nilai = (k: RingkasKategori) =>
    rasio.reduce((s, f) => s + (hasilRasio(f, k).lolos ? (f.score ?? 0) : 0), 0);
  const maks = rasio.reduce((s, f) => s + (f.score ?? 0), 0);
  const akhir = utama.length ? utama.reduce((s, k) => s + nilai(k), 0) / utama.length : 0;

  return (
    <div className={cn("space-y-4", className)}>
      {tanpaKategori > 0 && (
        <p className="rounded-lg bg-warn/12 px-3 py-2.5 text-xs text-warn-ink">
          {tanpaKategori} paket belum punya kategori, jadi belum dihitung. Pilih kategorinya di tab{" "}
          {tabPaket}.
        </p>
      )}
      {!utama.length ? (
        <div className="rounded-xl border-2 border-dashed p-6 text-center text-xs text-muted-foreground">
          Belum ada paket berkategori Utama. Rasio muncul setelah kategori paket dipilih di tab{" "}
          {tabPaket}.
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Total seluruh proyek</p>
          <dl className="grid gap-2 sm:grid-cols-3 sm:gap-3">
            {[
              ["A. Total anggaran", formatRupiahShort(total.anggaran)],
              ["B. Total volume RO", total.volumeRo],
              ["C. Total volume indikator RO", total.volumeIro],
            ].map(([l, v]) => (
              <div
                key={l}
                className="rounded-lg border px-3 py-2.5 max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3"
              >
                <dt className="text-xs text-muted-foreground">{l}</dt>
                <dd className="text-base font-semibold tabular-nums max-sm:text-right sm:mt-0.5">{v && v !== "-" ? v : "–"}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {utama.map((k) => (
        <section key={k.kategori.id} className="overflow-hidden rounded-lg border">
          <p className="flex flex-wrap items-center gap-x-2 border-b bg-muted/50 px-3 py-2.5 text-sm font-semibold">
            {k.kategori.name} <JenisKategori jenis={k.kategori.jenis} />
            <span className="font-mono text-xs font-normal text-muted-foreground">{kodeKategori(k.kategori)}</span>
            {tampilSkor && <span className="ml-auto tabular-nums">{fmtSkor(nilai(k))}%</span>}
          </p>
          <table className="w-full text-sm sm:table-fixed">
            <thead className="text-left text-xs text-muted-foreground max-sm:sr-only">
              <tr>
                <th className={cn(SEL, "font-medium")}>Rasio</th>
                <th className={cn(SEL, "w-[23%] font-medium")}>Hitungan</th>
                <th className={cn(SEL, "w-[16%] font-medium")}>Hasil</th>
                <th className={cn(SEL, "w-[26%] font-medium")}>Standar</th>
                {tampilSkor && <th className={cn(SEL, "w-[10%] text-right font-medium")}>Nilai</th>}
              </tr>
            </thead>
            <tbody>
              {rasio.map((f) => {
                const h = hasilRasio(f, k);
                return (
                  <tr
                    key={f.id}
                    className="border-t align-top max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-3 max-sm:gap-y-2 max-sm:px-3 max-sm:py-2.5 max-sm:first:border-t-0"
                  >
                    <th scope="row" className={cn(SEL, "text-left font-medium max-sm:col-span-2")}>
                      {f.label}
                    </th>
                    {h.hasil ? (
                      <>
                        <td className={cn(SEL, "tabular-nums")}>
                          <Judul>Hitungan</Judul>
                          {h.hitungan}
                        </td>
                        <td className={cn(SEL, "font-semibold tabular-nums")}>
                          <Judul>Hasil</Judul>
                          {h.hasil}
                        </td>
                      </>
                    ) : (
                      <td colSpan={2} className={cn(SEL, "text-muted-foreground max-sm:col-span-2")}>
                        {h.pesan}
                      </td>
                    )}
                    <td className={cn(SEL, "tabular-nums max-sm:col-span-2")}>
                      <Judul>Standar</Judul>
                      {h.standar ?? <span className="text-muted-foreground">Belum diisi admin</span>}
                      {h.lolos != null && (
                        <span className={cn("ml-1.5 font-semibold", h.lolos ? "text-ok" : "text-destructive")}>
                          {h.lolos ? "✓ Lolos" : "✗ Tidak lolos"}
                        </span>
                      )}
                      {h.beda && (
                        <span className="block text-xs text-warn-ink">Satuannya berbeda, jadi belum dinilai</span>
                      )}
                    </td>
                    {tampilSkor && (
                      <td className={cn(SEL, "text-right tabular-nums max-sm:text-left")}>
                        {h.lolos == null ? "–" : `${fmtSkor(h.lolos ? (f.score ?? 0) : 0)}%`}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {tampilSkor && utama.length > 0 && (
        <div className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2.5">
          <p className="text-xs">
            <b>Nilai Valuasi</b>
            {utama.length > 1 && (
              <span className="text-muted-foreground"> · rata-rata {utama.length} kategori Utama</span>
            )}
          </p>
          <p className="text-sm font-semibold tabular-nums">
            {fmtSkor(akhir)}% <span className="font-normal text-muted-foreground">dari {fmtSkor(maks)}%</span>
          </p>
        </div>
      )}
      {pendukung.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Tidak dihitung karena kategorinya Pendukung: {pendukung.join(", ")}
        </p>
      )}
    </div>
  );
}

/** Isi tab Valuasi untuk file export: [nama baris, isinya]. */
export function teksValuasi(rasio: FieldRasio[], ringkas: PaketRingkas[], rupiah: (n: number) => string) {
  const utama = ringkasPerKategori(ringkas).filter((k) => k.kategori.jenis === "UTAMA");
  if (!utama.length) return [["Rasio", "Belum ada paket berkategori Utama"]];
  const total = totalProyek(ringkas);
  return [
    ["Total anggaran", rupiah(total.anggaran)],
    ["Total volume RO", total.volumeRo],
    ["Total volume indikator RO", total.volumeIro],
    ...utama.map((k) => [
      `${kodeKategori(k.kategori)} · ${k.kategori.name}`,
      rasio
        .map((f) => {
          const h = hasilRasio(f, k);
          const status = h.lolos == null ? (h.beda ? " (satuannya berbeda)" : "") : h.lolos ? " (lolos)" : " (tidak lolos)";
          return `${f.label}: ${h.hasil ? `${h.hitungan} = ${h.hasil}` : h.pesan} · standar ${h.standar ?? "belum diisi"}${status}`;
        })
        .join("\n"),
    ]),
  ];
}

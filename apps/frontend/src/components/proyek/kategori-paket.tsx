import {
  fmtSkor,
  standarRasio,
  teksRasio,
  type RasioConfig,
  type RingkasKategori,
} from "@/lib/form-score";
import { formatRupiah } from "@/lib/format-rupiah";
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

export interface FieldRasio {
  id: string;
  label: string;
  score?: number | null;
  thresholdValue?: number | null;
  rasio?: RasioConfig | null;
}

/** Hasil 1 rasio untuk 1 kategori. */
export function hasilRasio(f: FieldRasio, k: RingkasKategori) {
  const standar = standarRasio(f.rasio, k.kategori, f.thresholdValue);
  const info = teksRasio(f.rasio, standar, k.ringkas) as {
    syarat: string;
    teks?: string;
    pesan?: string;
    terpenuhi?: boolean;
  };
  const lolos = standar != null && !!info.terpenuhi;
  return { standar, info, lolos };
}

/** Tab Valuasi: rasio tiap kategori Utama, nilai akhirnya rata-rata. */
export function ValuasiPerKategori({
  rasio,
  perKategori,
  paket,
  jumlahTanpaKategori,
  tabPaket,
  tampilSkor,
}: {
  rasio: FieldRasio[];
  perKategori: RingkasKategori[];
  paket: { name: string; kategoriId?: string }[];
  jumlahTanpaKategori: number;
  /** Nama tab tempat paket diisi. */
  tabPaket: string;
  tampilSkor: boolean;
}) {
  const utama = perKategori.filter((k) => k.kategori.jenis === "UTAMA");
  const pendukung = perKategori.filter((k) => k.kategori.jenis !== "UTAMA");
  const nama = (id: string) => paket.filter((p) => p.kategoriId === id).map((p) => p.name).join(", ");
  const nilai = (k: RingkasKategori) =>
    rasio.reduce((s, f) => s + (hasilRasio(f, k).lolos ? (f.score ?? 0) : 0), 0);
  const maks = rasio.reduce((s, f) => s + (f.score ?? 0), 0);
  const akhir = utama.length ? utama.reduce((s, k) => s + nilai(k), 0) / utama.length : 0;

  return (
    <div className="space-y-4 sm:pl-12">
      {jumlahTanpaKategori > 0 && (
        <p className="rounded-lg bg-warn/12 px-3 py-2.5 text-xs text-warn-ink">
          {jumlahTanpaKategori} paket belum punya kategori, jadi belum dihitung. Pilih kategorinya di
          tab {tabPaket}.
        </p>
      )}
      {!utama.length && (
        <div className="rounded-xl border-2 border-dashed p-6 text-center text-xs text-muted-foreground">
          Belum ada paket berkategori Utama. Rasio muncul setelah kategori paket dipilih di tab{" "}
          {tabPaket}.
        </div>
      )}
      {utama.map((k) => {
        const r = k.ringkas;
        return (
          <section key={k.kategori.id} className="overflow-hidden rounded-lg border">
            <div className="flex items-start justify-between gap-3 border-b bg-muted/50 px-3 py-2.5">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                  {k.kategori.name} <JenisKategori jenis={k.kategori.jenis} />
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-mono">{k.kategori.kode}</span> · {nama(k.kategori.id)}
                </p>
              </div>
              {tampilSkor && (
                <p className="shrink-0 text-sm font-semibold tabular-nums">{fmtSkor(nilai(k))}%</p>
              )}
            </div>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1 border-b px-3 py-2.5 sm:grid-cols-3">
              {[
                ["A · Total anggaran", formatRupiah(r.A)],
                ["B · Volume RO", `${fmtSkor(r.B)} ${r.satuanB.join("/")}`],
                ["C · Volume indikator RO", `${fmtSkor(r.C)} ${r.satuanC.join("/")}`],
              ].map(([l, v]) => (
                <div key={l}>
                  <dt className="text-[11px] text-muted-foreground">{l}</dt>
                  <dd className="text-sm font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Rasio</th>
                    <th className="px-3 py-2 font-medium">Hasil</th>
                    <th className="px-3 py-2 font-medium">Standar</th>
                    {tampilSkor && <th className="px-3 py-2 text-right font-medium">Nilai</th>}
                  </tr>
                </thead>
                <tbody>
                  {rasio.map((f) => {
                    const { standar, info, lolos } = hasilRasio(f, k);
                    return (
                      <tr key={f.id} className="border-t align-top">
                        <td className="px-3 py-2 font-medium">{f.label}</td>
                        <td className="px-3 py-2 tabular-nums">
                          {info.teks ?? <span className="text-muted-foreground">{info.pesan}</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          {standar == null ? (
                            <span className="text-warn-ink">Standar belum diisi</span>
                          ) : (
                            <>
                              {info.syarat}
                              {info.teks && (
                                <span className={cn("ml-1.5 font-semibold", lolos ? "text-ok" : "text-destructive")}>
                                  {lolos ? "✓ Lolos" : "✗ Tidak lolos"}
                                </span>
                              )}
                            </>
                          )}
                        </td>
                        {tampilSkor && (
                          <td className="px-3 py-2 text-right tabular-nums">
                            {standar == null || !info.teks ? "–" : `${fmtSkor(lolos ? (f.score ?? 0) : 0)}%`}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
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
          Tidak dihitung (Pendukung):{" "}
          {pendukung.map((k) => `${nama(k.kategori.id)} (${k.kategori.name})`).join("; ")}
        </p>
      )}
    </div>
  );
}

/** Isi 1 rasio utk detail & export (dipanggil sebagai fungsi supaya teksnya
 * bisa ikut diexport): satu baris per kategori Utama. */
export function isiRasio(field: FieldRasio, perKategori: RingkasKategori[]) {
  const utama = perKategori.filter((k) => k.kategori.jenis === "UTAMA");
  if (!utama.length)
    return <span className="text-muted-foreground">Belum ada paket berkategori Utama</span>;
  return (
    <span className="flex flex-col gap-1">
      {utama.map((k) => {
        const { standar, info, lolos } = hasilRasio(field, k);
        return (
          <span key={k.kategori.id}>
            {k.kategori.kode}:{" "}
            {info.teks ?? <span className="text-muted-foreground">{info.pesan}</span>}
            {standar == null && <span className="text-warn-ink"> · Standar belum diisi</span>}
            {standar != null && info.teks && (
              <span className={cn("font-medium", lolos ? "text-ok" : "text-destructive")}>
                {" "}· {lolos ? "Lolos" : "Tidak lolos"} (standar {info.syarat})
              </span>
            )}
            {"\n"}
          </span>
        );
      })}
    </span>
  );
}

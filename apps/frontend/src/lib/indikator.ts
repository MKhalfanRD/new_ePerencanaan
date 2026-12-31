import type { FormItemNode, FormTabNode } from "@/components/proyek/proyek-form-dialog";
import type { FormValuesMap } from "@/components/proyek/paket-template";

/**
 * Field INDIKATOR (tab Aset dan Kinerja). Angkanya diisi di paket yang
 * kategorinya cocok; proyek mengisi [eksisting, tambahan] dan tambahan proyek
 * hanya dipakai kalau indikatornya tidak diambil dari paket. Validasi server:
 * backend src/proyek/indikator.ts.
 */
export interface KonfigIndikator {
  satuan?: string;
  /** Kode Kategori Paket yang mengisi indikator ini; kosong = diisi di proyek saja. */
  kategori?: string[];
  /** AKHIR = totalnya nilai dari paket paling akhir; PROYEK = tambahannya diketik di proyek. */
  gabung?: "JUMLAH" | "AKHIR" | "PROYEK";
  tanpaEksisting?: boolean;
  /** Angka dari paket mengurangi eksisting (mis. luas terdampak banjir). */
  turun?: boolean;
}
export type IsianIndikator = (number | null)[];

export interface PaketIndikator {
  name: string;
  /** Kode kategori paket. */
  kode?: string;
  /** Tahun terakhir paket, penentu nilai akhir yang dipakai. */
  tahun?: number;
  formValues: FormValuesMap;
}

export const angkaIndikator = (n: number) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: 4 });

export const cocokKategori = (item: FormItemNode, kode: string | undefined) =>
  !!kode && !!item.indikator?.kategori?.includes(kode);

/** Tambahannya diketik di proyek (bukan dari paket). */
export const pengembanganDiProyek = (cfg: KonfigIndikator | null | undefined) =>
  cfg?.gabung === "PROYEK" || !cfg?.kategori?.length;
/** Totalnya langsung nilai dari paket paling akhir, bukan penjumlahan (persen, indeks). */
export const nilaiAkhir = (cfg: KonfigIndikator | null | undefined) =>
  cfg?.gabung === "AKHIR" && !!cfg.kategori?.length;
export const tahunTerakhir = (alokasi: { tahun: number }[]) =>
  alokasi.length ? Math.max(...alokasi.map((a) => a.tahun)) : undefined;

/** Indikator aktif di tab Aset dan Kinerja. */
export const itemIndikator = (tabs: FormTabNode[] | undefined): FormItemNode[] =>
  (tabs?.find((t) => t.key === "kinerja" && t.isActive !== false)?.sections ?? [])
    .filter((s) => s.isActive !== false)
    .flatMap((s) => s.items)
    .filter((i) => i.fieldType === "INDIKATOR" && i.isActive !== false);

export function hitungIndikator(item: FormItemNode, isian: unknown, paket: PaketIndikator[]) {
  const cfg = item.indikator;
  const [eks, pgb] = Array.isArray(isian) ? (isian as IsianIndikator) : [null, null];
  const dariPaket = paket.flatMap((p) => {
    const v = p.formValues[item.key]?.value;
    return typeof v === "number" && cocokKategori(item, p.kode)
      ? [{ name: p.name, tahun: p.tahun, nilai: v }]
      : [];
  });
  const eksisting = cfg?.tanpaEksisting ? null : (eks ?? null);
  if (nilaiAkhir(cfg)) {
    // Tahunnya sama: paket yang lebih bawah di daftar.
    const akhir = dariPaket.reduce<(typeof dariPaket)[number] | null>(
      (a, b) => (a && (a.tahun ?? 0) > (b.tahun ?? 0) ? a : b),
      null,
    );
    const pengembangan = akhir?.nilai ?? null;
    return { eksisting, pengembangan, total: pengembangan ?? eksisting, dariPaket, tahun: akhir?.tahun };
  }
  const pengembangan = pengembanganDiProyek(cfg)
    ? (pgb ?? null)
    : dariPaket.length
      ? dariPaket.reduce((s, p) => s + p.nilai, 0)
      : null;
  const total =
    eksisting == null && pengembangan == null
      ? null
      : (eksisting ?? 0) + (cfg?.turun ? -1 : 1) * (pengembangan ?? 0);
  return { eksisting, pengembangan, total, dariPaket, tahun: undefined };
}

/** Tampil di proyek: ada paket berkategori cocok, diisi di proyek saja, atau sudah terisi. */
export const indikatorTampil = (item: FormItemNode, isian: unknown, kode: (string | undefined)[]) =>
  !item.indikator?.kategori?.length || kode.some((k) => cocokKategori(item, k)) || Array.isArray(isian);

/** Volume indikator 1 paket yang cocok dengan kategorinya. */
export const indikatorPaket = (items: FormItemNode[], p: PaketIndikator) =>
  items.flatMap((item) => {
    const v = p.formValues[item.key]?.value;
    return typeof v === "number" && cocokKategori(item, p.kode)
      ? [{ label: item.label, teks: `${angkaIndikator(v)} ${item.indikator?.satuan ?? ""}`.trim() }]
      : [];
  });

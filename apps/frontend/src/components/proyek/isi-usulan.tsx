"use client";

import { isValidElement, useEffect, useMemo, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { kondisiTerpenuhi } from "@/lib/form-condition";
import { fmtSkor, fmtRupiahRingkas, ringkasPaket } from "@/lib/form-score";
import { teksValuasi, ValuasiPerKategori } from "./kategori-paket";
import { ikonTab } from "@/lib/form-item-width";
import { rowsForItem, statusSumber, useSourceData, type SourceRow } from "@/lib/option-sources";
import { angkaIndikator, hitungIndikator, indikatorTampil, pengembanganDiProyek, tahunTerakhir } from "@/lib/indikator";
import { teksBaris } from "@/lib/daftar-isian";
import { DaftarIsian } from "@/components/master/daftar-isian";
import { centangBanyak, type FieldControlValue } from "@/components/master/field-control";
import type { Proyek } from "@/types";
import { statusConfig } from "@/components/shared/status-config";
import { isiPersetujuan } from "./persetujuan";
import type { FormItemNode, FormTabNode } from "./proyek-form-dialog";
import { PetaPaket } from "./peta-paket";
import { fromFormValueRows, rencanaPaket, ringkasPaketServer, teksLokasi, teksWilayah } from "./paket-template";

/**
 * Isi usulan di detail proyek = form proyek dalam mode baca. Struktur (tab,
 * bagian, kolom, urutan, label, syarat "Tampil jika") dibaca dari template
 * aktif kegiatan proyek, jadi kolom yang ditambah/diubah admin di Master Data
 * › Form Proyek otomatis ikut tampil. Kolom kosong ditampilkan "–".
 */

/** Satu baris Isi usulan sebagai teks — dipakai export detail (sama persis dengan layar). */
export type IsiBaris = { tab: string; kolom: string; isi: string };

type Rincian = { key?: string; label?: string; dapat: number; bobot: number };
type Nilai = React.ReactNode | null | undefined;
const LEWATI = Symbol("lewati"); // kolom yang memang tidak dirender di form

const ada = (v: unknown) => v != null && v !== "" && !(Array.isArray(v) && v.length === 0);
const yaTidak = (v: unknown) => (v ? "Ya" : "Tidak");
const angka = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 4 });
const labelOpsi = (item: FormItemNode, value: string, fallback: string) =>
  item.options.find((o) => o.value === value)?.label || fallback;

const rupiahPenuh = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;

/** Nama satu pilihan: yang ditulis sendiri, baris master, atau opsi isiannya. */
const labelPilihan =
  (item: FormItemNode, v: FieldControlValue | undefined, rows: SourceRow[] | undefined) => (x: unknown) =>
    v?.rincian?.[String(x)]?.nama ??
    rows?.find((r) => r.value === String(x))?.label ??
    item.options.find((o) => o.value === String(x))?.label ??
    String(x);

/** Satu isian sebagai teks; kosong = belum diisi. */
export function teksIsian(item: FormItemNode, v: FieldControlValue | undefined, rows?: SourceRow[]): string {
  if (!v || !ada(v.value) || v.value === false) return "";
  const label = labelPilihan(item, v, rows);
  const isi =
    v.value === true ? "Ya"
    : item.fieldType === "DAFTAR"
      ? (v.value as string[]).map((id) => teksBaris(item.konfig, v.rincian?.[id])).filter(Boolean).join("\n")
    : item.fieldType === "CHECKBOX"
      ? [v.value].flat().map((x) => [label(x), v.rincian?.[String(x)]?.ket].filter(Boolean).join(" · ")).join("; ")
    : item.fieldType === "DROPDOWN" ? label(v.value)
    : item.fieldType === "NUMBER" ? angka(Number(v.value))
    : item.fieldType === "DATE"
      ? new Date(String(v.value)).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })
    : String(v.value);
  return v.note ? `${isi} · ${v.note}` : isi;
}

/** Nilai tampilan (teks/JSX) → teks polos untuk file; berkas = nama filenya. */
function teks(n: React.ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) {
    const berkas = n.every((x) => isValidElement(x) && x.type === Berkas);
    return n.map(teks).join(berkas ? ", " : "");
  }
  if (isValidElement<{ d?: { fileName: string }; children?: React.ReactNode }>(n))
    return n.type === Berkas ? (n.props.d?.fileName ?? "") : teks(n.props.children);
  return "";
}

function Berkas({ d }: { d: { fileName: string; filePath: string } }) {
  return (
    <a
      href={`${api.defaults.baseURL}/uploads/${d.filePath}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
    >
      {d.fileName}
      <Download size={12} aria-hidden />
    </a>
  );
}

type Baris = {
  id: string;
  label: React.ReactNode;
  nilai: Nilai;
  anak?: boolean;
  kolom: string;
  /** Isinya tabel, jadi selebar halaman di bawah namanya. */
  lebar?: boolean;
  /** Teks untuk file bila layar memakai tabel atau angka ringkas (file = angka penuh). */
  isiPenuh?: string;
  /** Baris untuk file, menggantikan baris ini: [nama, isi]. */
  file?: string[][];
};

/** Baris tiap tab, untuk layar detail (IsiUsulan) dan file export (keFile). */
export function useIsiUsulan(proyek: Proyek, kegiatanId: string | null) {
  const [tabs, setTabs] = useState<FormTabNode[] | null>(null);
  const [tampilSkor, setTampilSkor] = useState(false);
  const [formGagal, setFormGagal] = useState(false);
  // undefined = belum dimuat.
  const [skor, setSkor] = useState<{ skorEvaluasi: number | null; rincian: Rincian[] } | null>();

  useEffect(() => {
    if (!kegiatanId) return;
    api
      .get(`/master/form-template/${kegiatanId}?activeOnly=true`)
      .then((r) => {
        setTabs(r.data.tabs ?? []);
        setTampilSkor(!!r.data.tampilSkor);
        setFormGagal(false);
      })
      .catch(() => {
        setTabs([]);
        setFormGagal(true);
      });
  }, [kegiatanId]);
  useEffect(() => {
    if (!tampilSkor) return;
    api
      .get(`/proyek/${proyek.id}/skor`)
      .then((r) => setSkor(r.data))
      .catch(() => setSkor(null));
  }, [proyek.id, proyek.updatedAt, tampilSkor]);

  const isian = useMemo(() => fromFormValueRows(proyek.formValues), [proyek.formValues]);
  const paket = useMemo(() => proyek.paket ?? [], [proyek.paket]);
  const barisRingkas = useMemo(() => paket.flatMap(ringkasPaketServer), [paket]);
  const ringkas = useMemo(() => ringkasPaket(barisRingkas), [barisRingkas]);
  const kodeKategoriPaket = useMemo(() => [...new Set(paket.flatMap((p) => p.kategori?.kode ?? []))], [paket]);
  const semuaItem = (tabs ?? []).flatMap((t) => t.sections.flatMap((s) => s.items));
  const sumber = semuaItem.map((i) => (i.key === "paketLokasiRo" ? "provinsi" : i.optionSource));
  const sourceData = useSourceData(sumber);
  const status = statusSumber(sumber, sourceData);
  const dokumen = proyek.dokumenPendukung ?? [];

  // Nilai mentah 1 kolom (bawaan = kolom proyek, tambahan = isian per kolom) — utk syarat tampil.
  const mentah = (key: string): unknown =>
    key === "paketKategori" ? kodeKategoriPaket
    : key in proyek ? (proyek as unknown as Record<string, unknown>)[key] : isian[key]?.value;

  const nilaiBawaan = (item: FormItemNode): Nilai | typeof LEWATI | undefined => {
    const p = proyek;
    switch (item.key) {
      case "kegiatanId": return p.kegiatan ? `${p.kegiatan.code} · ${p.kegiatan.name}` : null;
      case "skorEvaluasi":
        if (!tampilSkor) return item.petunjuk ?? "Menyusul";
        return skor?.skorEvaluasi != null ? <><b>{fmtSkor(Number(skor.skorEvaluasi) * 100)}</b> / 100</> : null;
      case "balaiId": return p.balai?.name;
      case "periodeId": return p.periode?.label;
      case "projectName": return p.projectName;
      case "wilayahSungaiId": return p.wilayahSungai?.name;
      case "provinceId": {
        const w = [p.provinceName, p.cityName, p.districtName, p.villageName].filter(Boolean);
        return w.length ? w.join(" › ") : null;
      }
      case "cityId":
      case "longitude":
        return LEWATI; // sudah tercakup "Wilayah administratif" / koordinat
      case "latitude": return teksLokasi(p);
      case "sumberUsulanProyek": return p.sumberUsulanProyek;
      case "sumberUsulanLainnya": return p.sumberUsulanLainnya;
      case "justifikasiProyek": return p.justifikasiProyek;
      case "kewenangan":
        return p.kewenangan ? labelOpsi(item, p.kewenangan, p.kewenangan === "PUSAT" ? "Pusat" : "Daerah") : null;
      case "kebutuhanTanah":
        return labelOpsi(item, String(p.kebutuhanTanah), p.kebutuhanTanah ? "Ada" : "Tidak ada");
      case "catatanPembina":
      case "catatanSspsda":
        return isiPersetujuan(item.key, p);
      case "ringkasanProyek":
      case "pivotData":
      case "unduhData":
        return LEWATI; // tidak ada datanya
      case "petaPaket":
        return paket.some((pk) => teksLokasi(pk) || teksWilayah(pk)) ? <PetaPaket paket={paket} /> : null;
      case "dokumenPendukung": {
        const umum = dokumen.filter((d) => !d.formItemId);
        return umum.length ? (
          <span className="flex flex-col gap-1">{umum.map((d) => <Berkas key={d.id} d={d} />)}</span>
        ) : null;
      }
      case "satkerBolehUbahPaket": return yaTidak(p.satkerBolehUbahPaket !== false);
      case "daftarPaket":
        return `${paket.length} paket · ${fmtRupiahRingkas(ringkas.A)} (lihat daftar Paket di atas)`;
    }
    return undefined; // bukan kolom bawaan
  };

  const paketIndikator = useMemo(
    () =>
      paket.map((p) => ({
        name: p.name,
        kode: p.kategori?.kode,
        tahun: tahunTerakhir(rencanaPaket(p)),
        formValues: fromFormValueRows(p.formValues),
      })),
    [paket],
  );
  const nilaiIndikator = (item: FormItemNode): Nilai => {
    const h = hitungIndikator(item, isian[item.key]?.value, paketIndikator);
    if (h.total == null) return null;
    const s = item.indikator?.satuan ?? "";
    return [
      !item.indikator?.tanpaEksisting && `Eksisting ${h.eksisting == null ? "–" : angkaIndikator(h.eksisting)}`,
      `${pengembanganDiProyek(item.indikator) ? "Tambahan" : "Dari paket"} ${h.pengembangan == null ? "–" : angkaIndikator(h.pengembangan)}${h.tahun ? ` (tahun ${h.tahun})` : ""}`,
      `Total ${angkaIndikator(h.total)} ${s}`.trim(),
    ]
      .filter(Boolean)
      .join(" · ");
  };

  /** Tahun paket yang memakai satu pilihan tematik, mis. FKW di 2026 dan 2027. */
  const tahunTagging = (item: FormItemNode, nilai: string) => {
    if (item.tagging !== "paketTagTematik") return "";
    const kode = `${item.key}|${nilai}`;
    const tahun = paket
      .filter((_, i) => {
        const v = paketIndikator[i].formValues[item.tagging!]?.value;
        return Array.isArray(v) && (v as unknown[]).includes(kode);
      })
      .flatMap((pk) => pk.alokasi.filter((a) => a.status === "RENCANA").map((a) => a.tahun));
    return [...new Set(tahun)].sort().join(", ");
  };

  const nilaiTambahan = (item: FormItemNode): Nilai => {
    if (item.fieldType === "INDIKATOR") return nilaiIndikator(item);
    if (item.fieldType === "UPLOAD") {
      const d = dokumen.find((x) => x.formItemId === item.id);
      return d ? <Berkas d={d} /> : null;
    }
    const v = isian[item.key];
    if (item.fieldType === "DAFTAR")
      return ada(v?.value) ? (
        <DaftarIsian
          item={item}
          value={v}
          dokumenBaris={(id) => dokumen.find((d) => d.formItemId === item.id && d.barisId === id)}
        />
      ) : null;
    const rows = rowsForItem(item, sourceData, mentah, kegiatanId, v?.value);
    const label = labelPilihan(item, v, rows);
    if (item.fieldType === "CHECKBOX") {
      if (centangBanyak(item)) {
        const arr = (Array.isArray(v?.value) ? v!.value : v?.value != null ? [v.value] : []) as unknown[];
        if (!arr.length) return null;
        // Satu baris per pilihan: nama · keterangan · dokumen ("\n" = pemisah di file).
        return arr.map((x) => {
          const ket = v?.rincian?.[String(x)]?.ket;
          const d = dokumen.find((y) => y.formItemId === item.id && y.barisId === String(x));
          const tahun = tahunTagging(item, String(x));
          return (
            <div key={String(x)}>
              {label(x)}
              {ket && <span className="text-muted-foreground"> · {ket}</span>}
              {tahun && <span className="text-muted-foreground"> · paket tahun {tahun}</span>}
              {d && <> · <Berkas d={d} /></>}
              {"\n"}
            </div>
          );
        });
      }
      return v?.value ? "Ya" : "Tidak";
    }
    return teksIsian(item, v, rows);
  };

  // Bagian/kolom tampil dengan syarat yang sama seperti di form.
  const tampil = (x: { conditionItemId?: string | null; conditionValue?: string | null }) =>
    !x.conditionItemId || kondisiTerpenuhi(x.conditionValue, mentah(x.conditionItemId));

  const barisTab = (tab: FormTabNode): Baris[] => {
    const out: Baris[] = [];
    // Rasio satu tab = satu tabel, sama seperti di form.
    const rasio = tab.sections
      .filter(tampil)
      .flatMap((s) => s.items)
      .filter((i) => i.fieldType === "RASIO" && tampil(i));
    if (rasio.length)
      out.push({
        id: "rasio",
        label: "",
        kolom: "",
        lebar: true,
        nilai: (
          <ValuasiPerKategori
            rasio={rasio}
            ringkas={barisRingkas}
            paket={paket}
            tabPaket={tabs?.find((t) => t.key === "pemaketan")?.label ?? "Pemaketan"}
            tampilSkor={tampilSkor}
          />
        ),
        file: teksValuasi(rasio, barisRingkas, rupiahPenuh),
      });
    for (const s of tab.sections) {
      if (s.perPaket || !tampil(s)) continue; // bagian per paket tampil di daftar Paket
      const keys = new Set(s.items.map((i) => i.key));
      const pohon = (item: FormItemNode, anak: boolean) => {
        if (!tampil(item) || item.fieldType === "RASIO") return;
        if (
          item.fieldType === "INDIKATOR" &&
          !indikatorTampil(item, isian[item.key]?.value, paketIndikator.map((p) => p.kode))
        )
          return;
        const bawaan = nilaiBawaan(item);
        if (bawaan !== LEWATI) {
          const nilai = bawaan === undefined ? nilaiTambahan(item) : (bawaan as Nilai);
          const daftar = item.fieldType === "DAFTAR" && nilai ? isian[item.key] : undefined;
          out.push({
            id: item.id,
            anak,
            label: item.label,
            nilai,
            kolom: item.label,
            lebar: !!daftar || (item.key === "petaPaket" && !!nilai),
            isiPenuh:
              item.key === "daftarPaket"
                ? `${paket.length} paket · ${rupiahPenuh(ringkas.A)}`
                : item.key === "petaPaket"
                  ? nilai
                    ? paket
                        .map((pk) => `${pk.name}: ${[teksLokasi(pk), teksWilayah(pk)].filter(Boolean).join(", ") || "–"}`)
                        .join("\n")
                    : undefined
                : (daftar?.value as string[] | undefined)
                    ?.map((id) => {
                      const d = dokumen.find((x) => x.formItemId === item.id && x.barisId === id);
                      return [teksBaris(item.konfig, daftar!.rincian?.[id]), d?.fileName].filter(Boolean).join(" · ");
                    })
                    .join("\n"),
          });
          if (item.key === "skorEvaluasi" && tampilSkor)
            for (const r of skor?.rincian.filter((r) => r.bobot > 0) ?? [])
              out.push({ id: `r-${r.key}`, anak: true, label: r.label ?? r.key, kolom: `Skor ${r.label ?? r.key}`, nilai: `${fmtSkor(r.dapat)} / ${fmtSkor(r.bobot)}` });
        }
        s.items.filter((c) => c.conditionItemId === item.key).forEach((c) => pohon(c, true));
      };
      s.items.filter((i) => !i.conditionItemId || !keys.has(i.conditionItemId)).forEach((i) => pohon(i, false));
    }
    return out;
  };

  /** Baris yang sama dengan layar, sebagai teks (kolom kosong = "–"). */
  const keFile = (): IsiBaris[] =>
    (tabs ?? []).flatMap((t) =>
      barisTab(t).flatMap((b) =>
        (b.file ?? [[(b.anak ? "  " : "") + b.kolom, b.isiPenuh ?? teks(b.nilai).trim()]]).map(
          ([kolom, isi]) => ({ tab: t.label, kolom, isi: isi || "–" }),
        ),
      ),
    );

  const ringkasan = (t: FormTabNode, baris: Baris[]) => {
    if (t.key === "pemaketan") return `${paket.length} paket · ${fmtRupiahRingkas(ringkas.A)}`;
    if (t.key === "evaluasi") {
      if (!tampilSkor) return statusConfig[proyek.status].label;
      return skor?.skorEvaluasi != null ? `Skor ${fmtSkor(Number(skor.skorEvaluasi) * 100)} / 100` : "Belum dievaluasi";
    }
    if (baris.some((b) => b.file)) {
      const n = new Set(paket.filter((p) => p.kategori?.jenis === "UTAMA").map((p) => p.kategoriId)).size;
      return n ? `${n} kategori Utama` : "Belum ada paket Utama";
    }
    const kosong = baris.filter((b) => b.nilai == null || b.nilai === "").length;
    return `${baris.length} kolom${kosong ? ` · ${kosong} belum diisi` : ""}`;
  };

  return {
    kegiatanId,
    tabs,
    sourceData,
    barisTab,
    ringkasan,
    keFile,
    /** Semua yang dipakai barisnya sudah dimuat; `gagal` = ada yang tidak berhasil. */
    siap: (!kegiatanId || !!tabs) && status.siap && (!tampilSkor || skor !== undefined),
    gagal: formGagal || status.gagal,
  };
}

export function IsiUsulan({
  usulan: { kegiatanId, tabs, barisTab, ringkasan, gagal },
  judul,
}: {
  usulan: ReturnType<typeof useIsiUsulan>;
  /** Judul bagian, sebaris dengan tombol Buka/Tutup semua. */
  judul?: React.ReactNode;
}) {
  const [buka, setBuka] = useState<Set<string>>(new Set());
  if (!kegiatanId)
    return <p className="text-sm text-muted-foreground">Kegiatan proyek belum ditentukan, isi usulan belum bisa ditampilkan.</p>;
  if (tabs === null) return <p className="text-sm text-muted-foreground">Memuat isi usulan…</p>;
  if (!tabs.length)
    return (
      <p className="text-sm text-muted-foreground">
        {gagal
          ? "Isi usulan gagal dimuat. Muat ulang halaman ini."
          : "Form kegiatan ini belum disusun admin (Master Data › Form Proyek)."}
      </p>
    );

  const data = tabs.map((t) => ({ tab: t, baris: barisTab(t) }));
  const semuaBuka = buka.size === data.length;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-end gap-3">
        {judul}
        <button
          type="button"
          className="text-xs font-medium text-muted-foreground hover:text-foreground"
          onClick={() => setBuka(semuaBuka ? new Set() : new Set(data.map((d) => d.tab.key)))}
        >
          {semuaBuka ? "Tutup semua" : "Buka semua"}
        </button>
      </div>
      {data.map(({ tab, baris }) => {
        const o = buka.has(tab.key);
        const Ikon = ikonTab(tab.key);
        return (
          <div key={tab.id} className={cn("overflow-hidden rounded-xl border bg-card", o && "shadow-sm")}>
            <button
              type="button"
              aria-expanded={o}
              onClick={() =>
                setBuka((cur) => {
                  const n = new Set(cur);
                  if (n.has(tab.key)) n.delete(tab.key);
                  else n.add(tab.key);
                  return n;
                })
              }
              className={cn(
                "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40",
                o && "border-b bg-muted/50",
              )}
            >
              <span
                className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                  o ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                )}
              >
                <Ikon size={16} aria-hidden />
              </span>
              <span className="flex-1 text-sm font-semibold">{tab.label}</span>
              <span className="text-xs text-muted-foreground">{ringkasan(tab, baris)}</span>
              <ChevronDown
                size={16}
                className={cn("shrink-0 text-muted-foreground transition-transform", o && "rotate-180")}
                aria-hidden
              />
            </button>
            {o && (
              <dl className="px-4 pb-2 text-sm sm:pl-[3.75rem]">
                {baris.length === 0 && <p className="py-3 text-muted-foreground">Tidak ada kolom di tab ini.</p>}
                {baris.map((b, i) => (
                  <div
                    key={b.id}
                    className={cn(
                      "grid grid-cols-1 gap-1 py-2.5",
                      b.lebar ? "gap-2" : "sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4",
                      i > 0 && "border-t border-dashed",
                    )}
                  >
                    {b.label && <dt className={cn("text-muted-foreground", b.anak && "pl-4")}>{b.label}</dt>}
                    <dd className="min-w-0 break-words">
                      {b.nilai == null || b.nilai === "" ? <span className="text-muted-foreground">–</span> : b.nilai}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        );
      })}
    </div>
  );
}

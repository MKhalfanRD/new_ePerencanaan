import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable, { type Styles } from "jspdf-autotable";
import { statusConfig } from "@/components/shared/status-config";
import { kodeKategori } from "./form-score";
import type { IsiBaris } from "@/components/proyek/isi-usulan";
import { rencanaPaket, roPaket, teksLokasi, teksRo, teksWilayah } from "@/components/proyek/paket-template";
import type { Paket, Proyek } from "@/types";

/**
 * Export detail proyek (flowchart-export-detail.pdf, keputusan 21 Okt):
 * isi = layar detail. Ringkasan + Isi usulan (template kegiatan) + Paket per
 * tahun (rencana & realisasi). Angka penuh, kolom kosong "–", tanpa catatan
 * pemeriksaan & riwayat.
 */
const SD = ["rm", "rmp", "pln", "sbsn", "kpbu"] as const;
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;
const tgl = (d: string | Date) => new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

function ringkasan(p: Proyek, pencetak: string): [string, string][] {
  const semua = (p.paket ?? []).flatMap((pk) => pk.alokasi ?? []);
  const jumlah = (st: string) => semua.filter((a) => a.status === st).reduce((s, a) => s + Number(a.total), 0);
  return [
    ["Nama proyek", p.projectName],
    ["Kode proyek", p.kodeProyek ?? "–"],
    ["Kegiatan", p.kegiatan ? `${p.kegiatan.code} · ${p.kegiatan.name}` : "–"],
    ["Balai", p.balai.name],
    ["Periode", p.periode.label],
    ["Status", statusConfig[p.status as keyof typeof statusConfig]?.label ?? p.status],
    ...(p.kegiatan?.formTemplate?.tampilSkor
      ? [["Skor evaluasi", p.skorEvaluasi != null ? `${(Number(p.skorEvaluasi) * 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })} / 100` : "–"] as [string, string]]
      : []),
    ["Total rencana", rp(jumlah("RENCANA"))],
    ["Total realisasi", jumlah("REALISASI") ? rp(jumlah("REALISASI")) : "–"],
    ["Dibuat oleh", `${p.createdBy?.name ?? "–"} · ${tgl(p.createdAt)}`],
    ["Dicetak oleh", `${pencetak} · ${new Date().toLocaleString("id-ID")}`],
  ];
}

/** Isian paket yang bentuknya mengikuti form, sebagai teks (satu baris per isian). */
type TeksPaket = Record<"isian" | "indikator", (pk: Paket) => string>;

const KEPALA_ISIAN = ["Paket", "Kategori", "Satker", "Lokasi", "Tagging dan isian lain", "Aset dan kinerja"];
const KEPALA_TAHUN = ["Tahun", "KRO/RO", "Indikator RO", "Komponen", "Vol RO", "Vol indikator"];
const KEPALA_DANA = ["RM", "RMP", "PLN", "SBSN", "KPBU", "Rencana", "Realisasi"];
type Dana = (number | null)[];
const volume = (v: unknown, satuan?: string | null) =>
  v == null ? "–" : `${Number(v).toLocaleString("id-ID", { maximumFractionDigits: 4 })} ${satuan ?? ""}`.trim();

/** Paket dan rincian tiap tahun rencananya, plus jumlah semuanya. Rupiah = angka, yang kosong null. */
function isiPaket(p: Proyek, teks: TeksPaket) {
  const total = KEPALA_DANA.map(() => 0);
  const paket = (p.paket ?? []).map((pk) => {
    const isian = [
      pk.name,
      pk.kategori ? `${kodeKategori(pk.kategori)} ${pk.kategori.name}` : "",
      pk.satker?.name ?? "",
      [teksLokasi(pk), teksWilayah(pk)].filter(Boolean).join("\n"),
      teks.isian(pk),
      teks.indikator(pk),
    ];
    const rencana = rencanaPaket(pk);
    const tahun: { rincian: (string | number)[]; dana: Dana }[] = rencana.map((a) => {
      const real = pk.alokasi.find((x) => x.status === "REALISASI" && x.tahun === a.tahun);
      const dana = [...SD.map((k) => Number(a[k]) || null), Number(a.total), real ? Number(real.total) : null];
      dana.forEach((v, i) => (total[i] += v ?? 0));
      return {
        rincian: [
          a.tahun,
          teksRo(a.ro) || "–",
          a.indikatorRo?.nama ?? "–",
          a.komponen ? `${a.komponen.code} ${a.komponen.name} (${a.komponen.jenis === "PENDUKUNG" ? "pendukung" : "utama"})` : "–",
          volume(a.outputTarget, a.ro?.satuan?.name),
          volume(a.outcomeTarget, a.satuanIro),
        ],
        dana,
      };
    });
    // Paket lama yang belum punya tahun tetap tercantum.
    if (!rencana.length)
      tahun.push({ rincian: ["–", roPaket(pk).map(teksRo).join(", ") || "–", "–", "–", "–", "–"], dana: KEPALA_DANA.map(() => null) });
    return { isian, tahun };
  });
  return { paket, total: total.map((v) => v || null) as Dana };
}

const namaFile = (p: Proyek) =>
  `proyek-${(p.kodeProyek ?? p.projectName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${new Date().toISOString().slice(0, 10)}`;

export function unduhDetailExcel(p: Proyek, isi: IsiBaris[], teks: TeksPaket, pencetak: string) {
  const wb = XLSX.utils.book_new();

  const ws1 = XLSX.utils.aoa_to_sheet([["Kolom", "Isi"], ...ringkasan(p, pencetak)]);
  ws1["!cols"] = [{ wch: 18 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, ws1, "Ringkasan");

  const ws2 = XLSX.utils.aoa_to_sheet([["Tab", "Kolom", "Isi"], ...isi.map((b) => [b.tab, b.kolom, b.isi])]);
  ws2["!cols"] = [{ wch: 22 }, { wch: 40 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, ws2, "Isi usulan");

  const { paket, total } = isiPaket(p, teks);
  const kepala = [...KEPALA_ISIAN, ...KEPALA_TAHUN];
  const baris = [
    ...paket.flatMap((x) => x.tahun.map((t) => [...x.isian.map((v) => v || "–"), ...t.rincian, ...t.dana])),
    ...(paket.length ? [["Total", ...kepala.slice(1).map(() => ""), ...total]] : []),
  ];
  const ws3 = XLSX.utils.aoa_to_sheet([
    [...kepala, ...KEPALA_DANA.map((k) => `${k} (Rp)`)],
    ...baris.map((r) => r.map((v) => v ?? "–")),
  ]);
  ws3["!cols"] = [
    ...KEPALA_ISIAN.map(() => ({ wch: 28 })),
    ...[8, 28, 28, 28, 14, 14].map((wch) => ({ wch })),
    ...KEPALA_DANA.map(() => ({ wch: 18 })),
  ];
  // Rupiah sebagai angka berformat ribuan (bisa dijumlah di Excel).
  baris.forEach((_, i) =>
    KEPALA_DANA.forEach((_, j) => {
      const sel = ws3[XLSX.utils.encode_cell({ r: i + 1, c: kepala.length + j })];
      if (typeof sel?.v === "number") sel.z = "#,##0";
    }),
  );
  XLSX.utils.book_append_sheet(wb, ws3, "Paket");

  XLSX.writeFile(wb, `${namaFile(p)}.xlsx`);
}

const ORANYE: [number, number, number] = [178, 75, 10];

export function unduhDetailPdf(p: Proyek, isi: IsiBaris[], teks: TeksPaket, pencetak: string) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text("Detail proyek", 14, 14);
  doc.setFontSize(14);
  doc.setTextColor(20);
  const judul = doc.splitTextToSize(p.projectName, 180);
  doc.text(judul, 14, 21);
  let y = 21 + judul.length * 6;

  autoTable(doc, {
    startY: y,
    body: ringkasan(p, pencetak),
    theme: "plain",
    styles: { fontSize: 8.5, cellPadding: 1.2 },
    columnStyles: { 0: { cellWidth: 38, textColor: 110 } },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Satu tabel per tab, urutan sama dengan layar.
  const tabs = [...new Set(isi.map((b) => b.tab))];
  for (const tab of tabs) {
    autoTable(doc, {
      startY: y,
      head: [[tab, ""]],
      body: isi.filter((b) => b.tab === tab).map((b) => [b.kolom, b.isi]),
      styles: { fontSize: 8, cellPadding: 1.6, overflow: "linebreak" },
      headStyles: { fillColor: ORANYE, textColor: 255 },
      columnStyles: { 0: { cellWidth: 62, textColor: 90 } },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }

  // Paket: halaman mendatar, angka penuh. Isian paket ditulis sekali, rincian
  // tiap tahunnya di bawahnya; sumber dana yang tidak dipakai tidak dicetak.
  const { paket, total } = isiPaket(p, teks);
  const dipakai = <T,>(dana: T[]) => dana.filter((_, i) => i >= SD.length || total[i]);
  const angka = (dana: Dana) => dipakai(dana).map((v) => v?.toLocaleString("id-ID") ?? "–");
  const kepala = [...KEPALA_TAHUN, ...dipakai(KEPALA_DANA)];
  const lebar = (content: string, styles: Partial<Styles> = {}) => [{ content, colSpan: kepala.length, styles }];
  doc.addPage("a4", "landscape");
  doc.setFontSize(12);
  doc.setTextColor(20);
  doc.text(`Paket · ${p.projectName}`, 14, 14);
  autoTable(doc, {
    startY: 19,
    head: [kepala],
    body: paket.flatMap(({ isian: [nama, ...isi], tahun }) => {
      const rinci = isi
        .map((v, i) => v && (i === 3 ? v : `${KEPALA_ISIAN[i + 1]}: ${v.replaceAll("\n", i === 2 ? ", " : "; ")}`))
        .filter(Boolean)
        .join("\n");
      return [
        lebar(nama, { fontStyle: "bold", fontSize: 8, textColor: 20, fillColor: [246, 241, 237] }),
        ...(rinci ? [lebar(rinci)] : []),
        ...tahun.map((t) => [...t.rincian, ...angka(t.dana)]),
      ];
    }),
    foot: paket.length
      ? [[{ content: "Total", colSpan: KEPALA_TAHUN.length }, ...angka(total)]]
      : [lebar("Belum ada paket", { fontStyle: "normal" })],
    showFoot: "lastPage",
    theme: "plain",
    styles: { fontSize: 7, cellPadding: 1.4, overflow: "linebreak", textColor: 60, lineColor: 225, lineWidth: { bottom: 0.1 } },
    headStyles: { fillColor: ORANYE, textColor: 255 },
    footStyles: { textColor: 20 },
    columnStyles: Object.fromEntries(
      kepala.map((_, i) => [
        i,
        i === 0 ? { cellWidth: 11 } : i < 4 ? {} : { cellWidth: i < KEPALA_TAHUN.length ? 21 : ("wrap" as const) },
      ]),
    ),
    didParseCell: ({ cell, column }) => {
      if (column.index >= 4) cell.styles.halign = "right";
    },
  });

  doc.save(`${namaFile(p)}.pdf`);
}

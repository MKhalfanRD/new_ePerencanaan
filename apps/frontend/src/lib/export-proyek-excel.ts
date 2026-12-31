import { bukuBaru, gayaJudul, lebar, pasangDaftar, simpanExcel } from "./template-excel";

/** Satu kegiatan dari GET /import/export: satu baris = satu tahun satu paket. */
export interface TabelProyek {
  kegiatan: { id: string; name: string; program: { code: string; name: string } } | null;
  /** `info` = hanya untuk dibaca, `daftar` = isinya satu pilihan. */
  kolom: { label: string; info?: boolean; rupiah?: boolean; daftar?: boolean }[];
  baris: (string | number | null)[][];
}

const JUDUL = 4; // baris judul kolom; importer mencarinya di lima baris pertama
const MAKS_SEL = 32_767; // batas huruf satu sel di Excel

/**
 * Export semua proyek: satu sheet per kegiatan, kolomnya sama dengan template
 * import. Jadi filenya bisa ditambah baris tahun atau paket, lalu diunggah lagi
 * lewat Import Excel.
 */
export async function exportProyekToExcel(tabel: TabelProyek[]) {
  const wb = await bukuBaru();
  const pilihan = wb.addWorksheet("_Lists", { state: "veryHidden" });
  let kolomPilihan = 0;
  for (const { kegiatan, kolom, baris } of tabel) {
    const nama = kegiatan ? `${kegiatan.program.code}.${kegiatan.id}` : "Tanpa kegiatan";
    const ws = wb.addWorksheet(nama.replace(/[\\/*?[\]:]/g, "-").slice(0, 31), {
      views: [{ state: "frozen", xSplit: 2, ySplit: JUDUL }],
    });
    ws.addRow([kegiatan ? `Program ${kegiatan.program.code} · ${kegiatan.program.name}` : "Kegiatan belum ditentukan"]);
    ws.addRow([kegiatan ? `Kegiatan ${kegiatan.id} · ${kegiatan.name}` : ""]);
    ws.addRow([
      "Untuk menambah paket atau tahun, tambahkan barisnya di bawah lalu unggah file ini lewat Import Excel. Data yang sudah ada tidak berubah. Kolom yang judulnya tanpa warna hanya untuk dibaca.",
    ]);
    ws.addRow(kolom.map((k) => k.label));
    ws.addRows(baris.map((b) => b.map((v) => (typeof v === "string" ? v.slice(0, MAKS_SEL) : v))));
    ws.getRow(1).font = { bold: true };
    ws.getRow(3).font = { color: { argb: "FF78716C" } };
    const akhir = JUDUL + baris.length;
    kolom.forEach((k, i) => {
      gayaJudul(ws.getCell(JUDUL, i + 1), k.info ? "info" : "biasa");
      const isi = baris.map((b) => b[i]);
      const kol = ws.getColumn(i + 1);
      kol.width = k.rupiah ? 20 : lebar(k.label, isi.slice(0, 300), 45);
      if (k.rupiah) kol.numFmt = "#,##0";
      const unik = [...new Set(isi)].filter((v) => v != null).sort();
      if (!k.daftar || !unik.length) return;
      const daftar = pilihan.getColumn(++kolomPilihan);
      daftar.values = unik;
      pasangDaftar(
        ws,
        `${kol.letter}${JUDUL + 1}:${kol.letter}${akhir + 1000}`,
        `_Lists!$${daftar.letter}$1:$${daftar.letter}$${unik.length}`,
      );
    });
    ws.autoFilter = { from: { row: JUDUL, column: 1 }, to: { row: akhir, column: kolom.length } };
  }
  await simpanExcel(wb, `proyek-paket-${new Date().toLocaleDateString("sv-SE")}`);
}

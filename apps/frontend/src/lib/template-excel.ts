import type { Cell, DataValidation, Workbook, Worksheet } from "exceljs";

export interface KolomTemplate {
  label: string;
  wajib?: boolean;
  contoh?: string | number;
  keterangan?: string;
}

export interface TemplateExcel {
  /** Nama file tanpa ekstensi, mis. "template-balai". */
  nama: string;
  /** Judul pilihan di dialog (kalau ada >1 template). */
  judul?: string;
  kolom: KolomTemplate[];
  /** Nama sheet data (default "Data"); importer membaca sheet pertama. */
  sheet?: string;
  /** Judul kolom -> pilihannya: jadi sheet "Pilihan" dan daftar di sel kolom itu. */
  pilihan?: Record<string, string[]>;
}

/** ExcelJS cukup besar, jadi baru dimuat saat filenya dibuat. */
export const bukuBaru = async (): Promise<Workbook> => new (await import("exceljs")).default.Workbook();

export async function simpanExcel(wb: Workbook, nama: string) {
  const url = URL.createObjectURL(
    new Blob([await wb.xlsx.writeBuffer()], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nama}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Judul kolom: jingga = wajib, abu-abu = biasa, tanpa warna = hanya untuk dibaca. */
export function gayaJudul(sel: Cell, jenis: "wajib" | "biasa" | "info" = "biasa") {
  sel.font = { bold: true, ...(jenis === "info" && { color: { argb: "FF78716C" } }) };
  if (jenis === "info") return;
  sel.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: jenis === "wajib" ? "FFFFD9BF" : "FFE7E5E4" },
  };
}

/** Daftar pilihan di sel. Isi lain tetap bisa diketik, mis. beberapa pilihan
 * yang dipisah titik koma. */
export function pasangDaftar(ws: Worksheet, sel: string, rujukan: string) {
  const { dataValidations } = ws as Worksheet & {
    dataValidations: { add: (sel: string, aturan: DataValidation) => void };
  };
  dataValidations.add(sel, { type: "list", allowBlank: true, showErrorMessage: false, formulae: [rujukan] });
}

const huruf = (ws: Worksheet, i: number) => ws.getColumn(i + 1).letter;
export const lebar = (judul: string, isi: unknown[], maks = 60) =>
  Math.min(maks, Math.max(12, judul.length + 2, ...isi.map((x) => String(x ?? "").length + 2)));

/**
 * Unduh template import: sheet pertama = judul kolom kosong (yang dibaca
 * saat import), sheet "Petunjuk" = penjelasan & contoh tiap kolom. Kolom
 * pertama Petunjuk = nomor urut, supaya nama kolom (mis. "KodeProyek"/"TA")
 * tidak pernah muncul di sel pertama dan dikira header data oleh importer.
 */
export async function unduhTemplate({ nama, kolom, sheet = "Data", pilihan = {} }: TemplateExcel) {
  const wb = await bukuBaru();
  const data = wb.addWorksheet(sheet.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  const petunjuk = wb.addWorksheet("Petunjuk", { views: [{ state: "frozen", ySplit: 1 }] });
  const daftar = Object.entries(pilihan);
  const lembar = daftar.length ? wb.addWorksheet("Pilihan", { views: [{ state: "frozen", ySplit: 1 }] }) : null;

  petunjuk.addRow(["No", "Kolom", "Wajib", "Contoh isian", "Keterangan"]);
  [5, 36, 10, 50, 80].forEach((w, i) => (petunjuk.getColumn(i + 1).width = w));
  kolom.forEach((k, i) => {
    petunjuk.addRow([i + 1, k.label, k.wajib ? "Wajib" : "Opsional", k.contoh ?? "", k.keterangan ?? ""]);
    const judul = data.getCell(1, i + 1);
    judul.value = k.label;
    gayaJudul(judul, k.wajib ? "wajib" : "biasa");
    judul.note = [k.wajib ? "Wajib diisi." : "Boleh kosong.", k.keterangan, k.contoh && `Contoh: ${k.contoh}`]
      .filter(Boolean)
      .join("\n");
    data.getColumn(i + 1).width = lebar(k.label, []);
  });
  daftar.forEach(([judul, isi], i) => {
    const kol = lembar!.getColumn(i + 1);
    kol.values = [judul, ...isi];
    kol.width = lebar(judul, isi);
    const ke = kolom.findIndex((k) => k.label === judul);
    if (ke >= 0)
      pasangDaftar(
        data,
        `${huruf(data, ke)}2:${huruf(data, ke)}5000`,
        `Pilihan!$${huruf(lembar!, i)}$2:$${huruf(lembar!, i)}$${isi.length + 1}`,
      );
  });
  for (const ws of [petunjuk, lembar]) ws?.getRow(1).eachCell((sel) => gayaJudul(sel));
  await simpanExcel(wb, nama);
}

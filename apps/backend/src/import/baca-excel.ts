import { BadRequestException } from '@nestjs/common';
import { deepStrictEqual, strictEqual } from 'assert';
import * as XLSX from 'xlsx';
import { IsiBaris, kolomDaftar, KOLOM_NAMA, teksBaris } from '../common/daftar-isian';
import { SUMBER, Sumber } from '../saldo-kegiatan/saldo';

/**
 * Membaca file Import: satu baris = satu tahun pelaksanaan satu paket. Kolom
 * dikenali dari namanya, jadi urutannya bebas. Kolom di luar daftar ini
 * dicocokkan ImportService dengan isian Form Proyek.
 */

interface InfoKolom {
  label: string;
  /** Nama di Kertas Kerja Renstra dan format lama. */
  lain?: string[];
  wajib?: boolean;
  contoh?: string | number;
  ket?: string;
  /** Masih dibaca, tapi tidak ditawarkan di template. */
  lama?: boolean;
}
const daftarKolom = <K extends string>(kolom: Record<K, InfoKolom>) => kolom;
const RUPIAH = 'Rupiah penuh, tanpa titik';

/** Kolom tetap, urut seperti di template. Isian form disisipkan sebelum `kodePaket`. */
export const KOLOM = daftarKolom({
  kodeProyek: { label: 'KodeProyek', ket: 'Kosong = dibuat otomatis. Isi kode proyek yang sudah ada untuk menambah paket atau tahunnya' },
  namaProyek: { label: 'Nama Proyek', wajib: true, contoh: 'Bendungan A', ket: 'Kosong = proyek yang sama dengan baris di atasnya' },
  balai: { label: 'Balai', lain: ['Unit Kerja'], wajib: true, contoh: 'BALAI WILAYAH SUNGAI SUMATERA I' },
  kegiatan: { label: 'KdKegiatan', lain: ['kdgiat'], wajib: true, contoh: 7693, ket: 'Satu proyek hanya satu kegiatan' },
  ws: { label: 'NamaWilayahSungai', lain: ['Wilayah Sungai'], contoh: 'Alas - Singkil', ket: 'Nama atau kodenya' },
  keterangan: { label: 'Keterangan', contoh: 'Surat Bupati Klaten 500/2017', ket: 'Keterangan untuk sumber usulan di baris yang sama' },
  kodePaket: { label: 'KodePaket', ket: 'Kosong = dibuat otomatis, paketnya dikenali dari namanya' },
  namaPaket: { label: 'NamaPaket', wajib: true, contoh: 'Pembangunan Bendungan A Paket I', ket: 'Kosong = paket yang sama dengan baris di atasnya, untuk tahun berikutnya' },
  kategori: { label: 'KategoriPaket', contoh: '7693.K.1', ket: 'Kode atau nama kategorinya' },
  satker: { label: 'Satker', ket: 'Nama satker di balai itu' },
  provinsi: { label: 'Provinsi', lain: ['LOKUS'], contoh: 'Aceh' },
  kota: { label: 'kab/kota', lain: ['KotaKabupaten'], contoh: 'Kota Banda Aceh' },
  kecamatan: { label: 'kecamatan' },
  desa: { label: 'desa', lain: ['Kelurahan', 'Desa/Kelurahan'], ket: 'Desa atau kelurahan di kecamatan itu' },
  lat: { label: 'Lat', contoh: 5.5408 },
  long: { label: 'Long', contoh: 95.3363 },
  tahun: { label: 'Tahun', lain: ['TA'], wajib: true, contoh: 2026, ket: 'Satu baris untuk satu tahun' },
  kro: { label: 'KdKRO', wajib: true, contoh: 'CBR', ket: 'Boleh kosong kalau RO dipilih dari daftarnya' },
  ro: { label: 'kdRO', wajib: true, contoh: '001', ket: 'Pilih dari daftar, atau tulis kodenya saja. Kosong = sama dengan tahun sebelumnya' },
  kdKomponen: { label: 'KdKomponen', contoh: 103, ket: 'Yang belum ada di Master Data ikut dibuat' },
  nmKomponen: { label: 'NmKomponen', contoh: 'Konstruksi Pembangunan' },
  iro: { label: 'IRO', lain: ['Indikator RO'], contoh: 'Jumlah tampungan air', ket: 'Nama indikator RO. Yang belum ada di Master Data ikut dibuat' },
  satuanIro: { label: 'Satuan IRO', lain: ['OutcomeSatuan', 'Sat IRO'], contoh: 'juta m3' },
  volRo: { label: 'VolOutput', lain: ['V OUTPUT', 'V RO', 'Vol RO'], contoh: 1, ket: 'Volume RO' },
  volIro: { label: 'VolOutcome', lain: ['Vol indikator'], contoh: 12.5, ket: 'Volume indikator RO' },
  rm: { label: 'SumberDana_RM', lain: ['RM'], contoh: 2500000000, ket: RUPIAH },
  rmp: { label: 'SumberDana_RMP', lain: ['RMP'], ket: RUPIAH },
  pln: { label: 'SumberDana_PLN', lain: ['PLN'], ket: RUPIAH },
  sbsn: { label: 'SumberDana_SBSN', lain: ['SBSN'], ket: RUPIAH },
  kpbu: { label: 'SumberDana_KPBU', lain: ['KPBU'], lama: true },
  total: { label: 'SumberDanaAll', lain: ['Jumlah'], lama: true },
  kdBalai: { label: 'KdBalai', lama: true },
  kodeWs: { label: 'KodeWS', lama: true },
  satuanRo: { label: 'OutputSatuan', lain: ['Sat RO'], lama: true },
});
export type Kolom = keyof typeof KOLOM;
const SEMUA = Object.keys(KOLOM) as Kolom[];
const ANGKA = ['tahun', 'volRo', 'volIro', 'total', ...SUMBER] as const;
const KOORDINAT = ['lat', 'long'] as const;
type KolomTeks = Exclude<Kolom, (typeof ANGKA)[number] | (typeof KOORDINAT)[number]>;
const TEKS = SEMUA.filter((k) => ![...ANGKA, ...KOORDINAT].includes(k as never)) as KolomTeks[];
const WAJIB = SEMUA.filter((k) => KOLOM[k].wajib);
/** Panjang kolomnya di database. */
const PANJANG: Partial<Record<KolomTeks, number>> = {
  kodeProyek: 45, kodePaket: 50, namaPaket: 255, kdKomponen: 10, nmKomponen: 255, iro: 255, satuanIro: 50,
};
const BATAS_ANGKA = 1e14; // muat di kolom volume maupun rupiah

export type BarisExcel = Record<KolomTeks, string> &
  Record<'volRo' | 'volIro' | 'lat' | 'long', number | null> &
  Record<'tahun' | Sumber, number> & {
    sheet: string;
    baris: number;
    /** Kolom lain: nama kolom (rapi) -> isi selnya. */
    isian: Record<string, unknown>;
    /** Alasan baris ini ditolak: paketnya tidak masuk, isian proyeknya tetap dipakai. */
    salah?: string;
    /** Tahun, volume, dan dananya kosong semua. */
    tanpaTahun: boolean;
  };
export interface GalatImport {
  excelRowNumber: number;
  sheet: string;
  namaProyek: string;
  balaiName: string;
  reason: string;
}
export const galatBaris = (b: BarisExcel): GalatImport => ({
  excelRowNumber: b.baris,
  sheet: b.sheet,
  namaProyek: b.namaProyek || '(kosong)',
  balaiName: b.balai || '(kosong)',
  reason: b.salah!,
});

/** "RPJMN · Prioritas Nasional (PN)" -> "rpjmnprioritasnasionalpn": dasar semua pencocokan. */
export const rapi = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Isi sel. Tanda ` di depan hanya menjaga angka nol kode di Excel. */
export const teks = (v: unknown) => String(v ?? '').trim().replace(/^`/, '');
const NAMA_KOLOM = new Map(SEMUA.flatMap((k) => [KOLOM[k].label, ...(KOLOM[k].lain ?? [])].map((n) => [rapi(n), k] as const)));
export const namaKolomTetap = (nama: string) => NAMA_KOLOM.has(rapi(nama));
/** Kolom keterangan milik master (nama RO, satuan ISP/ISK): tidak perlu dibaca. */
const MILIK_MASTER = ['namaro', 'namaronomenklatur', 'satuanisp', 'satuanisk'];

export function kelompok<T>(daftar: T[], kunci: (x: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const x of daftar) {
    const k = kunci(x);
    const ada = m.get(k);
    if (ada) ada.push(x);
    else m.set(k, [x]);
  }
  return [...m.values()];
}

/** Angka dari sel, termasuk yang diketik sebagai teks ("Rp 2.500.000", "1,5").
 * null = kosong atau "-", NaN = bukan angka. */
export function angka(v: unknown): number | null {
  if (typeof v === 'number') return v;
  const s = teks(v).replace(/^rp\.?\s*/i, '').replace(/\s/g, '');
  if (!s || /^-+$/.test(s)) return null;
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^[1-9]\d{0,2}(,\d{3})+(,\d{3}|\.\d+)$/.test(s)) return Number(s.replace(/,/g, ''));
  return Number(s.replace(',', '.'));
}

/** Tanggal dari sel -> "2026-12-31". */
export function tanggal(v: unknown): string | undefined {
  const gabung = (y: number | string, m: number | string, d: number | string) => {
    const t = [y, m, d].map((x, i) => String(x).padStart(i ? 2 : 4, '0')).join('-');
    return new Date(t).toJSON()?.startsWith(t) ? t : undefined;
  };
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d && gabung(d.y, d.m, d.d);
  }
  const [, y, m, d] = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(teks(v)) ?? [];
  if (y) return gabung(y, m, d);
  const [, hari, bulan, tahun] = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(teks(v)) ?? [];
  return tahun && gabung(tahun, bulan, hari);
}

/** Isi sel yang artinya tidak ada, mis. "Tidak", "0", "NON ISK". */
export const tidak = (v: unknown) => /^(0|tidak(ada)?|belum(ada)?|no|false|non(is[kp]|s[kp]))?$/.test(rapi(v));

/** Beberapa isi dalam satu sel: dipisah titik koma atau baris baru, boleh
 * bernomor ("1. A 2. B" dalam satu baris juga dipisah). */
export const pisah = (v: unknown) =>
  teks(v)
    .split(/^1[.)]\s/.test(teks(v)) ? /[;\n]+|\s+(?=\d{1,2}[.)]\s)/ : /[;\n]+/)
    .map((x) => x.replace(/^\s*\d{1,2}[.)]\s+/, '').trim())
    .filter(Boolean);

/** Satu baris isian DAFTAR, kebalikan teksBaris: "DED (2020), Anggaran Rp 45.000.000".
 * Yang tidak dikenali sebagai kolomnya tetap jadi bagian namanya. */
export function bacaBaris(konfig: unknown, isi: string): IsiBaris {
  const kolom = kolomDaftar(konfig).filter((k) => k.key !== KOLOM_NAMA && k.aktif !== false);
  const tahun = kolom.find((k) => k.jenis === 'TAHUN');
  const nilai: Record<string, string | number> = {};
  let nama = isi;
  const letak = (label: string) => isi.toLowerCase().indexOf(`, ${label.toLowerCase()} `);
  for (const k of kolom.filter((k) => k !== tahun && letak(k.label) >= 0).sort((a, b) => letak(b.label) - letak(a.label))) {
    const v = nama.slice(letak(k.label) + k.label.length + 3).trim();
    const n = k.jenis === 'TEKS' ? v : angka(v);
    if (!n || (typeof n === 'number' && !(n >= 0))) continue;
    nilai[k.key] = n;
    nama = nama.slice(0, letak(k.label));
  }
  const [, awal, t] = (tahun && /^(.*\S)\s*\(((?:19|20)\d\d)\)$/.exec(nama)) ?? [];
  if (awal) {
    nama = awal;
    nilai[tahun!.key] = Number(t);
  }
  return { nama, ...(Object.keys(nilai).length && { isi: nilai }) };
}

export interface Pilihan {
  value: string;
  label: string;
  kode?: string | null;
}
/** Pilihan yang dimaksud satu isi: kode atau namanya sama, atau satu-satunya
 * yang namanya memuat (atau termuat di) isi itu. */
export function cariPilihan<T extends Pilihan>(daftar: T[], isi: string): T | undefined {
  // Nomor "ISK 04 …" di Kertas Kerja Renstra tidak ada di master.
  const bentuk = [isi, isi.replace(/^\s*i?s[kp]\s*\d+[\s.:-]*/i, ''), isi.replace(/\(.*?\)/g, '')].map(rapi).filter(Boolean);
  const sama = daftar.find((p) =>
    [p.label, p.kode, p.kode && p.kode + p.label].some((n) => n && bentuk.includes(rapi(n))),
  );
  if (sama) return sama;
  const mirip = daftar.filter((p) => {
    const nama = rapi(p.label);
    return bentuk.some((b) => (b.length > 4 && nama.includes(b)) || (nama.length > 7 && b.includes(nama)));
  });
  return mirip.length === 1 ? mirip[0] : undefined;
}

/** Beberapa pilihan dalam satu isi, mis. "FKB, MPA". Kosong = tidak ditemukan. */
export function cariSemua<T extends Pilihan>(daftar: T[], isi: string): T[] {
  const satu = cariPilihan(daftar, isi);
  if (satu) return [satu];
  const bagian = isi.split(/,|\bdan\b/i).filter((x) => x.trim());
  const ketemu = bagian.length > 1 ? bagian.flatMap((x) => cariPilihan(daftar, x) ?? []) : [];
  return ketemu.length === bagian.length ? ketemu : [];
}

export function bacaFile(isi: Buffer, bawaan: { balai?: string; kegiatan?: string } = {}) {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(isi, { type: 'buffer', cellFormula: false, cellHTML: false, cellText: false });
  } catch {
    throw new BadRequestException('File tidak bisa dibaca. Simpan ulang sebagai .xlsx tanpa kata sandi, lalu coba lagi.');
  }
  const baris: BarisExcel[] = [];
  const renstra: string[] = [];
  const dilewati: string[] = [];
  /** Baris yang totalnya tidak sama dengan jumlah sumber dananya. */
  const beda: string[] = [];
  /** Judul asli kolom lain. */
  const judul = new Map<string, string>();

  for (const sheet of wb.SheetNames) {
    if (['petunjuk', 'pilihan', 'lists'].includes(rapi(sheet))) continue; // bawaan template dan Export Excel
    const tabel = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet], { header: 1, defval: null });
    const h = tabel.slice(0, 5).findIndex((r) => ['namaproyek', 'kdro'].every((n) => r.some((c) => rapi(c) === n)));
    if (h < 0) {
      dilewati.push(sheet);
      continue;
    }
    const posisi: Partial<Record<Kolom, number[]>> = {};
    const lain: [string, number][] = [];
    tabel[h].forEach((c, i) => {
      const n = rapi(c);
      const k = NAMA_KOLOM.get(n);
      if (k) (posisi[k] ??= []).push(i);
      else if (n && !MILIK_MASTER.includes(n)) {
        lain.push([n, i]);
        judul.set(n, teks(c).replace(/\s+/g, ' '));
      }
    });
    const nama = (k: Kolom) => (posisi[k] ? teks(tabel[h][posisi[k][0]]) : KOLOM[k].label);
    // Kertas Kerja Renstra tidak punya kolom paket: satu proyek = satu paket bernama sama.
    const tanpaPaket = !posisi.namaPaket;
    const kurang = WAJIB.filter((k) => !posisi[k] && k !== 'namaPaket' && !bawaan[k as keyof typeof bawaan]);
    if (kurang.length)
      throw new BadRequestException(`Sheet "${sheet}": kolom ${kurang.map(nama).join(', ')} tidak ditemukan`);
    if (tanpaPaket) renstra.push(sheet);

    const awal = XLSX.utils.decode_range(wb.Sheets[sheet]['!ref']!).s.r + h + 2;
    let atas: BarisExcel | undefined;
    tabel.slice(h + 1).forEach((r, i) => {
      const sel = (k: Kolom) => posisi[k]?.map((x) => r[x]).find((v) => teks(v));
      if (!SEMUA.some((k) => sel(k) != null)) return; // kosong, atau hanya catatan di pinggir tabel
      const b = { sheet, baris: awal + i, isian: {} } as BarisExcel & { total: number | null };
      const semua = b as Record<string, any>;
      for (const k of TEKS) b[k] = teks(sel(k)).replace(/\s+/g, ' ').replace(/^-+$/, '');
      for (const k of ANGKA) semua[k] = angka(sel(k));
      for (const k of KOORDINAT) b[k] = sel(k) == null ? null : Number(teks(sel(k)).replace(',', '.'));
      for (const [n, x] of lain) if (teks(r[x]) && !(n in b.isian)) b.isian[n] = r[x];
      // "RBS.001 Jaringan irigasi" dari daftar di template: KRO dan RO dalam satu sel.
      const [, kro, ro] = /^(?:\d{4}\.)?([a-z]{3})\.([a-z\d]{3})\b/i.exec(b.ro) ?? [];
      if (ro) Object.assign(b, { kro, ro });
      b.kro = b.kro.toUpperCase();
      for (const k of ['ro', 'kdKomponen'] as const) b[k] = b[k].replace(/^\d{1,2}$/, (x) => x.padStart(3, '0'));
      // IRO di Kertas Kerja Renstra berisi volumenya, bukan nama indikatornya.
      const volume = angka(b.iro);
      if (!Number.isNaN(volume)) {
        b.volIro ??= volume;
        b.iro = '';
      }

      // Yang dikosongkan sama dengan baris di atasnya: proyek, lalu paket, lalu RO.
      const lanjutan = (...kunci: KolomTeks[]) =>
        !!atas && !tanpaPaket && kunci.every((k) => !b[k] || rapi(b[k]) === rapi(atas![k]));
      const salin = (...kunci: KolomTeks[]) => kunci.forEach((k) => (b[k] ||= atas![k]));
      if (lanjutan('kodeProyek', 'namaProyek', 'balai')) {
        salin('kodeProyek', 'namaProyek', 'balai', 'kdBalai', 'kegiatan', 'ws', 'kodeWs');
        if (lanjutan('kodePaket', 'namaPaket')) {
          salin('kodePaket', 'namaPaket');
          if (!b.kro && !b.ro) salin('kro', 'ro', 'kdKomponen', 'nmKomponen', 'iro', 'satuanIro');
        }
      }
      b.balai ||= b.kdBalai || (bawaan.balai ?? '');
      b.kegiatan ||= bawaan.kegiatan ?? '';
      if (tanpaPaket) b.namaPaket = b.namaProyek;
      atas = b;

      const salah: string[] = [];
      const kosong = WAJIB.filter((k) => (k === 'tahun' ? b.tahun == null : !semua[k]));
      if (kosong.length) salah.push(`Belum diisi: ${kosong.map(nama).join(', ')}`);
      else if (!Number.isInteger(b.tahun) || b.tahun < 1900 || b.tahun > 2100)
        salah.push(`${nama('tahun')} "${teks(sel('tahun'))}" tidak valid`);
      b.tanpaTahun = ANGKA.every((k) => semua[k] == null);
      const dana = SUMBER.reduce((s, k) => s + (b[k] || 0), 0);
      for (const k of ['volRo', 'volIro', ...SUMBER, ...(dana ? [] : ['total' as const])] as const) {
        const n = b[k];
        if (Number.isNaN(n)) salah.push(`${nama(k)} "${teks(sel(k))}" bukan angka`);
        else if (n != null && !(n >= 0 && n < BATAS_ANGKA))
          salah.push(`${nama(k)} harus antara 0 dan ${(BATAS_ANGKA - 1).toLocaleString('id-ID')}`);
      }
      for (const [k, maks] of Object.entries(PANJANG) as [KolomTeks, number][])
        if (b[k].length > maks) salah.push(`${nama(k)} lebih dari ${maks} huruf`);
      baris.push(b);
      if (salah.length) {
        b.salah = salah.join('. ');
        return;
      }
      // Yang diisi hanya totalnya: dicatat sebagai RM.
      if (!dana) b.rm = b.total ?? 0;
      else if (b.total && Math.abs(b.total - dana) >= 1) beda.push(`${sheet} baris ${b.baris}`);
      for (const k of SUMBER) b[k] = Math.round(b[k] ?? 0);
    });
  }
  if (!baris.length)
    throw new BadRequestException(
      'Tidak ada data proyek di file ini. Judul kolomnya harus ada di lima baris pertama, paling sedikit "Nama Proyek" dan "kdRO".',
    );

  return { baris, renstra, dilewati, beda, judul };
}

// npx ts-node -T src/import/baca-excel.ts
if (require.main === module) {
  deepStrictEqual(
    ['Rp 2.500.000', '1,5', '0.005', '1.250.000,5', '1,250,000', ' -  ', '', '7 unit', 12, '`001'].map(angka),
    [2500000, 1.5, 0.005, 1250000.5, 1250000, null, null, NaN, 12, 1],
  );
  deepStrictEqual(['31/12/2026', '2026-02-30', 46022, 'x'].map(tanggal), ['2026-12-31', undefined, '2025-12-31', undefined]);
  deepStrictEqual(pisah('1. DED (2020);\n2) Studi'), ['DED (2020)', 'Studi']);
  deepStrictEqual(pisah('1. Pemda 2. Dirjen'), ['Pemda', 'Dirjen']);
  deepStrictEqual(pisah('SK No 2. Tahun 2020'), ['SK No 2. Tahun 2020']);

  const konfig = {
    kolom: [
      { key: 'nama', label: 'Nama', jenis: 'TEKS' },
      { key: 'tahun', label: 'Tahun', jenis: 'TAHUN' },
      { key: 'anggaran', label: 'Anggaran', jenis: 'RUPIAH' },
      { key: 'vol', label: 'Vol output', jenis: 'TEKS' },
    ],
  };
  const contohBaris: IsiBaris[] = [
    { nama: 'DED, LARAP (rev)', isi: { tahun: 2020, anggaran: 45_000_000, vol: '1 dokumen' } },
    { nama: 'Studi, tahap 2', isi: { vol: '3' } },
    { nama: 'Studi' },
  ];
  for (const b of contohBaris) deepStrictEqual(bacaBaris(konfig, teksBaris(konfig, b)), b);
  deepStrictEqual(bacaBaris(konfig, 'DED (2020), vol output 2, anggaran 1.500.000'), {
    nama: 'DED',
    isi: { vol: '2', anggaran: 1500000, tahun: 2020 },
  });
  deepStrictEqual(bacaBaris(konfig, 'DED, anggaran belum ada'), { nama: 'DED, anggaran belum ada' });

  const master: Pilihan[] = [
    { value: 'a', label: 'Usulan Pemerintah Daerah / DPRD' },
    { value: 'b', label: 'Jumlah dukungan teknis bidang irigasi' },
    { value: 'c', label: 'Alas - Singkil', kode: '01.09.A2' },
    { value: 'd', label: 'MPA' },
    { value: 'e', label: 'FKB' },
  ];
  const cari = (isi: string) => cariSemua(master, isi).map((x) => x.value).join();
  strictEqual(cari('Pemerintah Daerah'), 'a');
  strictEqual(cari('ISK 04 Jumlah dukungan teknis bidang irigasi'), 'b');
  strictEqual(cari('01.09.a2') + cari('Alas-Singkil'), 'cc');
  strictEqual(cari('FKB dan MPA'), 'e,d');
  strictEqual(cari('FKB dan XYZ') + cari('ng'), '');

  const wb = XLSX.utils.book_new();
  const isi = (sheet: string, tabel: unknown[][]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tabel), sheet);
  isi('Data', [
    ['Isian proyek'],
    ['Nama Proyek', 'Balai', 'KdKegiatan', 'NamaPaket', 'Tahun', 'KdKRO', 'kdRO', 'PKPN', 'SumberDana_RM', 'SumberDana_PLN', 'SumberDanaAll'],
    ['Irigasi A', 'BBWS X', 7691, 'Paket 1', 2026, 'rbs', '`001', 'Swasembada', '1.000.000', 500, 9],
    [null, null, null, null, 2027, null, '7691.rbs.001 Jaringan', null, null, null, 700], // paket yang sama, tahun berikutnya
    [null, null, null, 'Paket 2', 2027, 'CBR', 1, 'Tol', 'seribu'],
    [null, null, null, 'Paket 3', 2027, 'CBR', 1],
    [null, null, null, null, null, null, null, 'catatan di pinggir'],
  ]);
  isi('7692', [
    ['TA', 'BALAI', 'kdgiat', 'kdKRO', 'kdRO', 'Nama Proyek', 'V RO', ' IRO ', '  Jumlah  '],
    [2025, 'BALAI Y', 7692, 'CBS', 2, 'Tanggul', 3, 4.5, 900],
  ]);
  isi('Petunjuk', [['Nama Proyek', 'kdRO']]);
  isi('Rekap', [['Total', 1]]);
  const { baris: semua, renstra, dilewati, beda, judul } = bacaFile(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  const baris = semua.filter((b) => !b.salah);
  deepStrictEqual(
    baris.map((b) => [b.baris, b.namaProyek, b.namaPaket, b.kegiatan, b.tahun, `${b.kro}.${b.ro}`, b.rm, b.pln, b.volRo, b.volIro]),
    [
      [3, 'Irigasi A', 'Paket 1', '7691', 2026, 'RBS.001', 1000000, 500, null, null],
      [4, 'Irigasi A', 'Paket 1', '7691', 2027, 'RBS.001', 700, 0, null, null],
      [6, 'Irigasi A', 'Paket 3', '7691', 2027, 'CBR.001', 0, 0, null, null],
      [2, 'Tanggul', 'Tanggul', '7692', 2025, 'CBS.002', 900, 0, 3, 4.5],
    ],
  );
  deepStrictEqual(
    semua.filter((b) => b.salah).map((b) => [b.baris, b.namaProyek, b.isian, b.salah]),
    [[5, 'Irigasi A', { pkpn: 'Tol' }, 'SumberDana_RM "seribu" bukan angka']],
  );
  deepStrictEqual([renstra, dilewati, beda, [...judul]], [['7692'], ['Rekap'], ['Data baris 3'], [['pkpn', 'PKPN']]]);
  deepStrictEqual(baris[0].isian, { pkpn: 'Swasembada' });
  console.log('baca Excel OK');
}

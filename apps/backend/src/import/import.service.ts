import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import * as XLSX from 'xlsx';
import { Prisma } from '@prisma/client';
import { BarisDana, SUMBER, Sumber, jumlahPerTahun, pemakaianKegiatan } from '../saldo-kegiatan/saldo';
import { LABEL_STATUS, STATUS_TERKUNCI } from '../proyek/alur-status';
import { PrismaService } from '../prisma/prisma.service';
import { CommitImportDto } from './dto/import.dto';
import { lintasUnit } from '../paket/paket-data';
import {
  generateKodePaket,
  generateKodeProyek,
} from '../common/kode-generator';

/**
 * Parser Excel untuk format `DB.xlsx` (bukan lagi RKA-K/L per-RO/tahun yang
 * lama — lihat docs-planning/audit-restrukturisasi-db-xlsx.md). Satu sheet,
 * dua level: baris pertama tiap grup proyek mengisi kolom 1-12 (blok Proyek),
 * setiap baris (termasuk lanjutannya) mengisi kolom 13-59 (blok Paket, 1
 * baris = 1 Paket).
 */

// Posisi kolom (1-based) sesuai header asli DB.xlsx — lihat
// docs-planning/audit-restrukturisasi-db-xlsx.md §1 untuk daftar lengkapnya.
export const COL = {
  kodeProyek: 1,
  namaProyek: 2,
  kdBalai: 3,
  balai: 4,
  kewenangan: 5,
  studiLayak: 7,
  ded: 8,
  larap: 9,
  butuhTanah: 10,
  sumberUsulanProyek: 11,
  keterangan: 12,
  kodePaket: 13,
  kdKegiatan: 14,
  kdKRO: 15,
  // 16 = "namaRO. Nomenklatur" — duplikat namaRO (kolom 18), diabaikan
  kdRO: 17,
  namaRO: 18,
  kdKomponen: 19,
  nmKomponen: 20,
  namaPaket: 21,
  jenisPaket: 22,
  masaLaksana: 23,
  volOutput: 24,
  outputSatuan: 25,
  volOutcome: 26,
  outcomeSatuan: 27,
  kotaKabupaten: 28,
  dokLing: 29,
  catatanPembina: 30,
  catatanSspsda: 31,
  pn: 32,
  pp: 33,
  kp: 34,
  pkpn: 35,
  sp: 36,
  isp: 37,
  satuanIsp: 38,
  sk: 39,
  isk: 40,
  satuanIsk: 41,
  iro: 42,
  satuanIro: 43,
  tematikRenja: 44,
  fkb: 45,
  fkw: 46,
  mpa: 47,
  kodeWS: 48,
  namaWilayahSungai: 49,
  kabKota: 50,
  kecamatan: 51,
  long: 52,
  lat: 53,
  rm: 54,
  rmp: 55,
  pln: 56,
  sbsn: 57,
  kpbu: 58,
  total: 59,
} as const;
interface ParsedPaketRow {
  excelRowNumber: number;
  sheet: string;
  /** Dari kolom header "Tahun" (dicari lewat nama, posisi bebas). */
  tahun: number;
  /** Dari kolom opsional "KategoriPaket" (kode/nama, posisi bebas). */
  kategoriPaket?: string;
  // --- Proyek (carry-forward) ---
  kodeProyek: string;
  namaProyek: string;
  kdBalai: number | null;
  balaiName: string;
  kewenangan: string;
  tahunStudiLayak?: number;
  tahunDed?: number;
  tahunLarap?: number;
  kebutuhanTanah: boolean;
  sumberUsulanProyekRaw: string;
  keterangan: string;
  // --- Paket ---
  kodePaket: string;
  kdKegiatan: string;
  kdKRO: string;
  kdRO: string;
  namaRO: string;
  kdKomponen: string;
  nmKomponen: string;
  namaPaket: string;
  // Kosong untuk format Renstra (kolomnya tidak ada).
  jenisPaket: 'FISIK' | 'NON_FISIK' | null;
  masaLaksana: 'SINGLE_YEAR' | 'MULTI_YEAR' | null;
  /** Format Renstra: nama provinsi (kolom Provinsi/LOKUS) -> lokasi RO paket. */
  provinsi?: string;
  volOutput?: number;
  outputSatuan?: string;
  volOutcome?: number;
  outcomeSatuan?: string;
  kotaKabupaten?: string;
  dokLing?: string;
  catatanPembina?: string;
  catatanSspsda?: string;
  pn?: string;
  pp?: string;
  kp?: string;
  pkpn?: string;
  sp?: string;
  isp?: string;
  satuanIsp?: string;
  sk?: string;
  isk?: string;
  satuanIsk?: string;
  iro?: string;
  satuanIro?: string;
  tematikRenja?: string;
  fkb: boolean;
  fkw: boolean;
  mpa: boolean;
  kodeWS?: string;
  namaWilayahSungai?: string;
  kabKota?: string;
  kecamatan?: string;
  long?: number;
  lat?: number;
  rm: number;
  rmp: number;
  pln: number;
  sbsn: number;
  kpbu: number;
  total: number;
}

export interface ImportError {
  excelRowNumber: number;
  sheet?: string;
  namaProyek: string;
  balaiName: string;
  reason: string;
}

/** Nilai satu alokasi (rincian tahun) untuk disandingkan di warning duplikat. */
export interface NilaiAlokasi {
  tahun: number;
  komponen: string;
  volRo: number | null;
  volIro: number | null;
  rm: number;
  rmp: number;
  pln: number;
  sbsn: number;
  kpbu: number;
  total: number;
}

export interface DuplikatAlokasi {
  excelRowNumber: number;
  sheet: string;
  balaiName: string;
  namaProyek: string;
  namaPaket: string;
  tahun: number;
  alasan: string;
  /** Asal data pembanding: "Data di sistem" atau "Excel baris #n". */
  sumberLama: string;
  lama: NilaiAlokasi;
  excel: NilaiAlokasi;
}

// Proyek yang sudah ada + paket & alokasi RENCANA-nya, untuk cek duplikat.
const INCLUDE_PROYEK = {
  paket: {
    where: { deletedAt: null },
    include: {
      ro: { select: { kro: { select: { kegiatanId: true } } } },
      alokasi: {
        where: { status: 'RENCANA' as const },
        include: { komponen: { select: { code: true, name: true } } },
      },
    },
  },
} satisfies Prisma.ProyekInclude;
type ProyekLama = Prisma.ProyekGetPayload<{ include: typeof INCLUDE_PROYEK }>;
type PaketLama = ProyekLama['paket'][number];

const rendah = (v: string) => v.trim().toLowerCase();
const labelBaris = (r: ParsedPaketRow) => `${r.sheet} baris #${r.excelRowNumber}`;
/** "ISK 04 Jumlah ..." -> "Jumlah ..." (kode di depan tidak ada di master). */
const tanpaKode = (v: string) => v.replace(/^I?S[KP]\s*\d+\s*/i, '').trim();
const namaProvinsi = (v: string) => rendah(v.replace(/\(.*?\)/g, ''));
/** Paket dikenali di bawah kegiatan-nya: KodePaket, atau nama kalau kode kosong. */
const kunciPaket = (r: ParsedPaketRow) =>
  `${r.kdKegiatan}|${r.kodePaket || rendah(r.namaPaket)}`;
const cariPaket = (proyek: ProyekLama, r: ParsedPaketRow) =>
  proyek.paket.find(
    (p) =>
      p.ro.kro.kegiatanId === r.kdKegiatan &&
      (r.kodePaket
        ? p.kodePaket === r.kodePaket
        : rendah(p.name) === rendah(r.namaPaket)),
  );
const nilaiExcel = (r: ParsedPaketRow): NilaiAlokasi => ({
  tahun: r.tahun,
  komponen: [r.kdKomponen, r.nmKomponen].filter(Boolean).join(' '),
  volRo: r.volOutput ?? null,
  volIro: r.volOutcome ?? null,
  rm: r.rm,
  rmp: r.rmp,
  pln: r.pln,
  sbsn: r.sbsn,
  kpbu: r.kpbu,
  total: r.total || r.rm + r.rmp + r.pln + r.sbsn + r.kpbu,
});
const nilaiLama = (a: PaketLama['alokasi'][number]): NilaiAlokasi => ({
  tahun: a.tahun,
  komponen: a.komponen ? `${a.komponen.code} ${a.komponen.name}` : '',
  volRo: a.outputTarget == null ? null : Number(a.outputTarget),
  volIro: a.outcomeTarget == null ? null : Number(a.outcomeTarget),
  rm: Number(a.rm),
  rmp: Number(a.rmp),
  pln: Number(a.pln),
  sbsn: Number(a.sbsn),
  kpbu: Number(a.kpbu),
  total: Number(a.total),
});

const importSessions = new Map<
  string,
  { rows: ParsedPaketRow[]; balaiCocok: Map<string, number>; createdAt: number }
>();

setInterval(
  () => {
    const now = Date.now();
    for (const [key, val] of importSessions.entries()) {
      if (now - val.createdAt > 30 * 60 * 1000) importSessions.delete(key);
    }
  },
  5 * 60 * 1000,
);

function normalizeBalaiName(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/BALAI BESAR WILAYAH SUNGAI/g, 'BWS')
    .replace(/BALAI WILAYAH SUNGAI/g, 'WS')
    .replace(/[^A-Z0-9 ]/g, '');
}

function similarity(a: string, b: string): number {
  const s1 = normalizeBalaiName(a);
  const s2 = normalizeBalaiName(b);
  if (s1 === s2) return 1;
  const longer = s1.length > s2.length ? s1 : s2;
  const shorter = s1.length > s2.length ? s2 : s1;
  if (longer.length === 0) return 1;
  const editDistance = levenshtein(longer, shorter);
  return (longer.length - editDistance) / longer.length;
}

function levenshtein(a: string, b: string): number {
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1,
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

// Excel sering nyimpen kode ("`001") dengan backtick di depan supaya angka
// nol di depan tidak hilang — bukan bagian dari kodenya.
function cleanCode(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v).trim().replace(/^`/, '');
}
function str(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}
function num(v: any): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
function bool(v: any): boolean {
  // FKB/FKW/MPA di source cuma diisi kalau "aktif" (kadang malah isinya
  // catatan bebas alih-alih TRUE/FALSE) — jadi cukup dianggap true kalau
  // selnya terisi apa pun, false kalau kosong.
  return v !== null && v !== undefined && String(v).trim() !== '';
}

function parseJenisPaket(raw: string): 'FISIK' | 'NON_FISIK' | null {
  const v = raw.trim().toUpperCase();
  if (v === 'F' || v === 'FISIK') return 'FISIK';
  if (v === 'NF' || v === 'NON_FISIK' || v === 'NON-FISIK' || v === 'NON FISIK')
    return 'NON_FISIK';
  return null;
}

function parseMasaLaksana(raw: string): 'SINGLE_YEAR' | 'MULTI_YEAR' | null {
  const v = raw.trim().toLowerCase();
  if (v.includes('single')) return 'SINGLE_YEAR';
  if (v.includes('multi')) return 'MULTI_YEAR';
  return null;
}

function parseButuhTanah(raw: string): boolean {
  // Sample data: "Tidak memerlukan lahan" -> false. Default true kalau
  // ada isinya tapi tidak jelas-jelas bilang "tidak".
  const v = raw.trim().toLowerCase();
  if (!v) return false;
  return !v.includes('tidak');
}

const SUMBER_USULAN_KEYWORDS: [string, string][] = [
  ['pemerintah daerah', 'PEMERINTAH_DAERAH'],
  ['kementrian', 'KEMENTERIAN_LEMBAGA'],
  ['kementerian', 'KEMENTERIAN_LEMBAGA'],
  ['lembaga', 'KEMENTERIAN_LEMBAGA'],
  ['masyarakat', 'MASYARAKAT'],
  ['tindak lanjut', 'TINDAK_LANJUT_RENAKSI'],
  ['renaksi', 'TINDAK_LANJUT_RENAKSI'],
  ['renduk', 'TINDAK_LANJUT_RENAKSI'],
  ['masterplan', 'TINDAK_LANJUT_RENAKSI'],
];

/**
 * Kolom "Sumber Usulan Proyek" di source kadang diisi dengan menyalin utuh
 * seluruh daftar pilihan (bukan memilih satu) — data kotor, bukan bug parser
 * (lihat docs-planning/audit-restrukturisasi-db-xlsx.md §0). Dicocokkan best
 * effort lewat keyword pertama yang ketemu; kalau tidak ada yang cocok sama
 * sekali, teksnya disimpan utuh sebagai "LAINNYA" supaya tidak hilang.
 */
function parseSumberUsulan(raw: string): {
  value: string;
  lainnya?: string;
} {
  const v = raw.toLowerCase();
  for (const [kw, code] of SUMBER_USULAN_KEYWORDS) {
    if (v.includes(kw)) return { value: code };
  }
  return { value: 'LAINNYA', lainnya: raw || undefined };
}

@Injectable()
export class ImportService {
  constructor(private prisma: PrismaService) {}

  private cellsToPaketRow(
    cells: any[],
    excelRowNumber: number,
    kolomTahun: number,
    kolomKategori: number,
    sheet: string,
  ): ParsedPaketRow | null {
    const get = (col: number) => cells[col - 1];

    const jenisPaketRaw = str(get(COL.jenisPaket));
    const jenisPaket = parseJenisPaket(jenisPaketRaw);
    const masaLaksanaRaw = str(get(COL.masaLaksana));
    const masaLaksana = parseMasaLaksana(masaLaksanaRaw);
    if (!jenisPaket || !masaLaksana) return null;

    // Sample data yang jadi acuan (DB.xlsx) kadang salah isi kolom WilayahSungai
    // secara tertukar per baris (namanya nyasar ke kolom KodeWS, kolom
    // NamaWilayahSungai kosong) — bukan pergeseran kolom yang konsisten (sudah
    // dicek langsung tiap kolom, cuma WilayahSungai ini yang polanya berulang
    // & bisa dikenali dengan aman: KodeWS beneran selalu berpola "01.09.A2",
    // kalau isinya bukan pola itu berarti itu sebenarnya nama). Lihat
    // docs-planning/audit-restrukturisasi-db-xlsx.md §0.
    const kodeWSRaw = cleanCode(get(COL.kodeWS));
    const namaWSRaw = str(get(COL.namaWilayahSungai));
    const kodeWSLooksLikeCode = /^\d{2}\.\d{2}\.[A-Z0-9]+$/i.test(kodeWSRaw);
    const namaWilayahSungai =
      namaWSRaw || (kodeWSRaw && !kodeWSLooksLikeCode ? kodeWSRaw : undefined);
    const kodeWS = kodeWSLooksLikeCode ? kodeWSRaw : undefined;

    return {
      excelRowNumber,
      sheet,
      tahun: num(cells[kolomTahun]) ?? 0,
      kategoriPaket: str(cells[kolomKategori]) || undefined,
      kodeProyek: cleanCode(get(COL.kodeProyek)),
      namaProyek: str(get(COL.namaProyek)),
      kdBalai: num(get(COL.kdBalai)) ?? null,
      balaiName: str(get(COL.balai)),
      kewenangan: str(get(COL.kewenangan)),
      tahunStudiLayak: num(get(COL.studiLayak)),
      tahunDed: num(get(COL.ded)),
      tahunLarap: num(get(COL.larap)),
      kebutuhanTanah: parseButuhTanah(str(get(COL.butuhTanah))),
      sumberUsulanProyekRaw: str(get(COL.sumberUsulanProyek)),
      keterangan: str(get(COL.keterangan)),

      kodePaket: cleanCode(get(COL.kodePaket)),
      kdKegiatan: cleanCode(get(COL.kdKegiatan)),
      kdKRO: cleanCode(get(COL.kdKRO)),
      kdRO: cleanCode(get(COL.kdRO)),
      namaRO: str(get(COL.namaRO)),
      kdKomponen: cleanCode(get(COL.kdKomponen)),
      nmKomponen: str(get(COL.nmKomponen)),
      namaPaket: str(get(COL.namaPaket)),
      jenisPaket,
      masaLaksana,
      volOutput: num(get(COL.volOutput)),
      outputSatuan: str(get(COL.outputSatuan)) || undefined,
      volOutcome: num(get(COL.volOutcome)),
      outcomeSatuan: str(get(COL.outcomeSatuan)) || undefined,
      kotaKabupaten: str(get(COL.kotaKabupaten)) || undefined,
      dokLing: str(get(COL.dokLing)) || undefined,
      catatanPembina: str(get(COL.catatanPembina)) || undefined,
      catatanSspsda: str(get(COL.catatanSspsda)) || undefined,
      pn: str(get(COL.pn)) || undefined,
      pp: str(get(COL.pp)) || undefined,
      kp: str(get(COL.kp)) || undefined,
      pkpn: str(get(COL.pkpn)) || undefined,
      sp: str(get(COL.sp)) || undefined,
      isp: str(get(COL.isp)) || undefined,
      satuanIsp: str(get(COL.satuanIsp)) || undefined,
      sk: str(get(COL.sk)) || undefined,
      isk: str(get(COL.isk)) || undefined,
      satuanIsk: str(get(COL.satuanIsk)) || undefined,
      iro: str(get(COL.iro)) || undefined,
      satuanIro: str(get(COL.satuanIro)) || undefined,
      tematikRenja: str(get(COL.tematikRenja)) || undefined,
      fkb: bool(get(COL.fkb)),
      fkw: bool(get(COL.fkw)),
      mpa: bool(get(COL.mpa)),
      kodeWS,
      namaWilayahSungai,
      kabKota: str(get(COL.kabKota)) || undefined,
      kecamatan: str(get(COL.kecamatan)) || undefined,
      long: num(get(COL.long)),
      lat: num(get(COL.lat)),
      rm: num(get(COL.rm)) ?? 0,
      rmp: num(get(COL.rmp)) ?? 0,
      pln: num(get(COL.pln)) ?? 0,
      sbsn: num(get(COL.sbsn)) ?? 0,
      kpbu: num(get(COL.kpbu)) ?? 0,
      total: num(get(COL.total)) ?? 0,
    };
  }

  /** Cari Kategori Paket kegiatan lewat kode ("7691.K.1" / "K.1") atau nama. */
  private async pencariKategori() {
    const semua = await this.prisma.kategoriProyek.findMany();
    const rapi = (s: string) => s.trim().toLowerCase();
    return (kegiatanId: string, teks: string) =>
      semua.find(
        (k) =>
          k.kegiatanId === kegiatanId &&
          [k.kode, k.kode.replace(`${kegiatanId}.`, ''), k.name].some((x) => rapi(x) === rapi(teks)),
      )?.id;
  }

  /** Baris valid untuk diimport? Kalau tidak, catat alasannya. */
  private cekBaris(r: ParsedPaketRow, errors: ImportError[]): boolean {
    const gagal = (reason: string) => {
      errors.push({
        excelRowNumber: r.excelRowNumber,
        sheet: r.sheet,
        namaProyek: r.namaProyek || '(kosong)',
        balaiName: r.balaiName || '(kosong)',
        reason,
      });
      return false;
    };
    if (!Number.isInteger(r.tahun) || r.tahun < 1900 || r.tahun > 2200)
      return gagal('Tahun kosong/tidak valid');
    if (!r.balaiName) return gagal('Balai kosong');
    if (!r.namaPaket || !r.kdKegiatan || !r.kdRO)
      return gagal('Nama proyek/paket, kegiatan, atau RO kosong');
    return true;
  }

  /** Format DB.xlsx: blok Proyek (carry-forward) + blok Paket, kolom Tahun dicari by nama. */
  private bacaSheetDb(
    rawRows: any[][],
    headerIdx: number,
    sheet: string,
    parseErrors: ImportError[],
  ): ParsedPaketRow[] {
    const kolomTahun = rawRows[headerIdx].findIndex(
      (c) => str(c).toLowerCase() === 'tahun',
    );
    if (kolomTahun < 0)
      throw new BadRequestException(
        `Sheet "${sheet}": kolom "Tahun" tidak ditemukan. Tambahkan kolom Tahun (mis. di paling kanan).`,
      );
    const kolomKategori = rawRows[headerIdx].findIndex(
      (c) => str(c).toLowerCase().replace(/\s+/g, '') === 'kategoripaket',
    );
    const hasil: ParsedPaketRow[] = [];
    // State carry-forward blok Proyek (cuma terisi di baris pertama grup)
    let current: Pick<
      ParsedPaketRow,
      | 'kodeProyek'
      | 'namaProyek'
      | 'kdBalai'
      | 'balaiName'
      | 'kewenangan'
      | 'tahunStudiLayak'
      | 'tahunDed'
      | 'tahunLarap'
      | 'kebutuhanTanah'
      | 'sumberUsulanProyekRaw'
      | 'keterangan'
    > | null = null;

    rawRows.slice(headerIdx + 1).forEach((row, i) => {
      const excelRowNumber = headerIdx + 2 + i;
      if (!row || row.every((c) => c === null || c === '')) return; // baris kosong total

      const parsed = this.cellsToPaketRow(row, excelRowNumber, kolomTahun, kolomKategori, sheet);
      if (!parsed) {
        parseErrors.push({
          excelRowNumber,
          sheet,
          namaProyek: current?.namaProyek || '(kosong)',
          balaiName: current?.balaiName || '(kosong)',
          reason:
            'Kolom "Jenis Paket (F/NF)" atau "MasaLaksana" tidak valid/kosong',
        });
        return;
      }

      // Baris pertama grup: kolom Proyek terisi -> update carry-forward state
      if (parsed.kodeProyek || parsed.namaProyek) {
        current = {
          kodeProyek: parsed.kodeProyek,
          namaProyek: parsed.namaProyek,
          kdBalai: parsed.kdBalai,
          balaiName: parsed.balaiName,
          kewenangan: parsed.kewenangan,
          tahunStudiLayak: parsed.tahunStudiLayak,
          tahunDed: parsed.tahunDed,
          tahunLarap: parsed.tahunLarap,
          kebutuhanTanah: parsed.kebutuhanTanah,
          sumberUsulanProyekRaw: parsed.sumberUsulanProyekRaw,
          keterangan: parsed.keterangan,
        };
      } else if (current) {
        Object.assign(parsed, current);
      } else {
        parseErrors.push({
          excelRowNumber,
          sheet,
          namaProyek: '(kosong)',
          balaiName: '(kosong)',
          reason:
            'Baris Paket tanpa proyek induk (KodeProyek/Nama Proyek belum pernah terisi sebelumnya)',
        });
        return;
      }
      if (this.cekBaris(parsed, parseErrors)) hasil.push(parsed);
    });
    return hasil;
  }

  /**
   * Format Kertas Kerja Renstra: 1 baris = 1 proyek di 1 tahun (TA), tanpa
   * kolom paket/komponen/sumber dana. Paket dibuat 1 per proyek dengan nama
   * sama; Jumlah dicatat sebagai RM. Kolom dicari lewat nama header.
   */
  private bacaSheetRenstra(
    rawRows: any[][],
    headerIdx: number,
    sheet: string,
    parseErrors: ImportError[],
  ): ParsedPaketRow[] {
    const h = rawRows[headerIdx].map((c) => str(c).toLowerCase());
    const kol = (...nama: string[]) => h.findIndex((x) => nama.includes(x));
    const k = {
      ta: kol('ta'),
      balai: kol('balai'),
      giat: kol('kdgiat'),
      kro: kol('kdkro'),
      ro: kol('kdro'),
      nama: kol('nama proyek'),
      prov: kol('provinsi', 'lokus'),
      vro: kol('v output', 'v ro', 'vol ro'),
      sro: kol('sat ro'),
      iro: kol('iro'),
      siro: kol('sat iro'),
      jumlah: kol('jumlah'),
      sk: kol('sk'),
      isk: kol('isk'),
      sp: kol('sp'),
      isp: kol('isp'),
    };
    const wajib = { TA: k.ta, BALAI: k.balai, kdgiat: k.giat, kdKRO: k.kro, kdRO: k.ro, 'Nama Proyek': k.nama, Jumlah: k.jumlah };
    const kurang = Object.entries(wajib).filter(([, i]) => i < 0).map(([n]) => n);
    if (kurang.length)
      throw new BadRequestException(`Sheet "${sheet}": kolom ${kurang.join(', ')} tidak ditemukan`);

    const hasil: ParsedPaketRow[] = [];
    rawRows.slice(headerIdx + 1).forEach((row, i) => {
      if (!row || row.every((c) => c === null || c === '')) return;
      const sel = (idx: number) => (idx < 0 ? null : row[idx]);
      const teks = (idx: number) => str(sel(idx)) || undefined;
      const namaProyek = str(sel(k.nama));
      const kdRO = cleanCode(sel(k.ro));
      const jumlah = num(sel(k.jumlah)) ?? 0;
      const parsed: ParsedPaketRow = {
        excelRowNumber: headerIdx + 2 + i,
        sheet,
        tahun: num(sel(k.ta)) ?? 0,
        kodeProyek: '',
        namaProyek,
        kdBalai: null,
        balaiName: str(sel(k.balai)),
        kewenangan: '',
        kebutuhanTanah: false,
        sumberUsulanProyekRaw: '',
        keterangan: '',
        kodePaket: '',
        kdKegiatan: cleanCode(sel(k.giat)),
        kdKRO: cleanCode(sel(k.kro)).toUpperCase(),
        // kdRO di Renstra berupa angka (1) -> kode master 3 digit ("001")
        kdRO: /^\d+$/.test(kdRO) ? kdRO.padStart(3, '0') : kdRO,
        namaRO: '',
        kdKomponen: '',
        nmKomponen: '',
        namaPaket: namaProyek,
        jenisPaket: null,
        masaLaksana: null,
        volOutput: num(sel(k.vro)),
        outputSatuan: teks(k.sro),
        volOutcome: num(sel(k.iro)),
        outcomeSatuan: teks(k.siro),
        provinsi: teks(k.prov),
        sk: teks(k.sk),
        isk: teks(k.isk),
        sp: teks(k.sp),
        isp: teks(k.isp),
        fkb: false,
        fkw: false,
        mpa: false,
        rm: jumlah,
        rmp: 0,
        pln: 0,
        sbsn: 0,
        kpbu: 0,
        total: jumlah,
      };
      if (this.cekBaris(parsed, parseErrors)) hasil.push(parsed);
    });
    return hasil;
  }

  async preview(fileBuffer: Buffer, user: any) {
    const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
    const parsedRows: ParsedPaketRow[] = [];
    const parseErrors: ImportError[] = [];
    const sheetRenstra: string[] = [];
    const sheetDilewati: string[] = [];
    let sheetData = 0;

    // Semua sheet dibaca; yang header-nya tidak dikenali (ringkasan/referensi) dilewati.
    for (const nama of workbook.SheetNames) {
      // Sheet penjelasan bawaan template import — bukan data, lewati diam-diam.
      if (nama.trim().toLowerCase() === 'petunjuk') continue;
      const rawRows: any[][] = XLSX.utils.sheet_to_json(workbook.Sheets[nama], {
        header: 1,
        defval: null,
      });
      const headerIdx = rawRows
        .slice(0, 5)
        .findIndex((r) => ['kodeproyek', 'ta'].includes(str(r?.[0]).toLowerCase()));
      if (headerIdx < 0) {
        sheetDilewati.push(nama);
        continue;
      }
      sheetData++;
      if (str(rawRows[headerIdx][0]).toLowerCase() === 'kodeproyek') {
        parsedRows.push(...this.bacaSheetDb(rawRows, headerIdx, nama, parseErrors));
      } else {
        sheetRenstra.push(nama);
        parsedRows.push(...this.bacaSheetRenstra(rawRows, headerIdx, nama, parseErrors));
      }
    }

    if (sheetData === 0)
      throw new BadRequestException(
        'Tidak ada sheet data yang dikenali. Header harus diawali "KodeProyek" (format DB.xlsx) atau "TA" (format Renstra).',
      );
    // Kegiatan -> Proyek -> Paket satu jalur: KodeProyek yang barisnya
    // beda kegiatan ditolak seluruhnya (paket kegiatan lain = proyek lain).
    const kegiatanPerKode = new Map<string, Set<string>>();
    for (const r of parsedRows)
      if (r.kodeProyek)
        kegiatanPerKode.set(r.kodeProyek, (kegiatanPerKode.get(r.kodeProyek) ?? new Set()).add(r.kdKegiatan));
    for (let i = parsedRows.length - 1; i >= 0; i--) {
      const r = parsedRows[i];
      const keg = r.kodeProyek ? kegiatanPerKode.get(r.kodeProyek) : undefined;
      if (keg && keg.size > 1) {
        parseErrors.push({
          excelRowNumber: r.excelRowNumber,
          sheet: r.sheet,
          namaProyek: r.namaProyek,
          balaiName: r.balaiName,
          reason: `Proyek ${r.kodeProyek} berisi lebih dari satu kegiatan (${[...keg].join(', ')}); satu proyek hanya boleh satu kegiatan`,
        });
        parsedRows.splice(i, 1);
      }
    }
    if (parsedRows.length === 0) {
      throw new BadRequestException(
        'Tidak ada baris valid ditemukan di file Excel.',
      );
    }

    const info: string[] = [];
    if (sheetRenstra.length)
      info.push(
        `Sheet ${sheetRenstra.join(', ')}: format Renstra, tidak ada kolom paket, komponen & sumber dana. Dibuat 1 paket per proyek (nama sama) dan Jumlah dicatat sebagai RM; paket bisa diubah di tab Pemaketan.`,
      );
    if (sheetDilewati.length)
      info.push(`Sheet dilewati (bukan tabel data): ${sheetDilewati.join(', ')}.`);

    const cariKategori = await this.pencariKategori();
    const asing = [
      ...new Set(
        parsedRows
          .filter((r) => r.kategoriPaket && !cariKategori(r.kdKegiatan, r.kategoriPaket))
          .map((r) => `"${r.kategoriPaket}" (kegiatan ${r.kdKegiatan})`),
      ),
    ];
    if (asing.length)
      info.push(
        `Kategori paket tidak ditemukan di Master Data: ${asing.join(', ')}. Paketnya tetap masuk tanpa kategori; pilih kategorinya di tab Pemaketan.`,
      );

    // ===== Deteksi Balai — cocokkan dulu via KdBalai (id persis), baru fallback fuzzy nama =====
    const groups = this.groupRows(parsedRows);
    const balaiCandidates = new Map<
      string,
      { kdBalai: number | null; name: string }
    >();
    for (const g of groups.values()) {
      const first = g[0];
      balaiCandidates.set(first.balaiName, {
        kdBalai: first.kdBalai,
        name: first.balaiName,
      });
    }
    const existingBalai = await this.prisma.balai.findMany();

    const matched: { excelName: string; balaiId: number; balaiName: string }[] =
      [];
    const unmatched: {
      excelName: string;
      suggestions: { id: number; name: string; score: number }[];
    }[] = [];

    for (const { kdBalai, name } of balaiCandidates.values()) {
      const byId =
        kdBalai != null
          ? existingBalai.find((b) => b.id === kdBalai)
          : undefined;
      if (byId) {
        matched.push({
          excelName: name,
          balaiId: byId.id,
          balaiName: byId.name,
        });
        continue;
      }
      const byName = existingBalai.find(
        (b) => normalizeBalaiName(b.name) === normalizeBalaiName(name),
      );
      if (byName) {
        matched.push({
          excelName: name,
          balaiId: byName.id,
          balaiName: byName.name,
        });
        continue;
      }
      const suggestions = existingBalai
        .map((b) => ({
          id: b.id,
          name: b.name,
          score: similarity(name, b.name),
        }))
        .filter((s) => s.score >= 0.5)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
      unmatched.push({ excelName: name, suggestions });
    }

    const matchedBalaiId = new Map(
      matched.map((m) => [m.excelName, m.balaiId]),
    );
    const { rencana, duplikat } = await this.rencanakan(parsedRows, (nama) =>
      matchedBalaiId.get(nama),
    );

    // Daftar rencana per proyek: user melihat apa yang akan dibuat/ditambah
    // sebelum menyetujui (belum ada data tersimpan di tahap ini).
    const daftarRencana = rencana
      .map(({ grup, existing, paket }) => ({
        namaProyek: grup[0].namaProyek,
        balaiName: grup[0].balaiName,
        kegiatan: grup[0].kdKegiatan,
        aksi: existing ? ('ditambah' as const) : ('baru' as const),
        proyekId: existing?.id ?? null,
        paket: paket
          .filter((p) => p.rows.length > 0)
          .map((p) => ({
            nama: p.rows[0].namaPaket,
            baru: !p.lama,
            tahun: p.rows.map((r) => r.tahun).sort((a, b) => a - b),
          })),
      }))
      .filter((d) => d.paket.length > 0);

    const peringatanSaldo = await this.peringatanSaldo(
      rencana.flatMap(({ grup, paket }) =>
        paket.flatMap((p) => p.rows.map((row) => ({ ...row, kdKegiatan: grup[0].kdKegiatan }))),
      ),
    );

    const sessionId = `import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    importSessions.set(sessionId, {
      rows: parsedRows,
      balaiCocok: matchedBalaiId,
      createdAt: Date.now(),
    });

    return {
      sessionId,
      summary: {
        totalRowsExcel: parsedRows.length + parseErrors.length,
        totalRowsValid: parsedRows.length,
        totalRowsError: parseErrors.length,
        totalProyek: groups.size,
        totalProyekBaru: rencana.filter((r) => !r.existing).length,
        totalAlokasiBaru: parsedRows.length - duplikat.length,
        totalDuplikat: duplikat.length,
        totalBalaiTerdeteksi: balaiCandidates.size,
        totalBalaiMatched: matched.length,
        totalBalaiUnmatched: unmatched.length,
      },
      matched,
      unmatched,
      duplikat,
      parseErrors,
      info,
      peringatanSaldo,
      rencana: daftarRencana,
      // Hanya admin yang boleh menambah balai ke master lewat import.
      bolehBuatBalai: lintasUnit(user),
    };
  }

  /**
   * Import tetap boleh masuk walau melebihi saldo kegiatan / jatuh di tahun
   * tanpa saldo (keputusan 20 Okt 2026) — preview cukup memperingatkan.
   */
  private async peringatanSaldo(baris: (BarisDana & { kdKegiatan: string })[]): Promise<string[]> {
    const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
    const hasil: string[] = [];
    for (const kegiatanId of [...new Set(baris.map((b) => b.kdKegiatan))].sort()) {
      const impor = jumlahPerTahun(baris.filter((b) => b.kdKegiatan === kegiatanId));
      const tahun = [...impor.keys()].sort();
      const [saldo, pakai] = await Promise.all([
        this.prisma.saldoKegiatan.findMany({ where: { kegiatanId, tahun: { in: tahun } } }),
        pemakaianKegiatan(this.prisma, kegiatanId, tahun),
      ]);
      for (const t of tahun) {
        const tambah = impor.get(t)!;
        if (tambah.total <= 0) continue;
        const s = saldo.find((x) => x.tahun === t);
        if (!s) {
          hasil.push(`Kegiatan ${kegiatanId} tahun ${t} belum punya saldo; alokasi impor ${rp(tambah.total)} tetap masuk.`);
          continue;
        }
        const sesudah = (k: Sumber | 'total') => (pakai.get(t)?.[k] ?? 0) + tambah[k];
        if (sesudah('total') > Number(s.total))
          hasil.push(`Kegiatan ${kegiatanId} tahun ${t}: setelah impor terpakai ${rp(sesudah('total'))}, melebihi saldo ${rp(Number(s.total))} (lebih ${rp(sesudah('total') - Number(s.total))}).`);
        for (const k of SUMBER)
          if (s[k] != null && tambah[k] > 0 && sesudah(k) > Number(s[k]))
            hasil.push(`Kegiatan ${kegiatanId} tahun ${t}: ${k.toUpperCase()} setelah impor ${rp(sesudah(k))}, melebihi saldo ${k.toUpperCase()} ${rp(Number(s[k]))}.`);
      }
    }
    return hasil;
  }

  /**
   * Petakan tiap baris ke cabang balai -> kegiatan -> proyek -> paket -> tahun.
   * Paket sama + tahun beda = alokasi baru; tahun sama (di sistem atau baris
   * lain di file yang sama) = duplikat, dilewati.
   */
  private async rencanakan(
    rows: ParsedPaketRow[],
    balaiIdOf: (balaiName: string) => number | undefined,
  ) {
    const rencana: {
      grup: ParsedPaketRow[];
      existing: ProyekLama | null;
      paket: { rows: ParsedPaketRow[]; lama?: PaketLama }[];
    }[] = [];
    const duplikat: DuplikatAlokasi[] = [];
    const grups = [...this.groupRows(rows).values()];
    const cariLama = await this.cariProyekLama(grups, balaiIdOf);
    for (const grup of grups) {
      const existing = cariLama(grup);
      const paket = new Map<string, { rows: ParsedPaketRow[]; lama?: PaketLama }>();
      for (const row of grup) {
        const k = kunciPaket(row);
        let p = paket.get(k);
        if (!p) {
          p = { rows: [], lama: existing ? cariPaket(existing, row) : undefined };
          paket.set(k, p);
        }
        const diSistem = p.lama?.alokasi.find((a) => a.tahun === row.tahun);
        const diFile = p.rows.find((r) => r.tahun === row.tahun);
        const dasar = {
          excelRowNumber: row.excelRowNumber,
          sheet: row.sheet,
          balaiName: row.balaiName,
          namaProyek: row.namaProyek,
          namaPaket: row.namaPaket,
          tahun: row.tahun,
          excel: nilaiExcel(row),
        };
        if (diSistem)
          duplikat.push({
            ...dasar,
            alasan: `Sudah ada: balai, kegiatan, proyek, paket, tahun ${row.tahun}`,
            sumberLama: 'Data di sistem',
            lama: nilaiLama(diSistem),
          });
        else if (diFile)
          duplikat.push({
            ...dasar,
            alasan: `Ganda di file: sama dengan ${labelBaris(diFile)}`,
            sumberLama: `Excel ${labelBaris(diFile)}`,
            lama: nilaiExcel(diFile),
          });
        else p.rows.push(row);
      }
      rencana.push({ grup, existing, paket: [...paket.values()] });
    }
    return { rencana, duplikat };
  }

  /** Group key: KodeProyek kalau ada, fallback balaiName|namaProyek. */
  private groupRows(rows: ParsedPaketRow[]): Map<string, ParsedPaketRow[]> {
    const groups = new Map<string, ParsedPaketRow[]>();
    for (const row of rows) {
      const key =
        row.kodeProyek ||
        `${row.balaiName}|${row.kdKegiatan}|${rendah(row.namaProyek)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }
    return groups;
  }

  /**
   * Proyek dianggap sudah ada kalau KodeProyek-nya sama, atau (tanpa kode)
   * nama + balai + kegiatan sama. Kegiatan cuma punya 1 program, jadi
   * kegiatan sama = program sama. Nama sama tapi kegiatan beda = proyek lain.
   * Satu query untuk semua grup (file Renstra bisa ribuan proyek).
   */
  private async cariProyekLama(
    grups: ParsedPaketRow[][],
    balaiIdOf: (balaiName: string) => number | undefined,
  ): Promise<(grup: ParsedPaketRow[]) => ProyekLama | null> {
    const kode = [...new Set(grups.map((g) => g[0].kodeProyek).filter(Boolean))];
    const nama = [...new Set(grups.map((g) => g[0].namaProyek.trim()))];
    const semua = await this.prisma.proyek.findMany({
      where: {
        deletedAt: null,
        OR: [
          { kodeProyek: { in: kode } },
          { projectName: { in: nama, mode: 'insensitive' } },
        ],
      },
      include: INCLUDE_PROYEK,
    });
    return (grup) => {
      const first = grup[0];
      if (first.kodeProyek) {
        const byKode = semua.find((p) => p.kodeProyek === first.kodeProyek);
        if (byKode) return byKode;
      }
      const balaiId = balaiIdOf(first.balaiName);
      if (balaiId == null) return null;
      const kegiatan = new Set(grup.map((r) => r.kdKegiatan));
      return (
        semua.find(
          (p) =>
            p.balaiId === balaiId &&
            rendah(p.projectName) === rendah(first.namaProyek) &&
            (p.kegiatanId
              ? kegiatan.has(p.kegiatanId)
              : p.paket.some((pk) => kegiatan.has(pk.ro.kro.kegiatanId))),
        ) ?? null
      );
    };
  }

  async commit(dto: CommitImportDto, user: any) {
    const { userId, username } = user;
    const session = importSessions.get(dto.sessionId);
    if (!session) {
      throw new NotFoundException(
        'Sesi import sudah tidak berlaku, silakan upload ulang file Excel',
      );
    }
    const { rows, balaiCocok } = session;
    const commitErrors: ImportError[] = [];

    // ===== Resolve balai =====
    // Balai yang sudah cocok otomatis saat preview + pilihan user untuk sisanya.
    // Balai baru hanya boleh dibuat admin; balai yang tidak diselesaikan ->
    // baris proyeknya dilewati (bukan menggagalkan seluruh import).
    const balaiMap = new Map(balaiCocok);
    const bolehBuatBalai = lintasUnit(user);
    for (const res of dto.balaiResolutions) {
      if (res.useExistingBalaiId) {
        const ada = await this.prisma.balai.findUnique({
          where: { id: res.useExistingBalaiId },
          select: { id: true },
        });
        if (ada) balaiMap.set(res.excelName, ada.id);
      } else if (res.createNew && bolehBuatBalai) {
        const row = rows.find((r) => r.balaiName === res.excelName);
        const newId =
          row?.kdBalai ??
          ((await this.prisma.balai.findFirst({ orderBy: { id: 'desc' } }))
            ?.id ?? 0) + 1;
        const newBalai = await this.prisma.balai.upsert({
          where: { id: newId },
          update: {},
          create: { id: newId, name: res.excelName },
        });
        balaiMap.set(res.excelName, newBalai.id);
      }
    }

    // ===== Master data cache (hindari query berulang per baris) =====
    const roCache = new Map<string, string | null>(); // qualifiedRoId -> RO.id atau null (tidak ketemu)
    const resolveRoId = async (row: ParsedPaketRow): Promise<string | null> => {
      const qualified = `${row.kdKegiatan}.${row.kdKRO}.${row.kdRO}`;
      if (!roCache.has(qualified)) {
        const ro = await this.prisma.rO.findUnique({
          where: { id: qualified },
        });
        roCache.set(qualified, ro?.id ?? null);
      }
      return roCache.get(qualified)!;
    };

    const komponenCache = new Map<string, string>(); // `${roId}|${code}` -> Komponen.id
    const resolveKomponenId = async (
      roId: string,
      code: string,
      name: string,
    ): Promise<string | undefined> => {
      if (!code) return undefined;
      const key = `${roId}|${code}`;
      if (komponenCache.has(key)) return komponenCache.get(key);
      let komponen = await this.prisma.komponen.findFirst({
        where: { roId, code },
      });
      if (!komponen) {
        // Komponen jauh lebih granular & spesifik per paket dibanding RO —
        // aman dibuat otomatis saat import (beda dgn RO yg wajib sudah ada
        // di master). Lihat docs-planning/fitur-paket/02-backend.md §6.
        komponen = await this.prisma.komponen.create({
          data: { roId, code, name: name || code },
        });
      }
      komponenCache.set(key, komponen.id);
      return komponen.id;
    };

    const wilayahSungaiCache = new Map<string, string>();
    const resolveWilayahSungaiId = async (
      name: string,
    ): Promise<string | undefined> => {
      if (!name) return undefined;
      const key = name.toLowerCase();
      if (wilayahSungaiCache.has(key)) return wilayahSungaiCache.get(key);
      let ws = await this.prisma.wilayahSungai.findFirst({
        where: { name: { equals: name, mode: 'insensitive' } },
      });
      if (!ws) ws = await this.prisma.wilayahSungai.create({ data: { name } });
      wilayahSungaiCache.set(key, ws.id);
      return ws.id;
    };

    const pkpnCache = new Map<string, string>();
    const resolvePkpnId = async (name: string): Promise<string | undefined> => {
      if (!name) return undefined;
      const key = name.toLowerCase();
      if (pkpnCache.has(key)) return pkpnCache.get(key);
      const p = await this.prisma.pkpn.upsert({
        where: { name },
        update: {},
        create: { name },
      });
      pkpnCache.set(key, p.id);
      return p.id;
    };

    const tematikCache = new Map<string, string>();
    const resolveTematikId = async (
      name: string,
    ): Promise<string | undefined> => {
      if (!name) return undefined;
      const key = name.toLowerCase();
      if (tematikCache.has(key)) return tematikCache.get(key);
      const t = await this.prisma.tematikRenja.upsert({
        where: { name },
        update: {},
        create: { name },
      });
      tematikCache.set(key, t.id);
      return t.id;
    };

    const indikatorRoCache = new Map<string, string>();
    const resolveIndikatorRoId = async (
      roId: string,
      nama: string,
      satuan: string,
    ): Promise<string | undefined> => {
      if (!nama) return undefined;
      const key = `${roId}|${nama.toLowerCase()}`;
      if (indikatorRoCache.has(key)) return indikatorRoCache.get(key);
      let ind = await this.prisma.indikatorRO.findFirst({
        where: { roId, nama: { equals: nama, mode: 'insensitive' } },
      });
      if (!ind) {
        ind = await this.prisma.indikatorRO.create({ data: { roId, nama } });
        const satuanName = (satuan || '-').trim();
        const s = await this.prisma.satuan.upsert({
          where: { name: satuanName },
          update: {},
          create: { name: satuanName },
        });
        await this.prisma.indikatorRoSatuan.create({
          data: { indikatorRoId: ind.id, satuanId: s.id },
        });
      }
      indikatorRoCache.set(key, ind.id);
      return ind.id;
    };

    // KegiatanPrioritas & Indikator Sasaran Program/Kegiatan sengaja TIDAK
    // auto-create — butuh hierarki (PN>PP>KP, SP>ISP, SK>ISK) yang tidak
    // bisa direkonstruksi aman cuma dari satu kolom teks. Kalau tidak
    // ketemu, dibiarkan null (bukan row error — field opsional).
    const resolveKegiatanPrioritasId = async (
      kp: string,
    ): Promise<string | undefined> => {
      if (!kp) return undefined;
      const found = await this.prisma.kegiatanPrioritas.findFirst({
        where: {
          OR: [{ code: kp }, { name: { contains: kp, mode: 'insensitive' } }],
        },
      });
      return found?.id;
    };
    const resolveIspId = async (
      roId: string,
      isp: string,
    ): Promise<string | undefined> => {
      if (!isp) return undefined;
      const ro = await this.prisma.rO.findUnique({
        where: { id: roId },
        include: { kro: { include: { kegiatan: true } } },
      });
      if (!ro) return undefined;
      const found = await this.prisma.indikatorSasaranProgram.findFirst({
        where: {
          name: { contains: tanpaKode(isp), mode: 'insensitive' },
          sasaranProgram: { programId: ro.kro.kegiatan.programId },
        },
      });
      return found?.id;
    };
    const resolveIskId = async (
      kegiatanId: string,
      isk: string,
    ): Promise<string | undefined> => {
      if (!isk) return undefined;
      const found = await this.prisma.indikatorSasaranKegiatan.findFirst({
        where: {
          name: { contains: tanpaKode(isk), mode: 'insensitive' },
          sasaranKegiatan: { kegiatanId },
        },
      });
      return found?.id;
    };

    const cariKategori = await this.pencariKategori();
    const provinsiId = new Map(
      (await this.prisma.wilayahProvince.findMany({ select: { id: true, name: true } })).map(
        (p) => [namaProvinsi(p.name), p.id],
      ),
    );

    // ===== Payload Paket (dari baris tahun pertama) =====
    const buildPaketData = async (row: ParsedPaketRow, rowsPaket: ParsedPaketRow[]) => {
      const roId = await resolveRoId(row);
      if (!roId) {
        commitErrors.push({
          excelRowNumber: row.excelRowNumber,
          sheet: row.sheet,
          namaProyek: row.namaProyek,
          balaiName: row.balaiName,
          reason: `RO "${row.kdKegiatan}.${row.kdKRO}.${row.kdRO}" tidak ditemukan di master nomenklatur`,
        });
        return null;
      }

      const [
        pkpnId,
        tematikRenjaId,
        indikatorRoId,
        indikatorSasaranProgramId,
        indikatorSasaranKegiatanId,
      ] = await Promise.all([
        resolvePkpnId(row.pkpn || ''),
        resolveTematikId(row.tematikRenja || ''),
        resolveIndikatorRoId(roId, row.iro || '', row.satuanIro || ''),
        resolveIspId(roId, row.isp || ''),
        resolveIskId(row.kdKegiatan, row.isk || ''),
      ]);

      // Tagging/catatan milik Proyek (1 proyek = 1 set) — diambil dari paket
      // pertama proyek baru. Volume & IRO sekali per paket.
      return {
        roId,
        paket: {
          kodePaket: row.kodePaket || undefined,
          name: row.namaPaket,
          roId,
          kategoriId: row.kategoriPaket
            ? cariKategori(row.kdKegiatan, row.kategoriPaket)
            : undefined,
          jenis: row.jenisPaket as any,
          masaPelaksanaan: row.masaLaksana as any,
          dokLingStatus: row.dokLing,
          lokasiRo: [
            ...new Set(
              rowsPaket
                .map((r) => r.provinsi && provinsiId.get(namaProvinsi(r.provinsi)))
                .filter((id): id is string => !!id),
            ),
          ],
          indikatorRo: indikatorRoId
            ? {
                create: [
                  {
                    indikatorRoId,
                    satuan: row.outcomeSatuan || undefined,
                  },
                ],
              }
            : undefined,
        },
        tagging: {
          catatanPembina: row.catatanPembina,
          catatanSspsda: row.catatanSspsda,
          pkpnId,
          indikatorSasaranProgramId,
          indikatorSasaranKegiatanId,
          tematikRenjaId,
        },
      };
    };

    // Rincian satu tahun (komponen + volume + sumber dana), selalu RENCANA.
    const barisAlokasi = async (row: ParsedPaketRow, roId: string) => ({
      tahun: row.tahun,
      status: 'RENCANA' as const,
      komponenId: await resolveKomponenId(roId, row.kdKomponen, row.nmKomponen),
      rm: row.rm,
      rmp: row.rmp,
      pln: row.pln,
      sbsn: row.sbsn,
      kpbu: row.kpbu,
      total: row.total || row.rm + row.rmp + row.pln + row.sbsn + row.kpbu,
      outputTarget: row.volOutput,
      outputUnit: row.outputSatuan,
      outcomeTarget: row.volOutcome,
      outcomeUnit: row.outcomeSatuan,
      catatan: 'Hasil import dari Excel',
      lokasi:
        row.kotaKabupaten || row.kabKota || row.kecamatan || row.lat
          ? {
              create: [
                {
                  tipeKoordinat: 'TITIK' as const,
                  cityName: row.kabKota || row.kotaKabupaten,
                  districtName: row.kecamatan,
                  latitude: row.lat,
                  longitude: row.long,
                },
              ],
            }
          : undefined,
    });

    // Paket baru lengkap: rentang tahun = tahun terkecil s.d. terbesar barisnya.
    const bangunPaket = async (pRows: ParsedPaketRow[]) => {
      const urut = [...pRows].sort((a, b) => a.tahun - b.tahun);
      const dasar = await buildPaketData(urut[0], urut);
      if (!dasar) return null;
      return {
        tagging: dasar.tagging,
        data: {
          ...dasar.paket,
          tahunMulai: urut[0].tahun,
          tahunSelesai: urut[urut.length - 1].tahun,
          alokasi: {
            create: await Promise.all(urut.map((r) => barisAlokasi(r, dasar.roId))),
          },
        },
      };
    };

    // ===== Commit per proyek =====
    const { rencana, duplikat } = await this.rencanakan(rows, (nama) =>
      balaiMap.get(nama),
    );

    let createdProyek = 0;
    let updatedProyek = 0;
    const daftarHasil: {
      proyekId: string;
      kodeProyek: string;
      namaProyek: string;
      aksi: 'baru' | 'ditambah';
      paketBaru: number;
      alokasiBaru: number;
    }[] = [];
    let createdPaket = 0;
    let createdAlokasi = 0;

    // Penanda per tahun: tahun baris Excel yang FKB/FKW/MPA-nya "Ya".
    const penanda = (grup: ParsedPaketRow[], k: 'fkb' | 'fkw' | 'mpa') =>
      [...new Set(grup.filter((r) => r[k]).map((r) => r.tahun))].sort();
    for (const { grup, existing, paket } of rencana) {
      const first = grup[0];
      const baru = paket.filter((p) => p.rows.length > 0);
      if (baru.length === 0) continue;
      const balaiId = balaiMap.get(first.balaiName);
      if (balaiId == null) {
        commitErrors.push({
          excelRowNumber: first.excelRowNumber,
          sheet: first.sheet,
          namaProyek: first.namaProyek,
          balaiName: first.balaiName,
          reason: 'Balai belum ada di master, minta admin menambahkan',
        });
        continue;
      }

      try {
        if (existing?.kegiatanId && existing.kegiatanId !== first.kdKegiatan) {
          commitErrors.push({
            excelRowNumber: first.excelRowNumber,
            sheet: first.sheet,
            namaProyek: first.namaProyek,
            balaiName: first.balaiName,
            reason: `Kegiatan ${first.kdKegiatan} berbeda dengan proyek ${existing.kodeProyek ?? ''} (kegiatan ${existing.kegiatanId}); buat sebagai proyek lain`,
          });
          continue;
        }
        if (existing && STATUS_TERKUNCI.includes(existing.status)) {
          commitErrors.push({
            excelRowNumber: first.excelRowNumber,
            sheet: first.sheet,
            namaProyek: first.namaProyek,
            balaiName: first.balaiName,
            reason: `Proyek ${existing.kodeProyek ?? ''} berstatus ${LABEL_STATUS[existing.status]} sehingga isinya dikunci; minta dikembalikan dulu untuk revisi`,
          });
          continue;
        }
        if (existing) {
          // Proyek sudah ada: data proyek tidak ditimpa, hanya ditambah paket
          // baru atau tahun baru di paket lama.
          let kodeProyek = existing.kodeProyek;
          if (!kodeProyek) {
            kodeProyek = await generateKodeProyek(this.prisma);
            await this.prisma.proyek.update({
              where: { id: existing.id },
              data: { kodeProyek },
            });
          }
          // Penanda tahun baru ikut ditambahkan (tahun lama tidak dihapus).
          const gabung = (lama: number[], k: 'fkb' | 'fkw' | 'mpa') =>
            [...new Set([...lama, ...penanda(grup, k)])].sort();
          await this.prisma.proyek.update({
            where: { id: existing.id },
            data: {
              fkb: gabung(existing.fkb, 'fkb'),
              fkw: gabung(existing.fkw, 'fkw'),
              mpa: gabung(existing.mpa, 'mpa'),
            },
          });
          let tambahPaket = 0;
          let tambahAlokasi = 0;
          for (const p of baru) {
            if (p.lama) {
              const lama = p.lama;
              for (const r of p.rows) {
                await this.prisma.alokasi.create({
                  data: { paketId: lama.id, ...(await barisAlokasi(r, lama.roId)) },
                });
              }
              const tahun = [
                ...p.rows.map((r) => r.tahun),
                ...lama.alokasi.map((a) => a.tahun),
                ...[lama.tahunMulai, lama.tahunSelesai].filter(
                  (t): t is number => t != null,
                ),
              ];
              await this.prisma.paket.update({
                where: { id: lama.id },
                data: {
                  tahunMulai: Math.min(...tahun),
                  tahunSelesai: Math.max(...tahun),
                },
              });
              tambahAlokasi += p.rows.length;
            } else {
              const hasil = await bangunPaket(p.rows);
              if (!hasil) continue;
              await this.prisma.paket.create({
                data: {
                  ...hasil.data,
                  proyekId: existing.id,
                  kodePaket:
                    hasil.data.kodePaket ??
                    (await generateKodePaket(this.prisma, kodeProyek)),
                } as any,
              });
              tambahPaket++;
              tambahAlokasi += p.rows.length;
            }
          }
          if (tambahAlokasi === 0) continue;
          updatedProyek++;
          createdPaket += tambahPaket;
          createdAlokasi += tambahAlokasi;
          daftarHasil.push({
            proyekId: existing.id,
            kodeProyek,
            namaProyek: existing.projectName,
            aksi: 'ditambah',
            paketBaru: tambahPaket,
            alokasiBaru: tambahAlokasi,
          });
          continue;
        }

        // Proyek baru
        const hasil = (await Promise.all(baru.map((p) => bangunPaket(p.rows)))).filter(
          (h): h is NonNullable<typeof h> => h !== null,
        );
        if (hasil.length === 0) continue;
        const kodeProyek =
          first.kodeProyek || (await generateKodeProyek(this.prisma));
        // KodePaket kosong di Excel -> pola sama dengan create manual.
        const paketData = hasil.map((h, idx) => ({
          ...h.data,
          kodePaket:
            h.data.kodePaket ??
            `PA${kodeProyek.slice(2)}${String(idx + 1).padStart(4, '0')}`,
        }));
        const sumberUsulan = parseSumberUsulan(first.sumberUsulanProyekRaw);
        const created = await this.prisma.proyek.create({
          data: {
            kodeProyek,
            projectName: first.namaProyek,
            balaiId,
            kegiatanId: first.kdKegiatan,
            periodeId: await this.resolvePeriodeId(
              Math.min(...grup.map((r) => r.tahun)),
            ),
            kewenangan: (first.kewenangan || 'PUSAT') as any,
            wilayahSungaiId: await resolveWilayahSungaiId(
              first.namaWilayahSungai || '',
            ),
            kegiatanPrioritasId: await resolveKegiatanPrioritasId(
              first.kp || '',
            ),
            tahunStudiLayak: first.tahunStudiLayak,
            tahunDed: first.tahunDed,
            tahunLarap: first.tahunLarap,
            kebutuhanTanah: first.kebutuhanTanah,
            catatan: first.keterangan || undefined,
            sumberUsulanProyek: sumberUsulan.value as any,
            sumberUsulanLainnya: sumberUsulan.lainnya,
            status: 'DRAFT',
            createdById: userId,
            ...hasil[0].tagging,
            fkb: penanda(grup, 'fkb'),
            fkw: penanda(grup, 'fkw'),
            mpa: penanda(grup, 'mpa'),
            paket: { create: paketData as any },
          },
        });
        createdProyek++;
        createdPaket += paketData.length;
        const alokasiBaru = paketData.reduce((s, p) => s + p.alokasi.create.length, 0);
        createdAlokasi += alokasiBaru;
        daftarHasil.push({
          proyekId: created.id,
          kodeProyek,
          namaProyek: created.projectName,
          aksi: 'baru',
          paketBaru: paketData.length,
          alokasiBaru,
        });
      } catch (err: any) {
        commitErrors.push({
          excelRowNumber: first.excelRowNumber,
          sheet: first.sheet,
          namaProyek: first.namaProyek,
          balaiName: first.balaiName,
          reason:
            err.code === 'P2002'
              ? 'Kode proyek/paket atau alokasi tahun ini sudah ada'
              : err.message?.substring(0, 150) || 'Error tidak diketahui',
        });
      }
    }

    importSessions.delete(dto.sessionId);

    // Riwayat proyek: 1 entri ringkas per proyek (keputusan 20 Okt).
    if (daftarHasil.length)
      await this.prisma.riwayatProyek
        .createMany({
          data: daftarHasil.map((h) => ({
            proyekId: h.proyekId,
            userId,
            aksi:
              h.aksi === 'baru'
                ? `Proyek dibuat lewat Import Excel (${h.paketBaru} paket, ${h.alokasiBaru} alokasi)`
                : `Import Excel: +${h.paketBaru} paket baru, +${h.alokasiBaru} alokasi`,
          })),
        })
        .catch((e) => console.error('Gagal mencatat riwayat import', e));

    return {
      message: 'Import berhasil diproses',
      createdProyek,
      updatedProyek,
      createdPaket,
      createdAlokasi,
      skippedDuplikat: duplikat.length,
      skipped: commitErrors.length,
      commitErrors,
      hasil: daftarHasil,
    };
  }

  /** Cari/ buat Periode yang mencakup tahun alokasi terkecil proyek. */
  private async resolvePeriodeId(tahun: number): Promise<number> {
    let periode = await this.prisma.periode.findFirst({
      where: { startYear: { lte: tahun }, endYear: { gte: tahun } },
    });
    if (!periode) {
      periode = await this.prisma.periode.create({
        data: { startYear: tahun, endYear: tahun, label: String(tahun) },
      });
    }
    return periode.id;
  }
}

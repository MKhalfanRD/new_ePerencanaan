import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FormFieldType, Periode, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { kolomDaftar, KOLOM_NAMA, namaBaris, teksBaris } from '../common/daftar-isian';
import { pilihanTambahan, Rincian, storedValue, toFormValueRows } from '../common/form-value-rows';
import { kodePaketBaru, kodeProyekBaru } from '../common/kode-generator';
import { namaMaster } from '../common/nama-master';
import { pastikanIsianBaku } from '../master/isian-baku';
import { isianBawaan } from '../master/master.service';
import type { PaketAlokasiDto, PaketInputDto } from '../paket/dto/create-paket.dto';
import { cekAksesPaket, kolomPaket, lintasUnit, tahunPaketBaru } from '../paket/paket-data';
import { JENIS_TAGGING, KEY_PAKET, KEY_TAGGING } from '../paket/tagging';
import { PrismaService } from '../prisma/prisma.service';
import { bolehLihat, bolehUbah, cakupanProyek } from '../proyek/akses';
import { LABEL_STATUS, STATUS_TERKUNCI } from '../proyek/alur-status';
import { KonfigIndikator, teksIndikator } from '../proyek/indikator';
import { pilihPeriode, selaraskanPeriode } from '../proyek/periode';
import { balaiAkun, kegiatanAkun } from '../proyek/proyek.service';
import { RedisService } from '../redis/redis.service';
import { BarisDana, SUMBER, Sumber, jumlahPerTahun, pemakaianKegiatan } from '../saldo-kegiatan/saldo';
import {
  angka,
  bacaBaris,
  bacaFile,
  BarisExcel,
  cariPilihan,
  cariSemua,
  galatBaris,
  kelompok,
  KOLOM,
  Kolom,
  namaKolomTetap,
  Pilihan,
  pisah,
  rapi,
  tanggal,
  teks,
  tidak,
} from './baca-excel';
import { CommitImportDto } from './dto/import.dto';
import { HANYA_EXPORT, INCLUDE_EXPORT, KolomExport, KOLOM_PAKET, KOLOM_PROYEK, KOLOM_TAHUN, ProyekExport, tulisSel } from './tulis-excel';

/**
 * Import Excel: file dibaca (baca-excel.ts), dicocokkan dengan Master Data dan
 * Form Proyek, lalu jadi rencana yang dilihat pengisi sebelum disimpan. Hasilnya
 * sama dengan proyek yang diisi lewat form: aturan akses, kunci status, dan
 * bentuk simpannya memakai fungsi yang sama.
 */

/** Isian yang bisa diisi dari satu sel. */
const JENIS_DIBACA: FormFieldType[] = ['TEXT', 'FIELDBOX', 'NUMBER', 'DATE', 'DROPDOWN', 'CHECKBOX', 'DAFTAR'];
const INCLUDE_ISIAN = {
  options: { orderBy: { order: 'asc' } },
  section: { select: { label: true, perPaket: true, tab: { select: { template: { select: { kegiatanId: true } } } } } },
} satisfies Prisma.FormItemInclude;
type Isian = Prisma.FormItemGetPayload<{ include: typeof INCLUDE_ISIAN }>;
/** Judul kolom isian. Nama kembar, atau sama dengan kolom tetap, tidak bisa
 * dibedakan saat dibaca, jadi ditambah nama bagiannya. */
const judulIsian = (semua: Isian[]) => (i: Isian) =>
  !namaKolomTetap(i.label) && semua.find((x) => rapi(x.label) === rapi(i.label)) === i
    ? i.label
    : `${i.label} (${i.section.label})`;

/** Nilai satu isian dari Excel, sebentuk dengan kiriman form. */
interface NilaiIsian {
  item: Isian;
  value: string | number | boolean | string[];
  rincian?: Rincian;
}
const barisIsian = (n: NilaiIsian) =>
  toFormValueRows([n.item], [{ key: n.item.key, value: n.value, rincian: n.rincian }]);

/** Tema di baris paket ikut dicentang di Tagging paket. */
const TEMA = 'paketTagTematik';
const bertema = (n: NilaiIsian) => n.item.tagging === TEMA && JENIS_TAGGING.includes(n.item.fieldType);
const kodeTema = (isi: Iterable<NilaiIsian>) =>
  [...isi].filter(bertema).flatMap((n) => [n.value === true ? '' : n.value].flat().map((v) => `${n.item.key}|${v}`));

/** Kolom DB.xlsx dan Kertas Kerja Renstra yang namanya beda dengan isian form.
 * `isi` = isi selnya bukan nama pilihannya langsung. */
interface KolomLama {
  key: string;
  isi?: (sel: string) => string;
}
const sipro = (nama: string): KolomLama => ({ key: 'temaSipro', isi: () => nama });
const dokumen = (nama: string): KolomLama => ({
  key: 'riwayatDokumen',
  isi: (sel) => {
    const tahun = /(19|20)\d\d/.exec(sel);
    return tahun ? `${nama} (${tahun[0]})` : nama;
  },
});
const KOLOM_LAMA: Record<string, KolomLama> = {
  pn: { key: 'temaPn' },
  pp: { key: 'temaPp' },
  kp: { key: 'temaKp' },
  sp: { key: 'temaSp' },
  isp: { key: 'temaIsp' },
  sk: { key: 'temaSk' },
  isk: { key: 'temaIsk' },
  tematikrenja: { key: 'temaRenja' },
  fkb: sipro('FKB'),
  fkw: sipro('FKW'),
  mpa: sipro('MPA'),
  studilayak: dokumen('Studi Kelayakan'),
  ded: dokumen('DED'),
  larap: dokumen('LARAP'),
};

const programKegiatan = (id: string) => ({ program: { kegiatan: { some: { id } } } });
/** Pilihan isian bersumber Master Data, sama dengan OPTION_SOURCES di frontend
 * lib/option-sources.tsx. Sumber lain (RO, komponen, ...) hanya untuk paket. */
const MASTER: Record<
  string,
  (p: PrismaService, kegiatanId: string) => Promise<{ id: string | number; name: string; code?: string | null }[]>
> = {
  balai: (p) => p.balai.findMany({ select: { id: true, name: true } }),
  periode: async (p) => (await p.periode.findMany()).map((x) => ({ id: x.id, name: x.label })),
  wilayahSungai: (p) => p.wilayahSungai.findMany(),
  sumberUsulan: (p) => p.sumberUsulanProyek.findMany(),
  pkpn: (p) => p.pkpn.findMany(),
  tematikRenja: (p) => p.tematikRenja.findMany(),
  taggingDinamis: (p) => p.taggingDinamis.findMany(),
  prioritasNasional: (p) => p.prioritasNasional.findMany(),
  programPrioritas: (p) => p.programPrioritas.findMany(),
  kegiatanPrioritas: (p) => p.kegiatanPrioritas.findMany(),
  sasaranProgram: (p, id) => p.sasaranProgram.findMany({ where: programKegiatan(id) }),
  isp: (p, id) => p.indikatorSasaranProgram.findMany({ where: { sasaranProgram: programKegiatan(id) } }),
  sasaranKegiatan: (p, kegiatanId) => p.sasaranKegiatan.findMany({ where: { kegiatanId } }),
  isk: (p, kegiatanId) => p.indikatorSasaranKegiatan.findMany({ where: { sasaranKegiatan: { kegiatanId } } }),
  satuan: (p) => p.satuan.findMany(),
  kategoriProyek: async (p, kegiatanId) =>
    (await p.kategoriProyek.findMany({ where: { kegiatanId } })).map((k) => ({ id: k.kode, name: k.name, code: k.kode })),
  provinsi: (p) => p.wilayahProvince.findMany(),
};

/** Nilai satu alokasi (rincian tahun) untuk disandingkan di daftar duplikat. */
export interface NilaiAlokasi {
  tahun: number;
  ro: string;
  komponen: string;
  iro: string;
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
  /** Ada isi di Excel yang berbeda dengan pembandingnya. */
  beda: boolean;
  /** Asal data pembanding: "Data di sistem" atau "Excel <sheet> baris #n". */
  sumberLama: string;
  lama: NilaiAlokasi;
  excel: NilaiAlokasi;
}

const INCLUDE_PROYEK = {
  formValues: { where: { item: { tagging: TEMA } }, include: { item: true, option: true } },
  paket: {
    where: { deletedAt: null },
    include: {
      alokasi: {
        where: { status: 'RENCANA' as const },
        include: { komponen: { select: { code: true, name: true } }, indikatorRo: { select: { nama: true } } },
      },
    },
  },
} satisfies Prisma.ProyekInclude;
type ProyekLama = Prisma.ProyekGetPayload<{ include: typeof INCLUDE_PROYEK }>;
type PaketLama = ProyekLama['paket'][number];

interface RencanaPaket {
  baris: BarisExcel[];
  dto: PaketInputDto;
  kode?: string;
  /** Terisi = tahunnya ditambahkan ke paket ini. */
  lama?: PaketLama;
  isian: NilaiIsian[];
  tema: string[];
}
interface RencanaProyek {
  /** Baris pertamanya: balai, kegiatan, kode, dan nama proyeknya. */
  awal: BarisExcel;
  /** Kode di file, kosong = dibuat otomatis. */
  kode: string;
  balaiId?: number;
  /** Terisi = paketnya ditambahkan ke proyek ini, isian lamanya tidak diubah. */
  lama?: ProyekLama;
  wilayahSungaiId?: string;
  isian: NilaiIsian[];
  paket: RencanaPaket[];
}

/** Yang belum ada di Master Data dan ikut dibuat saat disimpan. */
interface MasterBaru {
  komponen: { id: string; roId: string; code: string; name: string }[];
  indikator: { id: string; roId: string; nama: string; satuan?: string }[];
}
export interface HasilProyek {
  proyekId: string;
  kodeProyek: string;
  namaProyek: string;
  aksi: 'baru' | 'ditambah';
  paketBaru: number;
  alokasiBaru: number;
}

const tanpaForm = (kegiatan: string) =>
  `Form kegiatan ${kegiatan} belum disusun admin (Master Data › Form Proyek)`;
const unik = <T>(daftar: T[]) => [...new Set(daftar)];
const rendah = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase();
const letak = (b: BarisExcel) => `${b.sheet} baris ${b.baris}`;
const idRo = (b: BarisExcel) => `${b.kegiatan}.${b.kro}.${b.ro}`;
/** Kode tiap baris. Baris tanpa kode memakai kode baris lain yang namanya sama,
 * dan `tunggal` = nama itu hanya punya satu kode (atau tanpa kode) di file, jadi
 * boleh dicocokkan lewat namanya. */
function kodeDari(daftar: BarisExcel[], nama: (b: BarisExcel) => string, kode: (b: BarisExcel) => string) {
  const perNama = new Map(
    kelompok(daftar, nama).map((g) => [nama(g[0]), unik(g.map(kode)).filter(Boolean)]),
  );
  return (b: BarisExcel): [kode: string, tunggal: boolean] => {
    const ada = perNama.get(nama(b)) ?? [];
    return [kode(b) || (ada.length === 1 ? ada[0] : ''), ada.length < 2];
  };
}
const tolak = (daftar: BarisExcel[], alasan: string) => daftar.forEach((b) => (b.salah ??= alasan));
const jumlahDana = (b: Partial<Record<Sumber, number>>) => SUMBER.reduce((s, k) => s + (b[k] ?? 0), 0);

const nilaiExcel = (b: BarisExcel): NilaiAlokasi => ({
  tahun: b.tahun,
  ro: `${b.kro}.${b.ro}`,
  komponen: [b.kdKomponen, b.nmKomponen].filter(Boolean).join(' '),
  iro: b.iro,
  volRo: b.volRo,
  volIro: b.volIro,
  rm: b.rm,
  rmp: b.rmp,
  pln: b.pln,
  sbsn: b.sbsn,
  kpbu: b.kpbu,
  total: jumlahDana(b),
});
const nilaiLama = (a: PaketLama['alokasi'][number]): NilaiAlokasi => ({
  tahun: a.tahun,
  ro: a.roId?.split('.').slice(1).join('.') ?? '',
  komponen: a.komponen ? `${a.komponen.code} ${a.komponen.name}` : '',
  iro: a.indikatorRo?.nama ?? '',
  volRo: a.outputTarget == null ? null : Number(a.outputTarget),
  volIro: a.outcomeTarget == null ? null : Number(a.outcomeTarget),
  rm: Number(a.rm),
  rmp: Number(a.rmp),
  pln: Number(a.pln),
  sbsn: Number(a.sbsn),
  kpbu: Number(a.kpbu),
  total: Number(a.total),
});

/** Yang tidak ditulis di Excel tidak dihitung berbeda. */
const bedaIsi = (lama: NilaiAlokasi, excel: NilaiAlokasi) =>
  (['ro', 'komponen', 'iro'] as const).some((k) => !rapi(lama[k]).startsWith(rapi(excel[k]))) ||
  (['volRo', 'volIro'] as const).some((k) => excel[k] != null && excel[k] !== lama[k]) ||
  (jumlahDana(lama) ? SUMBER : (['total'] as const)).some((k) => Math.abs(lama[k] - excel[k]) >= 1);

/** "BBWS Sumatera II" dan "BALAI WILAYAH SUNGAI SUMATERA II (SUMUT)" -> "sumateraii". */
const daerahBalai = (nama: string) =>
  rapi(nama.replace(/\(.*?\)/g, ' ').replace(/\b(balai|besar|wilayah|sungai|bbws|bws)\b/gi, ' '));

/** Kemiripan dua teks 0..1 (jarak Levenshtein), untuk saran balai. */
function kemiripan(a: string, b: string): number {
  let baris = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const baru = [i];
    for (let j = 1; j <= b.length; j++)
      baru[j] = Math.min(baris[j] + 1, baru[j - 1] + 1, baris[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    baris = baru;
  }
  return 1 - baris[b.length] / Math.max(a.length, b.length, 1);
}

/** Satuan yang ditulis dengan nama lain di Kertas Kerja Renstra. */
const SATUAN_LAIN: Record<string, string> = { hektar: 'ha', hektare: 'ha', kilometer: 'km' };
const samaSatuan = (a: string, b: string) =>
  (SATUAN_LAIN[rapi(a)] ?? rapi(a)) === (SATUAN_LAIN[rapi(b)] ?? rapi(b));

const rapikanProvinsi = (v: string) =>
  v.replace(/daerah istimewa/gi, 'DI').replace(/\bDIY\b/gi, 'DI Yogyakarta').replace(/\bkep\.?\s/gi, 'Kepulauan ');
const rapikanKota = (v: string) => v.replace(/\bkab(upaten)?\b\.?\s*/gi, 'KABUPATEN ');
/** Titik di Indonesia; Lat dan Long yang tertukar dibalik. */
function titikBaris({ lat, long }: BarisExcel): Pick<PaketInputDto, 'latitude' | 'longitude'> | undefined {
  const sah = (a: number | null, b: number | null) =>
    a != null && b != null && a >= -11.5 && a <= 6.5 && b >= 94.5 && b <= 141.5;
  if (sah(lat, long)) return { latitude: lat!, longitude: long! };
  if (sah(long, lat)) return { latitude: long!, longitude: lat! };
}

/** Isi satu sel -> nilai isian. `asing` dipanggil untuk yang tidak dikenali. */
function bacaSel(
  item: Isian,
  pilihan: Pilihan[],
  sel: unknown,
  asing: (isi: string) => void,
): NilaiIsian | undefined {
  const isi = teks(sel);
  if (/^-*$/.test(isi)) return;
  const jadi = <T>(value: T | null | undefined) =>
    value == null || Number.isNaN(value) ? asing(isi) : { item, value };
  if (item.fieldType === 'NUMBER') return jadi(angka(sel)) as NilaiIsian | undefined;
  if (item.fieldType === 'DATE') return jadi(tanggal(sel)) as NilaiIsian | undefined;
  if (item.fieldType === 'TEXT' || item.fieldType === 'FIELDBOX') return { item, value: isi };
  if (item.fieldType === 'DROPDOWN') {
    const satu = cariPilihan(pilihan, isi); // dicari dulu: "Tidak" bisa jadi pilihannya
    return !satu && tidak(sel) ? undefined : (jadi(satu?.value) as NilaiIsian | undefined);
  }

  // Yang ditulis sendiri: id-nya dari namanya, jadi nama yang sama di baris lain tidak kembar.
  const buat = (nama: string) => `x-${createHash('md5').update(rapi(nama)).digest('hex').slice(0, 12)}`;
  const value: string[] = [];
  const rincian: Rincian = {};
  if (item.fieldType === 'DAFTAR') {
    for (const x of pisah(sel).filter((x) => !tidak(x))) {
      value.push(buat(x));
      rincian[buat(x)] = bacaBaris(item.konfig, x);
    }
  } else if (!item.optionSource && !item.tambahSendiri && !pilihan.length) {
    return tidak(sel) ? undefined : { item, value: true };
  } else {
    for (const x of pisah(sel)) {
      const cocok = cariSemua(pilihan, x);
      value.push(...cocok.map((p) => p.value));
      if (cocok.length === 1 && item.lampiran) {
        // "Usulan Pemerintah Daerah (Surat Bupati 500/2017)": isi kurungnya keterangan.
        const ket = /\(([^()]+)\)\s*$/.exec(x)?.[1];
        if (ket && !rapi(cocok[0].label).includes(rapi(ket))) rincian[cocok[0].value] = { ket };
      }
      if (cocok.length || tidak(x)) continue;
      if (!item.tambahSendiri) asing(x);
      else {
        value.push(buat(x));
        rincian[buat(x)] = { nama: x };
      }
    }
  }
  return value.length ? { item, value: unik(value), rincian } : undefined;
}

/** Gabungkan isian dari baris lain di proyek atau paket yang sama: pilihan
 * dijumlahkan, isian tunggal memakai yang pertama terisi. */
function gabung(ke: Map<string, NilaiIsian>, dari: Iterable<NilaiIsian>) {
  for (const n of dari) {
    const ada = ke.get(n.item.key);
    if (!ada) ke.set(n.item.key, { ...n });
    else if (Array.isArray(ada.value) && Array.isArray(n.value)) {
      ada.value = unik([...ada.value, ...n.value]);
      const rincian: Rincian = { ...ada.rincian };
      for (const [id, r] of Object.entries(n.rincian ?? {})) rincian[id] = { ...r, ...rincian[id] };
      ada.rincian = rincian;
    }
  }
  return ke;
}

/** Hal yang perlu diketahui pengisi: kalimat -> contohnya. */
class Catatan {
  private isi = new Map<string, Set<string>>();
  tambah(kalimat: string, contoh: string) {
    this.isi.set(kalimat, (this.isi.get(kalimat) ?? new Set()).add(contoh));
  }
  daftar() {
    return [...this.isi].map(([kalimat, contoh]) => {
      const semua = [...contoh];
      const sisa = semua.length > 10 ? ` dan ${semua.length - 10} lainnya` : '';
      return `${kalimat}: ${semua.slice(0, 10).join(', ')}${sisa}.`;
    });
  }
}

interface Sesi {
  userId: string;
  baris: BarisExcel[];
  judul: Map<string, string>;
  balai: Map<string, number>;
  dibuat: number;
}
const sesiImport = new Map<string, Sesi>();
setInterval(
  () => {
    for (const [id, s] of sesiImport) if (Date.now() - s.dibuat > 30 * 60 * 1000) sesiImport.delete(id);
  },
  5 * 60 * 1000,
).unref();

@Injectable()
export class ImportService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  /** Isian yang tampil di form kegiatan, urut seperti di form. */
  private itemForm(kegiatanId: string[], saring: Prisma.FormItemWhereInput): Promise<Isian[]> {
    return this.prisma.formItem.findMany({
      where: {
        ...saring,
        isActive: true,
        section: { isActive: true, tab: { isActive: true, template: { kegiatanId: { in: kegiatanId } } } },
      },
      include: INCLUDE_ISIAN,
      orderBy: [{ section: { tab: { order: 'asc' } } }, { section: { order: 'asc' } }, { order: 'asc' }],
    });
  }

  /** Isian proyek dan paket yang bisa diisi lewat Excel. */
  private async isianForm(kegiatanId: string[]): Promise<Isian[]> {
    return (await this.itemForm(kegiatanId, { fieldType: { in: JENIS_DIBACA } }))
      .filter((i) => !isianBawaan(i.key) && !(i.section.perPaket && i.fieldType === 'DAFTAR'))
      // Rincian pilihan cuma ada di isian proyek.
      .map((i) => (i.section.perPaket ? { ...i, tambahSendiri: false, lampiran: false } : i));
  }

  private async pilihanIsian(item: Isian): Promise<Pilihan[]> {
    if (!item.optionSource) return item.options.filter((o) => o.isActive);
    const baris = await MASTER[item.optionSource]?.(this.prisma, item.section.tab.template.kegiatanId);
    return (baris ?? []).map((r) => ({ value: String(r.id), label: r.name, kode: r.code }));
  }

  /** Isi template Excel satu kegiatan: kolom tetap, isian di form kegiatan
   * itu, dan daftar pilihan yang bisa disalin. */
  async template(kegiatanId: string | undefined, user: any) {
    const kegiatan = kegiatanAkun(user, kegiatanId);
    if (!kegiatan) throw new BadRequestException('Pilih kegiatannya dulu');
    const p = this.prisma;
    const balaiSendiri = balaiAkun(user) as number | undefined;
    const [tab, isian, balai, satker, sungai, kategori, ro, provinsi] = await Promise.all([
      p.formTab.count({ where: { isActive: true, template: { kegiatanId: kegiatan } } }),
      this.isianForm([kegiatan]),
      p.balai.findMany({ where: { id: balaiSendiri }, orderBy: { id: 'asc' } }),
      p.satker.findMany({ where: { balaiId: balaiSendiri }, orderBy: { name: 'asc' } }),
      p.wilayahSungai.findMany({ orderBy: { name: 'asc' } }),
      p.kategoriProyek.findMany({ where: { kegiatanId: kegiatan }, orderBy: { order: 'asc' } }),
      p.rO.findMany({
        where: { kro: { kegiatanId: kegiatan } },
        include: { kro: true, komponen: { orderBy: { code: 'asc' } }, indikatorRO: true },
        orderBy: { id: 'asc' },
      }),
      p.wilayahProvince.findMany({ orderBy: { id: 'asc' } }),
    ]);
    if (!tab) throw new BadRequestException(tanpaForm(kegiatan));
    const satuRo = (r: (typeof ro)[number]) => `${r.kro.code}.${r.code} ${r.name}`;
    const pilihan: Record<string, string[]> = {
      [KOLOM.balai.label]: balai.map((b) => b.name),
      [KOLOM.ws.label]: [...new Map(sungai.map((w) => [rapi(w.name), w.name])).values()],
      [KOLOM.kategori.label]: kategori.map((k) => `${k.kode} ${k.name}`),
      [KOLOM.satker.label]: satker.map((s) => s.name),
      [KOLOM.provinsi.label]: provinsi.map((x) => x.name),
      [KOLOM.ro.label]: ro.map(satuRo),
      [KOLOM.iro.label]: unik(ro.flatMap((r) => r.indikatorRO.map((i) => i.nama))),
    };

    const judul = judulIsian(isian);
    const kolomIsian = await Promise.all(
      isian.map(async (i) => {
        const daftar = ['DROPDOWN', 'CHECKBOX'].includes(i.fieldType)
          ? (await this.pilihanIsian(i))
              .map((x) => [x.kode, x.label].filter(Boolean).join(' '))
              .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
          : [];
        if (daftar.length) pilihan[judul(i)] = daftar;
        const [contoh, keterangan] = {
          NUMBER: [10, 'Angka'],
          DATE: ['31/12/2026', 'Tanggal'],
          DROPDOWN: [daftar[0], 'Pilih satu dari daftar'],
          DAFTAR: [
            [
              teksBaris(i.konfig, {
                nama: `${i.label} A`,
                isi: Object.fromEntries(
                  kolomDaftar(i.konfig)
                    .filter((k) => k.key !== KOLOM_NAMA && k.aktif !== false)
                    .map((k) => [k.key, { TAHUN: 2022, RUPIAH: 45_000_000, ANGKA: 10, TEKS: '1 dokumen' }[k.jenis]]),
                ),
              }),
              `${i.label} B`,
            ].join('; '),
            'Cukup namanya, rinciannya boleh kosong. Beberapa isi dipisah titik koma',
          ],
          CHECKBOX:
            daftar.length || i.tambahSendiri
              ? [
                  daftar.slice(0, 2).join('; '),
                  `Pilih dari daftar. Beberapa pilihan dipisah titik koma${i.tambahSendiri ? '. Yang tidak ada di daftar ditambahkan untuk proyek itu saja' : ''}`,
                ]
              : ['Ya', 'Kosong = tidak dicentang'],
        }[i.fieldType as string] ?? ['', ''];
        return { label: judul(i), wajib: false, contoh, keterangan: i.petunjuk ?? keterangan, perPaket: i.section.perPaket };
      }),
    );
    const isianProyek = kolomIsian.filter((k) => !k.perPaket);
    const contohRo = ro.find((r) => r.komponen.length) ?? ro[0];
    const contoh: Partial<Record<Kolom, string | number>> = {
      balai: balai[0]?.name,
      kegiatan: Number(kegiatan) || kegiatan,
      kategori: kategori[0]?.kode,
      kro: contohRo?.kro.code,
      ro: contohRo && satuRo(contohRo),
      kdKomponen: contohRo?.komponen[0]?.code,
      nmKomponen: contohRo?.komponen[0]?.name,
    };
    /** Kolom wajib yang boleh dikosongkan di template ini. */
    const terisi: Partial<Record<Kolom, string>> = {
      kro: KOLOM.kro.ket,
      ...(balaiSendiri && { balai: 'Kosong = balai akun ini' }),
      ...(kegiatanAkun(user) && { kegiatan: `Kosong = ${kegiatan}` }),
    };
    const kolom = (Object.keys(KOLOM) as Kolom[]).flatMap((k) => {
      const { label, wajib, lama, ket, contoh: umum } = KOLOM[k];
      const satu = { label, wajib: !!wajib && !terisi[k], contoh: contoh[k] ?? umum ?? '', keterangan: terisi[k] ?? ket ?? '' };
      if (k === 'tahun') return [...kolomIsian.filter((i) => i.perPaket), satu];
      if (k !== 'keterangan') return lama ? [] : [satu];
      // Keterangan menempel ke sumber usulannya; form tanpa isian itu tidak memerlukannya.
      const sumber = isian.filter((i) => !i.section.perPaket).findIndex((i) => i.lampiran && i.fieldType === 'CHECKBOX') + 1;
      return [...isianProyek.slice(0, sumber), ...(sumber ? [satu] : []), ...isianProyek.slice(sumber)];
    });
    return { kegiatan, kolom, pilihan: Object.fromEntries(Object.entries(pilihan).filter(([, isi]) => isi.length)) };
  }

  /** Semua proyek yang boleh dilihat akun ini, satu tabel per kegiatan. */
  async export(user: any) {
    const kegiatan = await this.prisma.kegiatan.findMany({
      select: { id: true, name: true, program: { select: { code: true, name: true } } },
      orderBy: { id: 'asc' },
    });
    const tabel: { kegiatan: (typeof kegiatan)[number] | null; kolom: Omit<KolomExport, 'isi'>[]; baris: unknown[][] }[] = [];
    for (const k of [...kegiatan, null]) {
      const proyek = await this.prisma.proyek.findMany({
        where: { AND: [cakupanProyek(user), { kegiatanId: k?.id ?? null, deletedAt: null }] },
        include: INCLUDE_EXPORT,
        orderBy: [{ balaiId: 'asc' }, { kodeProyek: 'asc' }, { createdAt: 'asc' }],
      });
      if (proyek.length) tabel.push({ kegiatan: k, ...(await this.tabelExport(k?.id, proyek)) });
    }
    return tabel;
  }

  private async tabelExport(kegiatanId: string | undefined, proyek: ProyekExport[]) {
    const id = kegiatanId ? [kegiatanId] : [];
    const [isian, indikator, tagging] = await Promise.all([
      this.isianForm(id),
      this.itemForm(id, { fieldType: 'INDIKATOR' }),
      this.itemForm(id, { key: { in: KEY_TAGGING.filter((k) => k !== TEMA) } }),
    ]);
    const temaPaket = (await this.itemForm(id, { key: TEMA }))[0]?.id;
    type Baris = { itemId: string; optionId: string | null; valueText: string | null; valueNumber: number | null; valueDate: Date | null };
    const nilai = (i: Isian, dari: Baris[]) => {
      const v = dari.find((x) => x.itemId === i.id);
      const option = i.options.find((o) => o.id === v?.optionId);
      return v && (storedValue({ ...v, item: i, option }) ?? (i.fieldType === 'CHECKBOX' ? true : undefined));
    };

    // Nama pilihan seperti di template; yang di luar daftar kegiatan ini dicari di master.
    const nama = new Map<string, string>();
    const berpilihan = isian.filter((i) => ['DROPDOWN', 'CHECKBOX'].includes(i.fieldType));
    for (const i of berpilihan)
      for (const o of [...i.options, ...(await this.pilihanIsian(i))])
        nama.set(`${i.key}|${o.value}`, [(o as Pilihan).kode, o.label].filter(Boolean).join(' '));
    const luar = proyek.flatMap((p) =>
      berpilihan.flatMap((i) =>
        [nilai(i, p.formValues)].flat().flatMap((v) => (v && !nama.has(`${i.key}|${v}`) ? [String(v)] : [])),
      ),
    );
    const master = await namaMaster(this.prisma, luar);
    const namaPilihan = (i: { key: string }, v: string, rincian?: Rincian) =>
      rincian?.[v]?.nama ?? nama.get(`${i.key}|${v}`) ?? master.get(v) ?? v;

    const judul = judulIsian(isian);
    const kolomIsian = (perPaket: boolean): KolomExport[] =>
      isian
        .filter((i) => i.section.perPaket === perPaket)
        .map((i) => ({
          label: judul(i),
          daftar: i.fieldType === 'DROPDOWN',
          isi: ({ sel }) => sel.get(i.id),
        }));
    const info = (label: string): KolomExport => ({ label, info: true, opsional: true, isi: ({ sel }) => sel.get(label) });
    const [asetProyek, tagPaket, asetPaket] = HANYA_EXPORT.map(info);
    const kolom = [
      ...KOLOM_PROYEK,
      ...kolomIsian(false),
      asetProyek,
      ...KOLOM_PAKET,
      ...kolomIsian(true),
      tagPaket,
      asetPaket,
      ...KOLOM_TAHUN,
    ];
    const aset = (dari: Baris[]) =>
      indikator
        .flatMap((i) => {
          const isi = teksIndikator(i.indikator as KonfigIndikator | null, nilai(i, dari));
          const kembar = indikator.some((x) => x !== i && x.label === i.label);
          return isi ? [`${i.label}${kembar ? ` (${i.section.label})` : ''}: ${isi}`] : [];
        })
        .join('; ');

    const baris = proyek.flatMap((p) => {
      const rincian = new Map(p.formValues.map((v) => [v.itemId, (v.rincian ?? undefined) as Rincian | undefined]));
      const tulis = (i: Isian, v: unknown, r?: Rincian) => tulisSel(i, v, r, (x) => namaPilihan(i, x, r));
      const kode = (pk: (typeof p.paket)[number], itemId?: string) => {
        const v = pk.formValues.find((x) => x.itemId === itemId)?.valueText;
        return v?.startsWith('[') ? (JSON.parse(v) as string[]) : [];
      };
      const bertag = new Set(p.paket.flatMap((pk) => kode(pk, temaPaket)));
      const milikProyek = isian.filter((i) => !i.section.perPaket);
      const selProyek = new Map<string, unknown>([
        ...milikProyek.map((i) => [i.id, tulis(i, nilai(i, p.formValues), rincian.get(i.id))] as const),
        [asetProyek.label, aset(p.formValues)],
      ]);
      const namaKode = (k: string) => {
        const [key, v] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
        if (key === KEY_PAKET) return p.paket.find((x) => x.id === v)?.name;
        const i = isian.find((x) => x.key === key);
        if (!i || !v) return i?.label;
        return i.fieldType === 'DAFTAR' ? namaBaris(i.konfig, rincian.get(i.id)?.[v]) : namaPilihan(i, v, rincian.get(i.id));
      };
      return (p.paket.length ? p.paket : [undefined]).flatMap((pk) => {
        const sel = new Map(selProyek);
        if (pk) {
          // Tema di baris paket = tema paket itu, ditambah tema proyek yang belum dipakai paket mana pun.
          const milik = new Set(kode(pk, temaPaket));
          for (const i of milikProyek.filter((i) => i.tagging === TEMA && JENIS_TAGGING.includes(i.fieldType))) {
            const v = nilai(i, p.formValues);
            const dipakai = (x: unknown) => {
              const k = `${i.key}|${x === true ? '' : x}`;
              return milik.has(k) || !bertag.has(k);
            };
            if (v != null) sel.set(i.id, tulis(i, Array.isArray(v) ? v.filter(dipakai) : dipakai(v) ? v : null, rincian.get(i.id)));
          }
          for (const i of isian.filter((i) => i.section.perPaket)) sel.set(i.id, tulis(i, nilai(i, pk.formValues)));
          sel.set(
            tagPaket.label,
            tagging
              .flatMap((i) => {
                const isi = kode(pk, i.id).map(namaKode).filter(Boolean);
                return isi.length ? [`${i.label}: ${isi.join(', ')}`] : [];
              })
              .join('; '),
          );
          sel.set(asetPaket.label, aset(pk.formValues));
        }
        const rencana = pk?.alokasi.filter((a) => a.status === 'RENCANA') ?? [];
        return (rencana.length ? rencana : [undefined]).map((a) => {
          const real = a && pk?.alokasi.find((x) => x.status === 'REALISASI' && x.tahun === a.tahun);
          return kolom.map((k) => k.isi({ p, pk, a, real, sel }) ?? null).map((v) => (v === '' ? null : v));
        });
      });
    });
    const dipakai = kolom.map((k, i) => !k.opsional || baris.some((b) => b[i] != null));
    return {
      kolom: kolom.filter((_, i) => dipakai[i]).map(({ isi, opsional, ...k }) => k),
      baris: baris.map((b) => b.filter((_, i) => dipakai[i])),
    };
  }

  async preview(file: Buffer, user: any) {
    const semuaBalai = await this.prisma.balai.findMany({ orderBy: { id: 'asc' } });
    const balaiSendiri = balaiAkun(user) as number | undefined;
    const { baris, renstra, dilewati, beda, judul } = bacaFile(file, {
      balai: semuaBalai.find((b) => b.id === balaiSendiri)?.name,
      kegiatan: kegiatanAkun(user),
    });

    // Balai dikenali dari namanya. KdBalai hanya jadi saran: di contoh DB.xlsx
    // nomornya milik balai lain.
    const perDaerah = new Map(kelompok(semuaBalai, (b) => daerahBalai(b.name)).map((g) => [daerahBalai(g[0].name), g]));
    const matched: { excelName: string; balaiId: number; balaiName: string }[] = [];
    const unmatched: { excelName: string; suggestions: { id: number; name: string; score: number }[] }[] = [];
    for (const [first] of kelompok(baris.filter((b) => !b.salah), (b) => b.balai)) {
      const nama = first.balai;
      const sedaerah = perDaerah.get(daerahBalai(nama)) ?? [];
      const cocok =
        semuaBalai.find((b) => [b.name, b.shortName, b.code, String(b.id)].some((x) => x && rapi(x) === rapi(nama))) ??
        (sedaerah.length === 1 ? sedaerah[0] : undefined);
      if (cocok) matched.push({ excelName: nama, balaiId: cocok.id, balaiName: cocok.name });
      else
        unmatched.push({
          excelName: nama,
          suggestions: semuaBalai
            .filter((b) => balaiSendiri == null || b.id === balaiSendiri)
            .map((b) => ({
              id: b.id,
              name: b.name,
              score: b.id === Number(first.kdBalai) ? 1 : kemiripan(daerahBalai(nama), daerahBalai(b.name)),
            }))
            .filter((s) => s.score >= 0.5)
            .sort((a, b) => b.score - a.score)
            .slice(0, 3),
        });
    }
    const balai = new Map(matched.map((m) => [m.excelName, m.balaiId]));
    const hasil = await this.rencanakan(baris, balai, user, judul);
    const parseErrors = baris.filter((b) => b.salah && !hasil.utuh.has(b)).map(galatBaris);

    const sessionId = randomUUID();
    sesiImport.set(sessionId, { userId: user.userId, baris, judul, balai, dibuat: Date.now() });

    return {
      sessionId,
      summary: {
        totalRowsExcel: baris.length,
        totalRowsValid: baris.length - parseErrors.length,
        totalRowsError: parseErrors.length,
        totalProyek: hasil.rencana.length,
        totalProyekBaru: hasil.rencana.filter((r) => !r.lama).length,
        totalAlokasiBaru: hasil.rencana.reduce((s, r) => s + r.paket.reduce((x, p) => x + p.baris.length, 0), 0),
        totalDuplikat: hasil.duplikat.length,
        totalBalaiTerdeteksi: matched.length + unmatched.length,
        totalBalaiMatched: matched.length,
        totalBalaiUnmatched: unmatched.length,
      },
      matched,
      unmatched,
      duplikat: hasil.duplikat,
      parseErrors,
      info: [
        ...(renstra.length
          ? [
              `Sheet ${renstra.join(', ')}: Kertas Kerja Renstra tidak punya kolom paket dan sumber dana. Tiap proyek dibuat satu paket dengan nama yang sama, dan jumlahnya dicatat sebagai RM.`,
            ]
          : []),
        ...(dilewati.length ? [`Sheet yang dilewati karena bukan tabel proyek: ${dilewati.join(', ')}.`] : []),
        ...(beda.length
          ? [
              `Totalnya tidak sama dengan jumlah sumber dananya, yang dipakai jumlah sumber dana: ${beda.slice(0, 10).join(', ')}${beda.length > 10 ? ` dan ${beda.length - 10} lainnya` : ''}.`,
            ]
          : []),
        ...hasil.info,
      ],
      peringatanSaldo: await this.peringatanSaldo(
        hasil.rencana.flatMap((r) => r.paket.flatMap((p) => p.baris.map((b) => ({ ...b, kdKegiatan: b.kegiatan })))),
      ),
      // Belum ada data tersimpan di tahap ini.
      rencana: hasil.rencana.map(({ awal, lama, paket }) => ({
        namaProyek: lama?.projectName ?? awal.namaProyek,
        balaiName: awal.balai,
        kegiatan: awal.kegiatan,
        aksi: lama ? ('ditambah' as const) : ('baru' as const),
        proyekId: lama?.id ?? null,
        paket: paket.map((p) => ({ nama: p.dto.name, baru: !p.lama, tahun: p.baris.map((b) => b.tahun) })),
      })),
      // Hanya admin yang boleh menambah balai ke master lewat import.
      bolehBuatBalai: lintasUnit(user),
    };
  }

  /**
   * Import tetap boleh masuk walau melebihi saldo kegiatan / jatuh di tahun
   * tanpa saldo (keputusan 20 Okt 2026) — preview cukup memperingatkan.
   */
  private async peringatanSaldo(baris: (BarisDana & { kdKegiatan: string })[]): Promise<string[]> {
    const rp = (n: number) => `Rp\u00a0${Math.round(n).toLocaleString('id-ID')}`;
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
   * Petakan tiap baris ke cabang balai -> kegiatan -> proyek -> paket -> tahun,
   * lengkap dengan isi yang akan disimpan. Paket sama + tahun beda = tahun baru;
   * tahun sama (di sistem atau baris lain di file) = duplikat, dilewati. Baris
   * yang tidak bisa dipakai diberi alasannya di `salah`.
   * Dipakai pratinjau dan penyimpanan, jadi yang disimpan sama dengan yang dilihat.
   */
  private async rencanakan(semua: BarisExcel[], balai: Map<string, number>, user: any, judul: Map<string, string>) {
    const p = this.prisma;
    const baris = semua.filter((b) => !b.salah);
    const duplikat: DuplikatAlokasi[] = [];
    const rencana: RencanaProyek[] = [];
    const catatan = new Catatan();
    const idBalai = (b: BarisExcel) => balai.get(b.balai);

    // ===== Data yang dirujuk isi file, dibaca sekali =====
    const kegiatanId = unik(baris.map((b) => b.kegiatan));
    const kodeProyek = unik(semua.flatMap((b) => b.kodeProyek || []));
    const [kegiatan, daftarRo, kategori, satuan, provinsi, kota, sungai, daftarSatker, daftarBalai, isian, ringkas, kodeDipakai] =
      await Promise.all([
        p.kegiatan.findMany({
          where: { id: { in: kegiatanId } },
          select: { id: true, formTemplate: { select: { tabs: { where: { isActive: true }, select: { id: true } } } } },
        }),
        p.rO.findMany({
          where: { id: { in: unik(baris.map(idRo)) } },
          include: { satuan: true, komponen: true, indikatorRO: { include: { satuanList: { include: { satuan: true } } } } },
        }),
        p.kategoriProyek.findMany({ where: { kegiatanId: { in: kegiatanId } } }),
        p.satuan.findMany(),
        p.wilayahProvince.findMany(),
        p.wilayahRegency.findMany(),
        p.wilayahSungai.findMany(),
        p.satker.findMany({ where: { balaiId: { in: [...balai.values()] } } }),
        p.balai.findMany({ select: { id: true, name: true, isActive: true } }),
        this.isianForm(kegiatanId),
        p.proyek.findMany({
          where: { deletedAt: null, OR: [{ kodeProyek: { in: kodeProyek } }, { kegiatanId: { in: kegiatanId } }] },
          select: { id: true, kodeProyek: true, projectName: true, balaiId: true, kegiatanId: true },
          orderBy: { createdAt: 'desc' }, // nama kembar: yang paling lama yang dipakai
        }),
        p.paket.findMany({
          where: { kodePaket: { in: unik(semua.flatMap((b) => b.kodePaket || [])) } },
          select: { kodePaket: true, proyekId: true, deletedAt: true },
        }),
      ]);
    const roById = new Map(daftarRo.map((r) => [r.id, r]));
    const berform = kegiatan.filter((k) => k.formTemplate?.tabs.length).map((k) => k.id);

    // ===== Isian form =====
    const isianKolom = new Map<string, { item: Isian; lama?: KolomLama; pilihan: Pilihan[] }>();
    for (const b of semua.filter((b) => berform.includes(b.kegiatan)))
      for (const n of Object.keys(b.isian)) {
        const kunci = `${b.kegiatan}|${n}`;
        if (isianKolom.has(kunci)) continue;
        const milik = isian.filter((i) => i.section.tab.template.kegiatanId === b.kegiatan);
        const item = milik.find((i) => rapi(judulIsian(milik)(i)) === n) ?? milik.find((i) => rapi(i.key) === n);
        const lama = item ? undefined : KOLOM_LAMA[n];
        const target = item ?? milik.find((i) => i.key === lama?.key);
        if (target) isianKolom.set(kunci, { item: target, lama, pilihan: [] });
        else if (!tidak(b.isian[n]) && !HANYA_EXPORT.some((x) => rapi(x) === n))
          catatan.tambah('Isi kolom ini tidak ikut masuk karena tidak ada isiannya di form', judul.get(n) ?? n);
      }
    await Promise.all(
      [...isianKolom.values()].map(async (k) => {
        k.pilihan = await this.pilihanIsian(k.item);
      }),
    );
    // Isi sel yang sama tidak dicocokkan dua kali: file Renstra ribuan baris.
    const terbaca = new Map<string, NilaiIsian | undefined>();
    const isiBaris = (b: BarisExcel, lama?: ProyekLama) => {
      const isi = new Map<string, NilaiIsian>();
      for (const [n, sel] of Object.entries(b.isian)) {
        const k = isianKolom.get(`${b.kegiatan}|${n}`);
        if (!k || (k.lama?.isi && tidak(sel))) continue;
        // Pilihan yang sudah ditambah sendiri di proyek lama dipakai lagi.
        const tambahan = pilihanTambahan(lama?.formValues.find((v) => v.itemId === k.item.id)?.rincian);
        const kunci = JSON.stringify([k.item.id, n, sel, tambahan.length ? lama!.id : '']);
        if (!terbaca.has(kunci))
          terbaca.set(
            kunci,
            bacaSel(k.item, [...k.pilihan, ...tambahan], k.lama?.isi?.(teks(sel)) ?? sel, (x) =>
              catatan.tambah('Tidak ada di Master Data atau tidak terbaca, jadi tidak ikut masuk', `${judul.get(n) ?? n} "${x}"`),
            ),
          );
        const nilai = terbaca.get(kunci);
        if (nilai) gabung(isi, [nilai]);
      }
      if (b.keterangan) {
        const sumber = [...isi.values()].find((n) => n.item.lampiran && n.item.fieldType === 'CHECKBOX');
        const id = sumber && [sumber.value].flat().map(String);
        if (!id) catatan.tambah('Keterangan ini tidak ikut masuk karena sumber usulan di barisnya kosong', `"${b.keterangan}"`);
        else {
          const ket = pisah(b.keterangan);
          const perSumber = ket.length === id.length ? ket : [b.keterangan];
          const r: Rincian = { ...sumber.rincian };
          for (const [i, isiKet] of perSumber.entries())
            r[id[i]] = { ...r[id[i]], ket: [r[id[i]]?.ket, isiKet].filter(Boolean).join('; ') };
          sumber.rincian = r;
        }
      }
      return isi;
    };
    const isiSemua = (daftar: BarisExcel[], lama?: ProyekLama) => {
      const isi = new Map<string, NilaiIsian>();
      for (const b of daftar) gabung(isi, isiBaris(b, lama).values());
      return isi;
    };

    // ===== Rincian per tahun =====
    const baru: MasterBaru = { komponen: [], indikator: [] };
    const KE_MASTER = 'Belum ada di Master Data, jadi ikut ditambahkan';
    const SATUAN_BEDA = 'Satuannya berbeda dengan Master Data, yang dipakai dari Master Data';
    const tahunPaket = (b: BarisExcel): PaketAlokasiDto => {
      const ro = roById.get(idRo(b))!;
      if (b.satuanRo && ro.satuan && !samaSatuan(b.satuanRo, ro.satuan.name))
        catatan.tambah(SATUAN_BEDA, `RO ${ro.id} (${ro.satuan.name}, di file ${b.satuanRo})`);

      let komponen =
        b.kdKomponen || b.nmKomponen
          ? (ro.komponen.find((k) => rapi(k.code) === rapi(b.kdKomponen)) ??
            (b.kdKomponen ? undefined : ro.komponen.find((k) => rapi(k.name) === rapi(b.nmKomponen))))
          : ro.komponen.length === 1 // satu-satunya: terpilih sendiri, sama dengan di form
            ? ro.komponen[0]
            : undefined;
      if (!komponen && b.kdKomponen) {
        const k = { id: randomUUID(), roId: ro.id, code: b.kdKomponen, name: b.nmKomponen || b.kdKomponen };
        baru.komponen.push(k);
        ro.komponen.push((komponen = k as (typeof ro.komponen)[number]));
        catatan.tambah(KE_MASTER, `komponen ${ro.id}.${k.code} ${b.nmKomponen}`.trim());
      } else if (!komponen && b.nmKomponen)
        catatan.tambah('Komponen tanpa kode ini tidak ada di Master Data, jadi dikosongkan', `${ro.id} ${b.nmKomponen}`);

      const satuanFile = b.satuanIro && (satuan.find((s) => samaSatuan(s.name, b.satuanIro))?.name ?? b.satuanIro);
      const satuanDari = (i?: { satuanList: { satuan: { name: string } }[] }) => i?.satuanList.map((s) => s.satuan.name) ?? [];
      let indikator = ro.indikatorRO.find((i) => rapi(i.nama) === rapi(b.iro));
      const [satu, ...lain] = ro.indikatorRO;
      if (!b.iro && satu && !lain.length && (!satuanFile || satuanDari(satu).includes(satuanFile))) indikator = satu;
      if (!indikator && b.iro) {
        const i = { id: randomUUID(), roId: ro.id, nama: b.iro, satuan: satuanFile || undefined };
        baru.indikator.push(i);
        indikator = { ...i, satuanList: satuanFile ? [{ satuan: { name: satuanFile } }] : [] } as unknown as typeof satu;
        ro.indikatorRO.push(indikator);
        catatan.tambah(KE_MASTER, `indikator RO ${ro.id} ${b.iro}`);
      }
      const daftarSatuan = satuanDari(indikator);
      const satuanIro = daftarSatuan.includes(satuanFile) ? satuanFile : (daftarSatuan[0] ?? satuanFile);
      if (satuanFile && satuanIro !== satuanFile)
        catatan.tambah(SATUAN_BEDA, `indikator ${ro.id} ${indikator!.nama} (${satuanIro}, di file ${satuanFile})`);

      return {
        tahun: b.tahun,
        roId: ro.id,
        indikatorRoId: indikator?.id,
        satuanIro: satuanIro || undefined,
        komponenId: komponen?.id,
        volumeRo: b.volRo ?? undefined,
        volumeIro: b.volIro ?? undefined,
        rm: b.rm,
        rmp: b.rmp,
        pln: b.pln,
        sbsn: b.sbsn,
        kpbu: b.kpbu,
      };
    };

    // ===== Lokasi paket =====
    const TANPA_LOKASI = 'Tidak dikenali di data wilayah, jadi lokasinya dikosongkan';
    const pilihanProvinsi = provinsi.map(({ id, name }) => ({
      value: id,
      nama: name,
      label: name.replace(/\(.*?\)/g, '').trim(),
      kode: /\((.*?)\)/.exec(name)?.[1],
    }));
    const tanpaJenis = (nama: string) => nama.replace(/^(KABUPATEN|KOTA)\s+/i, '');
    const kembar = kelompok(kota, (k) => tanpaJenis(k.name)).flatMap((g) => (g.length > 1 ? g.map((k) => k.id) : []));
    const pilihanKota = kota.map((k) => ({
      value: k.id,
      label: k.name,
      kode: kembar.includes(k.id) ? undefined : tanpaJenis(k.name),
      provinceId: k.provinceId,
    }));
    const wilayahDi = new Map<string, Pilihan[]>();
    const lokasiPaket = async (daftar: BarisExcel[]): Promise<Partial<PaketInputDto>> => {
      const ambil = <T extends Pilihan>(isi: string, dari: T[]): T | undefined => {
        const cocok = isi ? cariSemua(dari, isi) : [];
        if (cocok.length > 1)
          catatan.tambah('Satu paket hanya punya satu lokasi, yang dipakai yang pertama', `"${isi}"`);
        return cocok[0];
      };
      const isi = (k: 'provinsi' | 'kota' | 'kecamatan' | 'desa') => daftar.find((b) => b[k])?.[k] ?? '';
      const titik = daftar.map(titikBaris).find(Boolean);
      const tanpaTitik = !titik && daftar.find((b) => b.lat != null || b.long != null);
      if (tanpaTitik)
        catatan.tambah('Koordinatnya tidak lengkap atau di luar Indonesia, jadi dikosongkan', letak(tanpaTitik));

      let prov = ambil(rapikanProvinsi(isi('provinsi')), pilihanProvinsi);
      if (isi('provinsi') && !prov) catatan.tambah(TANPA_LOKASI, `Provinsi "${isi('provinsi')}"`);
      const kab = ambil(rapikanKota(isi('kota')), prov ? pilihanKota.filter((k) => k.provinceId === prov!.value) : pilihanKota);
      if (isi('kota') && !kab) {
        const dua = kota.filter((k) => rapi(tanpaJenis(k.name)) === rapi(isi('kota'))).length > 1;
        catatan.tambah(TANPA_LOKASI, `Kabupaten/kota "${isi('kota')}"${dua ? ' (tulis Kabupaten atau Kota di depannya)' : ''}`);
      }
      prov ??= pilihanProvinsi.find((x) => x.value === kab?.provinceId);
      const didalam = async (k: 'kecamatan' | 'desa', induk?: Pilihan) => {
        if (!isi(k)) return;
        if (induk && !wilayahDi.has(induk.value)) {
          const daftar =
            k === 'kecamatan'
              ? await p.wilayahDistrict.findMany({ where: { regencyId: induk.value } })
              : await p.wilayahVillage.findMany({ where: { districtId: induk.value } });
          wilayahDi.set(induk.value, daftar.map((d) => ({ value: d.id, label: d.name })));
        }
        const nama = isi(k).replace(/^(kec(amatan)?|desa|kel(urahan)?)\b\.?\s*/i, '');
        const ada = ambil(nama, (induk && wilayahDi.get(induk.value)) ?? []);
        if (!ada) catatan.tambah(TANPA_LOKASI, `${k === 'desa' ? 'Desa' : 'Kecamatan'} "${isi(k)}"`);
        return ada;
      };
      const kec = await didalam('kecamatan', kab);
      const desa = await didalam('desa', kec);
      return {
        ...titik,
        provinceId: prov?.value,
        provinceName: prov?.nama,
        cityId: kab?.value,
        cityName: kab?.label,
        districtId: kec?.value,
        districtName: kec?.label,
        villageId: desa?.value,
        villageName: desa?.label,
      };
    };
    // Master punya WS yang sama dua kali: yang berkode didahulukan.
    const pilihanSungai = [...sungai]
      .sort((a, b) => Number(!a.code) - Number(!b.code))
      .map((w) => ({ value: w.id, label: w.name, kode: w.code }));

    // ===== Proyek yang sudah ada =====
    const kunciProyek = (balaiId: number | string, kegiatanId: string | null, nama: string) =>
      `${balaiId}|${kegiatanId}|${rendah(nama)}`;
    const idKode = new Map(ringkas.map((x) => [x.kodeProyek, x.id]));
    const idNama = new Map(ringkas.map((x) => [kunciProyek(x.balaiId, x.kegiatanId, x.projectName), x.id]));
    // Proyek tanpa paket dan paket tanpa tahun di file Export Excel: tidak
    // menambah apa pun, jadi bukan kesalahan pengisi.
    const paketAda = new Set(kodeDipakai.flatMap((k) => (k.deletedAt ? [] : k.kodePaket)));
    const utuh = new Set(
      semua.filter((b) => b.tanpaTahun && idKode.has(b.kodeProyek) && (!b.namaPaket || paketAda.has(b.kodePaket))),
    );
    const kunciBaris = (b: BarisExcel) => kunciProyek(idBalai(b) ?? rapi(b.balai), b.kegiatan, b.namaProyek);
    const kodeProyekBaris = kodeDari(semua, kunciBaris, (b) => b.kodeProyek);
    const idLama = (b: BarisExcel) => {
      const [kode, tunggal] = kodeProyekBaris(b);
      return (kode ? idKode.get(kode) : undefined) ?? (tunggal ? idNama.get(kunciBaris(b)) : undefined);
    };
    const grups = kelompok(semua, (b) => idLama(b) ?? (kodeProyekBaris(b)[0] || kunciBaris(b)))
      .map((isi) => ({ isi, grup: isi.filter((b) => !b.salah) }))
      .filter((g) => g.grup.length);
    const proyekLama = new Map(
      (
        await p.proyek.findMany({
          where: { id: { in: grups.flatMap((g) => idLama(g.grup[0]) ?? []) } },
          include: INCLUDE_PROYEK,
        })
      ).map((x) => [x.id, x]),
    );

    /** Alasan seluruh proyek ini tidak bisa diimpor akun ini. */
    const tolakProyek = (grup: BarisExcel[], balaiId?: number, lama?: ProyekLama): string | undefined => {
      const [awal] = grup;
      const kode = lama?.kodeProyek ?? awal.kodeProyek;
      const lebihDariSatu = (nama: string, isi: (b: BarisExcel) => string) => {
        const daftar = [...new Map(grup.map((b) => [rapi(isi(b)), isi(b)])).values()];
        return daftar.length > 1 ? `Proyek ${kode} berisi lebih dari satu ${nama} (${daftar.join(', ')})` : undefined;
      };
      const ganda =
        lebihDariSatu('kegiatan', (b) => b.kegiatan) ?? lebihDariSatu('balai', (b) => String(idBalai(b) ?? b.balai));
      if (ganda) return ganda;
      if (!kegiatan.some((k) => k.id === awal.kegiatan)) return `Kegiatan ${awal.kegiatan} tidak ada di Master Data`;
      if (!berform.includes(awal.kegiatan))
        return tanpaForm(awal.kegiatan);
      const milik = daftarBalai.find((b) => b.id === balaiId);
      if (milik && balaiAkun(user, balaiId) !== balaiId) return 'Akun ini hanya bisa mengimpor proyek balainya sendiri';
      try {
        if (lama) cekAksesPaket(user, lama);
        else kegiatanAkun(user, awal.kegiatan);
      } catch (e: any) {
        return e.message;
      }
      if (lama && lama.kegiatanId !== awal.kegiatan)
        return `Proyek ${kode} ada di kegiatan ${lama.kegiatanId}, bukan ${awal.kegiatan}`;
      if (lama && milik && lama.balaiId !== balaiId)
        return `Proyek ${kode} milik ${daftarBalai.find((b) => b.id === lama.balaiId)?.name ?? 'balai lain'}, bukan ${milik.name}`;
      if (lama && STATUS_TERKUNCI.includes(lama.status))
        return `Proyek ${kode} berstatus ${LABEL_STATUS[lama.status]}, jadi isinya dikunci. Minta dikembalikan dulu untuk revisi`;
      if (milik && !milik.isActive && user?.role !== 'ADMINISTRATOR')
        return 'Balai ini sedang dinonaktifkan oleh admin, tidak bisa membuat paket baru';
    };

    const catatDuplikat = (b: BarisExcel, isi: Pick<DuplikatAlokasi, 'alasan' | 'sumberLama' | 'lama'>) =>
      duplikat.push({
        excelRowNumber: b.baris,
        sheet: b.sheet,
        balaiName: b.balai,
        namaProyek: b.namaProyek,
        namaPaket: b.namaPaket,
        tahun: b.tahun,
        excel: nilaiExcel(b),
        beda: bedaIsi(isi.lama, nilaiExcel(b)),
        ...isi,
      });
    const kodeDiFile = new Map<string, BarisExcel[]>();
    for (const { isi: semuaBaris, grup: barisProyek } of grups) {
      const [awal] = barisProyek;
      const balaiId = idBalai(awal);
      const lama = proyekLama.get(idLama(awal) ?? '');
      const namaPaket = (b: BarisExcel) => rendah(b.namaPaket);
      const kodePaketBaris = kodeDari(barisProyek, namaPaket, (b) => b.kodePaket);
      const paketLamaBaris = (b: BarisExcel) => {
        const [kode, tunggal] = kodePaketBaris(b);
        return (
          lama?.paket.find((x) => x.kodePaket === kode) ??
          (tunggal ? lama?.paket.find((x) => rendah(x.name) === namaPaket(b)) : undefined)
        );
      };
      // Yang sudah ada di sistem dilewati dulu, jadi file Export Excel bisa
      // diunggah lagi walau sebagian proyeknya sudah dikunci.
      const terlihat = !!lama && bolehLihat(user, lama);
      const grup = barisProyek.filter((b) => {
        const ada = terlihat && paketLamaBaris(b)?.alokasi.find((a) => a.tahun === b.tahun);
        if (ada)
          catatDuplikat(b, {
            alasan: `Sudah ada: balai, kegiatan, proyek, paket, tahun ${b.tahun}`,
            sumberLama: 'Data di sistem',
            lama: nilaiLama(ada),
          });
        return !ada;
      });
      if (!grup.length) continue;
      const alasan = tolakProyek(grup, balaiId, lama);
      if (alasan) {
        tolak(grup, alasan);
        continue;
      }
      const kodeProyek = kodeProyekBaris(awal)[0];
      if (lama && kodeProyek && lama.kodeProyek !== kodeProyek)
        catatan.tambah(
          'Kode proyek ini belum ada di sistem, barisnya ditambahkan ke proyek yang namanya sama',
          `${kodeProyek} ke ${lama.kodeProyek ?? 'proyek tanpa kode'} "${lama.projectName}"`,
        );
      else if (lama && rendah(lama.projectName) !== rendah(awal.namaProyek))
        catatan.tambah(
          'Kode proyek ini sudah dipakai dengan nama lain, barisnya ditambahkan ke proyek itu',
          `${lama.kodeProyek} "${lama.projectName}"`,
        );

      const paket: RencanaPaket[] = [];
      for (const rows of kelompok(grup, (b) => paketLamaBaris(b)?.id ?? (kodePaketBaris(b)[0] || namaPaket(b)))) {
        const [kodePaket] = kodePaketBaris(rows[0]);
        const paketLama = paketLamaBaris(rows[0]);
        const pemakai = kodePaket ? kodeDipakai.find((k) => k.kodePaket === kodePaket) : undefined;
        let alasan: string | undefined;
        if (kodePaket && (kodeDiFile.get(kodePaket) ?? grup) !== grup) alasan = `Kode paket ${kodePaket} dipakai dua proyek di file ini`;
        else if (pemakai && !pemakai.deletedAt && pemakai.proyekId !== lama?.id) alasan = `Kode paket ${kodePaket} sudah dipakai proyek lain`;
        else if (paketLama)
          try {
            cekAksesPaket(user, lama!, paketLama.satkerId);
          } catch (e: any) {
            alasan = e.message;
          }
        if (alasan) {
          tolak(rows, alasan);
          continue;
        }
        kodeDiFile.set(kodePaket, grup);

        const dipakai: BarisExcel[] = [];
        for (const b of rows) {
          if (!roById.has(idRo(b))) {
            tolak([b], `RO ${idRo(b)} tidak ada di Nomenklatur`);
            continue;
          }
          const diFile = dipakai.find((x) => x.tahun === b.tahun);
          if (!diFile) dipakai.push(b);
          else
            catatDuplikat(b, {
              alasan: `Ganda di file: sama dengan ${letak(diFile)}`,
              sumberLama: `Excel ${letak(diFile)}`,
              lama: nilaiExcel(diFile),
            });
        }
        if (!dipakai.length) continue;
        dipakai.sort((a, b) => a.tahun - b.tahun);

        const isiKategori = dipakai.find((b) => b.kategori)?.kategori;
        const pilihanKategori = kategori
          .filter((k) => k.kegiatanId === awal.kegiatan)
          .map((k) => ({ value: k.id, label: k.name, kode: k.kode }));
        // Kode pendek "K.1" = "7691.K.1".
        const kategoriPaket =
          isiKategori &&
          (cariPilihan(pilihanKategori, isiKategori) ?? cariPilihan(pilihanKategori, `${awal.kegiatan}.${isiKategori}`));
        if (isiKategori && !kategoriPaket && !paketLama)
          catatan.tambah('Kategori paket ini tidak ada di Master Data, jadi dikosongkan', `"${isiKategori}" (${awal.kegiatan})`);

        const isiSatker = dipakai.find((b) => b.satker)?.satker;
        const satker =
          isiSatker && !(user?.satkerId && !lintasUnit(user))
            ? cariPilihan(
                daftarSatker.filter((s) => s.balaiId === balaiId).map((s) => ({ value: s.id, label: s.name, kode: s.kode })),
                isiSatker,
              )?.value
            : user?.satkerId && !lintasUnit(user)
              ? (user.satkerId as string)
              : undefined;
        if (isiSatker && !satker && !paketLama && balaiId != null)
          catatan.tambah('Satker ini tidak ada di balainya, jadi dikosongkan', `"${isiSatker}"`);

        paket.push({
          baris: dipakai,
          lama: paketLama,
          // Kode milik paket yang sudah dihapus tidak bisa dipakai lagi.
          kode: pemakai ? undefined : kodePaket || undefined,
          dto: {
            name: rows[0].namaPaket,
            ...(!paketLama && {
              satkerId: satker,
              kategoriId: kategoriPaket ? kategoriPaket.value : undefined,
              ...(await lokasiPaket(dipakai)),
            }),
            alokasi: dipakai.map(tahunPaket),
          },
          isian: paketLama ? [] : [...isiSemua(dipakai, lama).values()].filter((n) => n.item.section.perPaket),
          tema: paketLama ? [] : unik(kodeTema(isiSemua(dipakai, lama).values())),
        });
      }
      if (!paket.length) continue;

      let isianProyek: NilaiIsian[] = [];
      let boleh: Set<string>;
      if (lama) {
        // Isian proyek lama tidak diubah, kecuali tema paket barunya yang belum ada.
        const temaProyek: NilaiIsian[] = [];
        const paketBaru = paket.filter((x) => !x.lama).flatMap((x) => x.baris);
        for (const n of [...isiSemua(paketBaru, lama).values()].filter(bertema)) {
          const ada = lama.formValues.find((v) => v.itemId === n.item.id);
          const tersimpan = ada
            ? [{ item: n.item, value: storedValue(ada) ?? true, rincian: ada.rincian } as NilaiIsian]
            : [];
          const gabungan = bolehUbah(user, lama) ? [...gabung(new Map(), [...tersimpan, n]).values()] : tersimpan;
          temaProyek.push(...gabungan);
          if (kodeTema(gabungan).length > kodeTema(tersimpan).length) isianProyek.push(...gabungan);
        }
        boleh = new Set(kodeTema(temaProyek));
      } else {
        isianProyek = [...isiSemua(semuaBaris).values()].filter((n) => !n.item.section.perPaket);
        boleh = new Set(kodeTema(isianProyek));
      }
      for (const x of paket) {
        if (x.tema.some((k) => !boleh.has(k)))
          catatan.tambah('Sebagian tema tidak dicentang di paket ini karena tidak ada di proyeknya', x.dto.name);
        x.tema = x.tema.filter((k) => boleh.has(k));
      }

      let wilayahSungaiId: string | undefined;
      if (!lama)
        for (const isi of unik(semuaBaris.flatMap((b) => [b.kodeWs, b.ws])).filter(Boolean))
          wilayahSungaiId ??= cariPilihan(pilihanSungai, isi)?.value;
      const isiSungai = semuaBaris.find((b) => b.ws || b.kodeWs);
      if (!lama && isiSungai && !wilayahSungaiId)
        catatan.tambah(
          'Tidak ada di Master Data atau tidak terbaca, jadi tidak ikut masuk',
          `Wilayah Sungai "${isiSungai.ws || isiSungai.kodeWs}"`,
        );
      rencana.push({ awal, kode: kodeProyek, balaiId, lama, wilayahSungaiId, isian: isianProyek, paket });
    }
    return { rencana, duplikat, utuh, info: catatan.daftar(), baru };
  }

  /** Balai yang cocok otomatis + pilihan pengisi untuk sisanya. */
  private async balaiDipilih(sesi: Sesi, pilihan: CommitImportDto['balaiResolutions'], user: any) {
    const balai = new Map(sesi.balai);
    for (const { excelName, useExistingBalaiId, createNew } of pilihan) {
      const baris = sesi.baris.find((b) => b.balai === excelName);
      if (!baris || balai.has(excelName)) continue;
      if (useExistingBalaiId) {
        if (await this.prisma.balai.count({ where: { id: useExistingBalaiId } })) balai.set(excelName, useExistingBalaiId);
      } else if (createNew && lintasUnit(user)) {
        const kode = Number(baris.kdBalai);
        const bebas = Number.isInteger(kode) && kode > 0 && !(await this.prisma.balai.count({ where: { id: kode } }));
        const terakhir = await this.prisma.balai.aggregate({ _max: { id: true } });
        const id = bebas ? kode : (terakhir._max.id ?? 0) + 1;
        await this.prisma.balai.create({ data: { id, name: excelName.slice(0, 150) } });
        balai.set(excelName, id);
      }
    }
    return balai;
  }

  async commit(dto: CommitImportDto, user: any) {
    const sesi = sesiImport.get(dto.sessionId);
    if (!sesi || sesi.userId !== user.userId)
      throw new NotFoundException('Sesi import sudah tidak berlaku, silakan upload ulang file Excel');
    sesiImport.delete(dto.sessionId); // tombol yang terklik dua kali tidak menyimpan dua kali

    const balai = await this.balaiDipilih(sesi, dto.balaiResolutions, user);
    // Diperiksa ulang: balainya sudah dipilih, dan isi sistem bisa berubah sejak pratinjau.
    const sudahDilaporkan = new Set(sesi.baris.filter((b) => b.salah));
    const { rencana, duplikat, info, baru } = await this.rencanakan(sesi.baris, balai, user, sesi.judul);
    const kegiatanId = unik(rencana.map((r) => r.awal.kegiatan));
    const template = await this.prisma.formTemplate.findMany({ where: { kegiatanId: { in: kegiatanId } } });
    for (const t of template) await this.prisma.$transaction((tx) => pastikanIsianBaku(tx, t.id));
    const [itemTema, periode] = await Promise.all([
      this.prisma.formItem.findMany({
        where: { key: TEMA, section: { tab: { template: { kegiatanId: { in: kegiatanId } } } } },
        include: INCLUDE_ISIAN,
      }),
      this.prisma.periode.findMany(),
    ]);

    const hasil: HasilProyek[] = [];
    const gagal = (r: RencanaProyek, alasan: string) => tolak(r.paket.flatMap((x) => x.baris), alasan);
    const siap = rencana.filter((r) => {
      if (r.balaiId == null) gagal(r, `Balai "${r.awal.balai}" belum ada di Master Data, jadi proyeknya dilewati`);
      else if (!periode.length) gagal(r, 'Belum ada periode di Master Data');
      else return true;
      return false;
    });
    const simpan = async (daftar: RencanaProyek[]) =>
      hasil.push(
        ...(await this.prisma.$transaction(
          (tx) => this.simpanProyek(tx, daftar, { baru, itemTema, periode, userId: user.userId }),
          { timeout: 30_000 },
        )),
      );
    // Per 100 proyek: file Renstra berisi ribuan, satu per satu hampir semenit.
    for (let i = 0; i < siap.length; i += 100) {
      const bagian = siap.slice(i, i + 100);
      try {
        await simpan(bagian);
      } catch {
        // Ada yang gagal: diulang satu per satu supaya yang lain tetap masuk.
        for (const r of bagian)
          try {
            await simpan([r]);
          } catch (e: any) {
            console.error('Import proyek gagal:', r.awal.namaProyek, e);
            gagal(
              r,
              e.code === 'P2002'
                ? 'Kode proyek, paket, atau tahunnya baru saja dipakai data lain. Import ulang baris ini'
                : 'Gagal disimpan. Import ulang baris ini, dan kabari admin kalau masih gagal',
            );
          }
      }
    }

    if (hasil.length) {
      // Satu waktu untuk satu import: penanda "Hasil import terakhir" di daftar proyek.
      await this.prisma.riwayatProyek
        .createMany({
          data: hasil.map((h) => ({
            proyekId: h.proyekId,
            userId: user.userId,
            aksi:
              h.aksi === 'baru'
                ? `Proyek dibuat lewat Import Excel (${h.paketBaru} paket, ${h.alokasiBaru} alokasi)`
                : `Import Excel: +${h.paketBaru} paket baru, +${h.alokasiBaru} alokasi`,
          })),
        })
        .catch((e) => console.error('Gagal mencatat riwayat import', e));
      await this.redis.gantiVersi('proyek');
    }
    const commitErrors = sesi.baris.filter((b) => b.salah && !sudahDilaporkan.has(b)).map(galatBaris);
    const jumlah = (k: 'paketBaru' | 'alokasiBaru') => hasil.reduce((s, h) => s + h[k], 0);
    return {
      message: 'Import berhasil diproses',
      createdProyek: hasil.filter((h) => h.aksi === 'baru').length,
      updatedProyek: hasil.filter((h) => h.aksi === 'ditambah').length,
      createdPaket: jumlah('paketBaru'),
      createdAlokasi: jumlah('alokasiBaru'),
      skippedDuplikat: duplikat.length,
      skipped: commitErrors.length,
      commitErrors,
      info,
      hasil,
    };
  }

  /** Simpan beberapa proyek dalam satu transaksi: satu perintah per tabel. */
  private async simpanProyek(
    tx: Prisma.TransactionClient,
    daftar: RencanaProyek[],
    { baru, itemTema, periode, userId }: { baru: MasterBaru; itemTema: Isian[]; periode: Periode[]; userId: string },
  ): Promise<HasilProyek[]> {
    const alokasi = daftar.flatMap((r) => r.paket.flatMap((x) => x.dto.alokasi!));
    await this.simpanMasterBaru(tx, alokasi, baru);

    // Proyek lama yang belum berkode memakai kode di file.
    const tanpaKode = daftar.filter((r) => !(r.lama?.kodeProyek || r.kode));
    const kodeBaru = await kodeProyekBaru(tx, tanpaKode.length);
    const semua = daftar.map((r) => ({
      ...r,
      id: r.lama?.id ?? randomUUID(),
      kode: r.lama?.kodeProyek || r.kode || kodeBaru[tanpaKode.indexOf(r)],
      paketBaru: r.paket.filter((x) => !x.lama),
    }));
    const kodePaket = await kodePaketBaru(
      tx,
      semua.map((r) => [r.kode, r.paketBaru.filter((x) => !x.kode).length]),
    );

    const proyekBaru = semua.filter((r) => !r.lama);
    await tx.proyek.createMany({
      data: proyekBaru.map((r) => ({
        id: r.id,
        balaiId: r.balaiId!,
        kegiatanId: r.awal.kegiatan,
        periodeId: pilihPeriode(periode, r.paket.flatMap((x) => x.baris.map((b) => b.tahun)))!.id,
        kodeProyek: r.kode,
        projectName: r.awal.namaProyek,
        wilayahSungaiId: r.wilayahSungaiId,
        createdById: userId,
      })),
    });
    await tx.proyekFormValue.createMany({
      data: proyekBaru.flatMap((r) => r.isian.flatMap(barisIsian).map((v) => ({ ...v, proyekId: r.id }))),
    });

    const paketBaru = semua.flatMap((r, i) =>
      r.paketBaru.map((x) => ({
        ...x,
        id: randomUUID(),
        proyekId: r.id,
        kode: x.kode ?? kodePaket[i].shift()!,
        item: itemTema.find((t) => t.section.tab.template.kegiatanId === r.awal.kegiatan),
      })),
    );
    await tx.paket.createMany({
      data: paketBaru.map((x) => ({ id: x.id, proyekId: x.proyekId, kodePaket: x.kode, ...kolomPaket(x.dto) })),
    });
    await tx.paketFormValue.createMany({
      data: paketBaru.flatMap(({ id, isian, item, tema }) =>
        [...isian.map((n) => ({ ...n, rincian: undefined })), ...(item && tema.length ? [{ item, value: tema }] : [])]
          .flatMap(barisIsian)
          .map((v) => ({ ...v, paketId: id })),
      ),
    });
    const tahunBaru = [
      ...paketBaru.map((x) => ({ id: x.id, dto: x.dto })),
      ...semua.flatMap((r) => r.paket.flatMap((x) => (x.lama ? [{ id: x.lama.id, dto: x.dto }] : []))),
    ];
    await tx.alokasi.createMany({
      data: tahunBaru.flatMap((x) => tahunPaketBaru(x.dto).create.map((a) => ({ ...a, paketId: x.id }))),
    });

    // Proyek yang sudah ada: tahun paket, tema baru, dan periodenya ikut diperbarui.
    for (const { lama, kode, paket, isian } of semua) {
      if (!lama) continue;
      if (!lama.kodeProyek) await tx.proyek.update({ where: { id: lama.id }, data: { kodeProyek: kode } });
      for (const { lama: paketLama, dto } of paket) {
        if (!paketLama) continue;
        const tahun = [...dto.alokasi!, ...paketLama.alokasi].map((a) => a.tahun);
        await tx.paket.update({
          where: { id: paketLama.id },
          data: { roId: null, tahunMulai: Math.min(...tahun), tahunSelesai: Math.max(...tahun) },
        });
      }
      for (const { itemId, ...isi } of isian.flatMap(barisIsian))
        await tx.proyekFormValue.upsert({
          where: { proyekId_itemId: { proyekId: lama.id, itemId } },
          create: { ...isi, itemId, proyekId: lama.id },
          update: isi,
        });
      await selaraskanPeriode(tx, lama.id);
    }
    return semua.map((r) => ({
      proyekId: r.id,
      kodeProyek: r.kode,
      namaProyek: r.lama?.projectName ?? r.awal.namaProyek,
      aksi: r.lama ? 'ditambah' : 'baru',
      paketBaru: r.paketBaru.length,
      alokasiBaru: r.paket.reduce((s, x) => s + x.baris.length, 0),
    }));
  }

  /** Komponen dan indikator RO yang belum ada di Master Data, dibuat bersama
   * proyek pertama yang memakainya. */
  private async simpanMasterBaru(tx: Prisma.TransactionClient, alokasi: PaketAlokasiDto[], baru: MasterBaru) {
    const dipakai = new Set(alokasi.flatMap((a) => [a.komponenId, a.indikatorRoId]));
    const komponen = baru.komponen.filter((k) => dipakai.has(k.id));
    const indikator = baru.indikator.filter((i) => dipakai.has(i.id));
    if (komponen.length) await tx.komponen.createMany({ data: komponen, skipDuplicates: true });
    for (const { satuan, ...i } of indikator) {
      if (await tx.indikatorRO.count({ where: { id: i.id } })) continue;
      const milik = satuan && (await tx.satuan.upsert({ where: { name: satuan }, update: {}, create: { name: satuan } }));
      await tx.indikatorRO.create({
        data: { ...i, satuanList: milik ? { create: { satuanId: milik.id } } : undefined },
      });
    }
  }
}

import { Prisma } from '@prisma/client';
import { teksBaris } from '../common/daftar-isian';
import { pilihanTambahan, storedValue } from '../common/form-value-rows';
import { namaMaster } from '../common/nama-master';
import { KEY_PAKET, KEY_TAGGING, labelTagging, pilihanPaket } from '../paket/tagging';
import { LABEL_STATUS } from './alur-status';
import { KonfigIndikator, teksIndikator } from './indikator';

/**
 * Riwayat proyek (docs-planning/flowchart-riwayat-proyek.pdf): potret seluruh
 * isi proyek jadi baris berlabel, lalu bandingkan sebelum/sesudah tiap simpan.
 * Label kolom diambil dari form kegiatan proyek (Master Data › Form Proyek).
 */
type Db = Prisma.TransactionClient;
export interface BarisPotret {
  bagian: string;
  kolom: string;
  nilai: string;
}
export type Potret = Map<string, BarisPotret>;
export interface Perubahan {
  key: string;
  bagian: string;
  kolom: string;
  sebelum: string | null;
  sesudah: string | null;
}

const SUMBER = ['rm', 'rmp', 'pln', 'sbsn', 'kpbu'] as const;
const rp = (v: unknown) => `Rp ${Number(v ?? 0).toLocaleString('id-ID')}`;
const angka = (v: unknown) => Number(v).toLocaleString('id-ID', { maximumFractionDigits: 4 });
const yaTidak = (v: unknown) => (v ? 'Ya' : 'Tidak');
/** "-6.20000, 106.80000", "Garis, 14 titik", atau kosong. */
const koordinat = (p: any) => {
  if (Array.isArray(p.coordinates) && p.coordinates.length)
    return `${p.tipeKoordinat === 'GARIS' ? 'Garis' : 'Area'}, ${p.coordinates.length} titik`;
  return p.latitude == null ? null : `${Number(p.latitude).toFixed(5)}, ${Number(p.longitude).toFixed(5)}`;
};
const namaRo = (r: any) => r && `${r.kro.code}.${r.code} ${r.name}`;

/** Kolom bawaan proyek: [key form, label cadangan, tab cadangan, nilai]. */
type Bawaan = [string, string, string, (p: any) => unknown];
const BAWAAN: Bawaan[] = [
  ['periodeId', 'Periode', 'Identitas Proyek', (p) => p.periode?.label],
  ['projectName', 'Nama proyek', 'Identitas Proyek', (p) => p.projectName],
  ['balaiId', 'Unit kerja / balai', 'Identitas Proyek', (p) => p.balai?.name],
  ['wilayahSungaiId', 'Wilayah sungai', 'Identitas Proyek', (p) => p.wilayahSungai?.name],
  ['sumberUsulanProyek', 'Sumber usulan proyek', 'Dasar Pelaksanaan', (p) => p.sumberUsulanProyek],
  ['sumberUsulanLainnya', 'Sumber usulan lainnya', 'Dasar Pelaksanaan', (p) => p.sumberUsulanLainnya],
  ['justifikasiProyek', 'Justifikasi proyek', 'Dasar Pelaksanaan', (p) => p.justifikasiProyek],
  [
    'provinceId',
    'Wilayah administratif',
    'Visual dan Pelaporan',
    (p) => [p.provinceName, p.cityName, p.districtName, p.villageName].filter(Boolean).join(' › '),
  ],
  ['latitude', 'Koordinat', 'Visual dan Pelaporan', koordinat],
  ['kewenangan', 'Kewenangan', 'Riwayat Pekerjaan dan Kesiapan Pekerjaan', (p) => ({ PUSAT: 'Pusat', DAERAH: 'Daerah' })[p.kewenangan as string] ?? p.kewenangan],
  ['kebutuhanTanah', 'Kebutuhan tanah', 'Riwayat Pekerjaan dan Kesiapan Pekerjaan', (p) => (p.kebutuhanTanah ? 'Ada' : 'Tidak ada')],
  ['satkerBolehUbahPaket', 'Satker boleh membuat dan mengubah paket', 'Pemaketan', (p) => yaTidak(p.satkerBolehUbahPaket)],
  ['catatanPembina', 'Catatan pembina', 'Evaluasi Proyek', (p) => p.catatanPembina],
  ['catatanSspsda', 'Catatan SSPSDA', 'Evaluasi Proyek', (p) => p.catatanSspsda],
];

const teks = (v: unknown): string => {
  if (v == null || v === '' || v === false) return '';
  if (v instanceof Date) return v.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  return String(v);
};

/** Potret seluruh isi proyek. Proyek tidak ada = potret kosong. */
export async function potretProyek(db: Db, proyekId: string): Promise<Potret> {
  const hasil: Potret = new Map();
  const p: any = await db.proyek.findUnique({
    where: { id: proyekId },
    include: {
      balai: true,
      periode: true,
      wilayahSungai: true,
      dokumenPendukung: true,
      formValues: { include: { item: true, option: true } },
      paket: {
        where: { deletedAt: null },
        include: {
          ro: { include: { kro: true } },
          satker: true,
          kategori: true,
          indikatorRo: { include: { indikatorRo: true }, orderBy: { order: 'asc' } },
          formValues: { include: { item: true, option: true } },
          alokasi: {
            include: { komponen: true, ro: { include: { kro: true, satuan: true } }, indikatorRo: true },
            orderBy: { tahun: 'asc' },
          },
        },
      },
    },
  });
  if (!p) return hasil;

  // Label & tab tiap kolom dari form kegiatan proyek.
  const tab = new Map<string, { label: string; tab: string; options: Map<string, string> }>();
  if (p.kegiatanId) {
    const template = await db.formTemplate.findUnique({
      where: { kegiatanId: p.kegiatanId },
      include: { tabs: { include: { sections: { include: { items: { include: { options: true } } } } } } },
    });
    for (const t of template?.tabs ?? [])
      for (const s of t.sections)
        for (const i of s.items)
          tab.set(i.key, { label: i.label, tab: t.label, options: new Map(i.options.map((o) => [o.value, o.label])) });
  }
  // Pilihan yang ditambah sendiri di proyek ini.
  for (const fv of p.formValues)
    for (const o of pilihanTambahan(fv.rincian, fv.item.konfig)) tab.get(fv.item.key)?.options.set(o.value, o.label);
  // Isian yang pilihannya dari master menyimpan id-nya.
  const master = await namaMaster(
    db,
    [p, ...p.paket].flatMap((x: any) =>
      x.formValues
        .filter((fv: any) => fv.item.optionSource)
        .flatMap((fv: any) => [storedValue(fv)].flat())
        .filter((v: unknown) => typeof v === 'string'),
    ),
  );
  const isi = (key: string, bagian: string, kolom: string, nilai: unknown) => {
    const t = teks(nilai);
    if (t) hasil.set(key, { bagian, kolom, nilai: t });
  };

  for (const [key, label, tabCadangan, nilai] of BAWAAN) {
    const t = tab.get(key);
    isi(`f:${key}`, t?.tab ?? tabCadangan, t?.label ?? label, nilai(p));
  }
  hasil.set('status', { bagian: 'Status', kolom: 'Status proyek', nilai: LABEL_STATUS[p.status as keyof typeof LABEL_STATUS] });

  // Isian kolom tambahan admin (proyek & paket).
  const nilaiIsian = (fv: any) => {
    const v = storedValue(fv);
    if (fv.item.fieldType === 'INDIKATOR') return teksIndikator(fv.item.indikator as KonfigIndikator | null, v);
    if (fv.item.fieldType === 'DAFTAR')
      return (v as string[]).map((id) => teksBaris(fv.item.konfig, fv.rincian?.[id])).join('; ');
    const opsi = tab.get(fv.item.key)?.options;
    const nama = (x: string) => master.get(x) ?? opsi?.get(x) ?? x;
    if (Array.isArray(v))
      return v
        .map((x) => {
          const ket = fv.rincian?.[x]?.ket;
          return `${nama(String(x))}${ket ? ` (${ket})` : ''}`;
        })
        .join(', ');
    if (typeof v === 'boolean') return yaTidak(v);
    if (fv.option?.label) return fv.option.label;
    if (typeof v === 'string') return nama(v);
    if (typeof v === 'number') return angka(v);
    return v;
  };
  for (const fv of p.formValues) {
    const t = tab.get(fv.item.key);
    isi(`fv:${fv.item.key}`, t?.tab ?? 'Kolom tambahan', t?.label ?? fv.item.label, nilaiIsian(fv));
  }

  // Dokumen (per berkas; kolom = label kolom upload).
  const itemDokumen = await db.formItem.findMany({
    where: { id: { in: p.dokumenPendukung.map((d: any) => d.formItemId).filter(Boolean) } },
    select: { id: true, key: true, label: true },
  });
  for (const d of p.dokumenPendukung) {
    const item = itemDokumen.find((i) => i.id === d.formItemId);
    // Dokumen milik satu pilihan centang, mis. "Sumber Usulan Proyek › Direktif Menteri PU".
    const pilihan = item && d.barisId && tab.get(item.key)?.options.get(d.barisId);
    isi(
      `dok:${d.id}`,
      'Dokumen',
      item ? [item.label, pilihan].filter(Boolean).join(' › ') : 'Dokumen pendukung',
      d.fileName,
    );
  }

  // Kode tagging paket -> label (mis. "PKPN · Giant Sea Wall").
  const kodeTagging = (fv: any): string[] =>
    KEY_TAGGING.includes(fv.item.key) ? ([storedValue(fv) ?? []].flat() as string[]) : [];
  const labelTag = await labelTagging(
    db,
    p.paket.flatMap((k: any) => k.formValues.flatMap(kodeTagging)),
    [
      ...[...tab].map(([key, t]) => ({
        key,
        label: t.label,
        options: [...t.options].map(([value, label]) => ({ value, label })),
      })),
      { key: KEY_PAKET, label: 'Paket', options: pilihanPaket(p.paket) },
    ],
  );

  // Paket, alokasi per tahun, realisasi.
  for (const k of p.paket) {
    const n = k.name || 'Paket';
    const pk = (sub: string) => `pk:${k.id}:${sub}`;
    isi(pk('nama'), 'Paket', `${n} › Nama paket`, k.name);
    isi(pk('satker'), 'Paket', `${n} › Satker`, k.satker?.name);
    isi(pk('kategori'), 'Paket', `${n} › Kategori paket`, k.kategori?.name);
    // Paket lama yang belum punya tahun; selebihnya RO dicatat per tahun.
    isi(pk('ro'), 'Paket', `${n} › RO`, namaRo(k.ro));
    isi(pk('iro'), 'Paket', `${n} › Indikator RO`, k.indikatorRo[0]?.indikatorRo.nama);
    isi(
      pk('tahun'),
      'Paket',
      `${n} › Tahun pelaksanaan`,
      k.alokasi.filter((a: any) => a.status === 'RENCANA').map((a: any) => a.tahun).join(', '),
    );
    isi(
      pk('lokasi'),
      'Paket',
      `${n} › Lokasi paket`,
      [koordinat(k), k.villageName, k.districtName, k.cityName, k.provinceName].filter(Boolean).join(', '),
    );
    for (const fv of k.formValues)
      isi(
        pk(`fv:${fv.item.key}`),
        'Paket',
        `${n} › ${fv.item.label}`,
        KEY_TAGGING.includes(fv.item.key)
          ? kodeTagging(fv).map((x) => labelTag.get(x)).join(', ')
          : nilaiIsian(fv),
      );
    for (const a of k.alokasi) {
      const real = a.status === 'REALISASI';
      const bagian = real ? 'Realisasi' : 'Alokasi';
      const awal = `${n} › ${a.tahun}${real ? ' › Realisasi' : ''}`;
      const kunci = `${k.id}:${a.tahun}:${a.status}`;
      const volume = (v: unknown, satuan?: string | null) => v != null && `${angka(v)} ${satuan ?? ''}`.trim();
      if (!real) {
        isi(`al:${kunci}:rincian`, bagian, `${awal} › RO`, namaRo(a.ro));
        isi(`al:${kunci}:indikator`, bagian, `${awal} › Indikator RO`, a.indikatorRo?.nama);
        isi(`al:${kunci}:komp`, bagian, `${awal} › Komponen`, a.komponen && `${a.komponen.code} ${a.komponen.name}`);
        isi(`al:${kunci}:ro`, bagian, `${awal} › Volume RO`, volume(a.outputTarget, a.ro?.satuan?.name));
        isi(`al:${kunci}:iro`, bagian, `${awal} › Volume indikator`, volume(a.outcomeTarget, a.satuanIro));
      }
      for (const s of SUMBER)
        if (Number(a[s]) > 0) isi(`al:${kunci}:${s}`, bagian, `${awal} › ${s.toUpperCase()}`, rp(a[s]));
    }
  }
  return hasil;
}

/** Baris yang berbeda antara dua potret. */
export function bandingkan(sebelum: Potret, sesudah: Potret): Perubahan[] {
  const keys = new Set([...sebelum.keys(), ...sesudah.keys()]);
  const out: Perubahan[] = [];
  for (const key of keys) {
    const a = sebelum.get(key);
    const b = sesudah.get(key);
    if (a?.nilai === b?.nilai) continue;
    const ref = b ?? a!;
    out.push({ key, bagian: ref.bagian, kolom: ref.kolom, sebelum: a?.nilai ?? null, sesudah: b?.nilai ?? null });
  }
  return out;
}

/**
 * Catat 1 entri riwayat: bandingkan potret `sebelum` dengan isi sekarang.
 * Tanpa perubahan & tanpa `selaluCatat` = tidak dicatat. Gagal mencatat tidak
 * boleh menggagalkan simpanan aslinya.
 */
export async function catatRiwayat(
  db: Db,
  opsi: { proyekId: string; userId?: string; aksi: string; sebelum?: Potret; catatan?: string | null; selaluCatat?: boolean },
) {
  try {
    const perubahan = opsi.sebelum ? bandingkan(opsi.sebelum, await potretProyek(db, opsi.proyekId)) : [];
    if (!perubahan.length && !opsi.selaluCatat) return;
    await db.riwayatProyek.create({
      data: {
        proyekId: opsi.proyekId,
        userId: opsi.userId ?? null,
        aksi: opsi.aksi,
        catatan: opsi.catatan?.trim() || null,
        perubahan: perubahan as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (e) {
    console.error('Gagal mencatat riwayat proyek', opsi.proyekId, e);
  }
}

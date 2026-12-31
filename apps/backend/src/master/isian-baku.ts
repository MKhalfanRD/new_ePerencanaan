import { FormFieldType, Prisma } from '@prisma/client';
import { sisip } from './terapkan';

/**
 * Isian bawaan tab Pemaketan, Evaluasi, dan Visual dan Pelaporan: bentuknya
 * khusus, jadi tidak bisa dibuat atau dihapus dari kanvas, cuma diganti nama,
 * diurutkan, dipindah bagian, disembunyikan. Kalau belum ada di template
 * (template lama / baru disalin), dibuat otomatis saat template dimuat
 * (pastikanIsianBaku).
 */
type Baku = [key: string, label: string, fieldType: FormFieldType, extra?: object];

const angka = (key: string, label: string, extra: object = {}): Baku => [
  key,
  label,
  'NUMBER',
  { width: 'SIXTH', ...extra },
];
/** Bagian yang diulang untuk tiap tahun paket; isinya tetap. */
const BAGIAN_TAHUN = 'tahun-paket';
const BAGIAN: { tab: string; key: string; label: string; perPaket?: boolean; items: Baku[] }[] = [
  {
    tab: 'pemaketan',
    key: 'paket-proyek',
    label: 'Paket',
    items: [
      // Saklar izin satker di atas daftarnya: menentukan satker boleh mengubah paket.
      ['satkerBolehUbahPaket', 'Satker boleh membuat dan mengubah paket', 'CHECKBOX', { width: 'FULL' }],
      ['daftarPaket', 'Daftar paket', 'TEXT', { width: 'FULL' }],
    ],
  },
  {
    tab: 'pemaketan',
    key: 'data-paket',
    label: '1. Usulan paket',
    perPaket: true,
    items: [
      ['paketName', 'Nama Paket', 'TEXT', { width: 'HALF', required: true }],
      ['paketSatker', 'Satker', 'DROPDOWN', { width: 'HALF' }],
      ['paketKategori', 'Kategori Paket', 'DROPDOWN', { width: 'HALF', required: true, optionSource: 'kategoriProyek' }],
      ['paketLokasi', 'Lokasi Paket', 'TEXT', { width: 'HALF' }],
      ['paketLokasiRo', 'Lokasi RO', 'CHECKBOX', { isActive: false }],
    ],
  },
  {
    tab: 'pemaketan',
    key: BAGIAN_TAHUN,
    label: '2. Informasi pelaksanaan tahunan',
    perPaket: true,
    items: [
      ['paketRo', 'RO', 'DROPDOWN', { width: 'FULL', required: true }],
      ['paketIndikatorRo', 'Indikator RO', 'DROPDOWN', { width: 'HALF' }],
      ['paketKomponen', 'Komponen', 'DROPDOWN', { width: 'HALF', required: true }],
      angka('paketVolumeRo', 'Vol RO'),
      angka('paketVolumeIro', 'Vol indikator'),
      angka('paketRm', 'RM'),
      angka('paketRmp', 'RMP'),
      angka('paketPln', 'PLN'),
      angka('paketSbsn', 'SBSN'),
      // Tetap tampil di paket yang KPBU-nya sudah terisi.
      angka('paketKpbu', 'KPBU', { isActive: false }),
    ],
  },
  {
    // Pilihannya isian proyek, bukan master (lihat paket/tagging.ts).
    tab: 'pemaketan',
    key: 'tagging-paket',
    label: 'Tagging paket',
    perPaket: true,
    items: [
      ['paketTagMasalah', 'Pokok Permasalahan', 'CHECKBOX', { width: 'HALF' }],
      ['paketTagDasar', 'Dasar Pelaksanaan', 'CHECKBOX', { width: 'HALF' }],
      ['paketTagDokumen', 'Dokumen Teknis', 'CHECKBOX', { width: 'HALF' }],
      ['paketTagTematik', 'Tematik', 'CHECKBOX', { width: 'HALF' }],
    ],
  },
  {
    tab: 'evaluasi',
    key: 'catatan',
    label: 'Evaluasi',
    items: [
      ['skorEvaluasi', 'Skor evaluasi', 'TEXT', { width: 'FULL' }],
      ['catatanPembina', 'Catatan dan persetujuan Pembina', 'FIELDBOX'],
      ['catatanSspsda', 'Catatan dan persetujuan SSPSDA', 'FIELDBOX'],
    ],
  },
  // Tiap bagian tab ini jadi satu tombol pilihan di form.
  {
    tab: 'lokasi',
    key: 'summary',
    label: 'Summary',
    items: [['ringkasanProyek', 'Ringkasan proyek', 'TEXT', { width: 'FULL' }]],
  },
  {
    tab: 'lokasi',
    key: 'lokasi',
    label: 'Lokasi',
    items: [['petaPaket', 'Peta lokasi paket', 'TEXT', { width: 'FULL' }]],
  },
  {
    tab: 'lokasi',
    key: 'pivot-data',
    label: 'Pivot Data',
    items: [['pivotData', 'Pivot data', 'TEXT', { width: 'FULL' }]],
  },
  {
    tab: 'lokasi',
    key: 'download-data',
    label: 'Download data',
    items: [['unduhData', 'Unduh data proyek', 'TEXT', { width: 'FULL' }]],
  },
  {
    tab: 'lokasi',
    key: 'dokumen',
    label: 'Dokumen pendukung',
    items: [['dokumenPendukung', 'Dokumen pendukung', 'UPLOAD']],
  },
];
const kunci = (pilih: (b: (typeof BAGIAN)[number]) => boolean) =>
  new Set(BAGIAN.filter(pilih).flatMap((b) => b.items.map(([k]) => k)));
export const KEY_BAKU = kunci(() => true);
/** Key inti Pemaketan per paket (tidak boleh pindah ke bagian per proyek). */
export const KEY_PER_PAKET = kunci((b) => !!b.perPaket);
export const KEY_PROYEK_PEMAKETAN = kunci((b) => b.tab === 'pemaketan' && !b.perPaket);
/** Yang diisi per tahun: tetap di bagiannya, dan bagian itu hanya untuk ini. */
export const KEY_PER_TAHUN = kunci((b) => b.key === BAGIAN_TAHUN);
export const bagianPerTahun = (s: { key: string; tab: { key: string } }) =>
  s.key === BAGIAN_TAHUN && s.tab.key === 'pemaketan';

/** Lengkapi isian bawaan 1 template. true = ada yang dibuat. */
export async function pastikanIsianBaku(
  tx: Prisma.TransactionClient,
  templateId: string,
): Promise<boolean> {
  const baca = async () => {
    const tabs = await tx.formTab.findMany({
      where: { templateId },
      include: { sections: { include: { items: true }, orderBy: [{ order: 'asc' }, { id: 'asc' }] } },
    });
    // Isian selain Pemaketan boleh dipindah ke tab lain.
    const ada = new Set(tabs.flatMap((t) => t.sections.flatMap((s) => s.items.map((i) => i.key))));
    return BAGIAN.flatMap((b) => {
      const tab = tabs.find((t) => t.key === b.tab);
      const baru = b.items.filter(([k]) => !ada.has(k));
      return tab && baru.length ? [{ ...b, tab, baru }] : [];
    });
  };
  if (!(await baca()).length) return false;
  // Form yang dibuka bersamaan: yang belakangan menunggu, lalu memakai yang sudah dibuat.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'form:' + templateId}))`;
  const kurang = await baca();

  for (const tab of new Set(kurang.map((b) => b.tab))) {
    let urutan = tab.sections.map((s) => s.id);
    const idBagian = new Map(tab.sections.map((s) => [s.key, s.id]));
    const setab = BAGIAN.filter((b) => b.tab === tab.key);
    for (const { key, label, perPaket, items: baku, baru } of kurang.filter((b) => b.tab === tab)) {
      let sectionId = idBagian.get(key);
      if (!sectionId) {
        sectionId = (await tx.formSection.create({ data: { tabId: tab.id, key, label, perPaket } })).id;
        idBagian.set(key, sectionId);
        const sebelumnya = setab.slice(0, setab.findIndex((x) => x.key === key));
        urutan = sisip(urutan, sebelumnya.map((x) => idBagian.get(x.key)), [sectionId]);
      }
      await tx.formItem.createMany({
        data: baru.map(([k, nama, fieldType, extra]) => ({ sectionId, key: k, label: nama, fieldType, ...extra })),
      });
      // Isian bawaan urut sesuai format; isian lain di belakangnya.
      const items = await tx.formItem.findMany({
        where: { sectionId },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
      });
      const posisi = (k: string) => baku.findIndex(([x]) => x === k) + 1 || Infinity;
      items.sort((x, y) => posisi(x.key) - posisi(y.key) || 0);
      for (const [order, it] of items.entries())
        await tx.formItem.update({ where: { id: it.id }, data: { order } });
    }
    for (const [order, id] of urutan.entries())
      await tx.formSection.update({ where: { id }, data: { order } });
  }
  return true;
}

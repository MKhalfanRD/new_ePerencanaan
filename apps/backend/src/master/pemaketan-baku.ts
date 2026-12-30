import { FormFieldType, Prisma } from '@prisma/client';

/**
 * Field inti tab Pemaketan (format paket baru). Tidak bisa dihapus dari
 * kanvas — cuma diganti nama, diurutkan, dipindah bagian, disembunyikan.
 * Kalau belum ada di template (template lama / baru disalin), dibuat
 * otomatis saat template dimuat (pastikanPemaketan).
 */
type Baku = [key: string, label: string, fieldType: FormFieldType, extra?: object];

const SALDO: Baku[] = [
  // Saklar izin satker paling atas: menentukan satker boleh mengisi saldo,
  // paket.
  ['satkerBolehUbahPaket', 'Satker boleh membuat & mengubah paket', 'CHECKBOX'],
  ['saldoVolumeRo', 'Saldo volume RO', 'NUMBER'],
  ['saldoVolumeIro', 'Saldo volume IRO', 'NUMBER'],
];
const PAKET_PROYEK: Baku[] = [
  ['daftarPaket', 'Daftar paket', 'TEXT', { width: 'FULL' }],
];
// Komponen, volume RO/IRO & sumber dana diisi per tahun di "Rincian per tahun".
const PER_PAKET: Baku[] = [
  ['paketSatker', 'Satker', 'DROPDOWN'],
  ['paketName', 'Nama paket', 'TEXT'],
  ['paketKategori', 'Kategori paket', 'DROPDOWN', { optionSource: 'kategoriProyek', required: true, width: 'FULL' }],
  ['paketRo', 'KRO / RO', 'DROPDOWN', { width: 'FULL' }],
  ['paketIndikatorRo', 'Indikator RO', 'DROPDOWN', { width: 'FULL' }],
  ['paketTahun', 'Tahun pelaksanaan', 'NUMBER'],
  ['paketAlokasi', 'Rincian per tahun', 'NUMBER', { width: 'FULL' }],
  ['paketLokasiRo', 'Lokasi RO', 'CHECKBOX'],
  ['paketLokasi', 'Lokasi paket', 'TEXT', { width: 'FULL' }],
];
// Tagging paket: pilihannya isian proyek, bukan master (lihat paket/tagging.ts).
const TAGGING: Baku[] = [
  ['paketTagMasalah', 'Pokok permasalahan', 'CHECKBOX', { width: 'FULL' }],
  ['paketTagDokumen', 'Dokumen teknis', 'CHECKBOX', { width: 'FULL' }],
  ['paketTagDasar', 'Dasar pelaksanaan', 'CHECKBOX', { width: 'FULL' }],
  ['paketTagTematik', 'Tematik', 'CHECKBOX', { width: 'FULL' }],
];

type TabPemaketan = Prisma.FormTabGetPayload<{
  include: { sections: { include: { items: true } } };
}>;

/** Lengkapi field inti Pemaketan 1 template. true = ada yang dibuat/dipindah. */
export async function pastikanPemaketan(
  tx: Prisma.TransactionClient,
  templateId: string,
): Promise<boolean> {
  const tab: TabPemaketan | null = await tx.formTab.findFirst({
    where: { templateId, key: 'pemaketan' },
    include: { sections: { include: { items: true }, orderBy: { order: 'asc' } } },
  });
  if (!tab) return false;
  const adaDiTab = new Set(tab.sections.flatMap((s) => s.items.map((i) => i.key)));
  const kurang = (daftar: Baku[]) => daftar.filter(([k]) => !adaDiTab.has(k));
  const kurangSaldo = kurang(SALDO);
  const kurangProyek = kurang(PAKET_PROYEK);
  const kurangPaket = kurang(PER_PAKET);
  const kurangTagging = kurang(TAGGING);
  if (!kurangSaldo.length && !kurangProyek.length && !kurangPaket.length && !kurangTagging.length)
    return false;

  const urutanLama = tab.sections.map((s) => s.id);
  const bagian = async (key: string, label: string, perPaket: boolean, sendiri = false) =>
    tab.sections.find((s) => s.key === key) ??
    (perPaket && !sendiri ? tab.sections.find((s) => s.perPaket) : undefined) ??
    (await tx.formSection.create({
      data: { tabId: tab.id, key, label, perPaket },
      include: { items: true },
    }));

  const isi = async (sectionId: string, daftar: Baku[], semua: Baku[]) => {
    for (const [key, label, fieldType, extra] of daftar) {
      await tx.formItem.create({
        data: { sectionId, key, label, fieldType, required: key === 'paketName', ...extra },
      });
    }
    // Field inti urut sesuai format; field lain di belakangnya.
    const items = await tx.formItem.findMany({
      where: { sectionId },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    });
    const posisi = (k: string) => {
      const i = semua.findIndex(([x]) => x === k);
      return i < 0 ? semua.length : i;
    };
    const urut = [...items].sort((a, b) => posisi(a.key) - posisi(b.key));
    for (const [order, it] of urut.entries())
      await tx.formItem.update({ where: { id: it.id }, data: { order } });
  };

  const baru: string[] = [];
  const baruPaket: string[] = [];
  if (kurangSaldo.length) {
    const s = await bagian('saldo-proyek', 'Saldo', false);
    baru.push(s.id);
    await isi(s.id, kurangSaldo, SALDO);
  }
  if (kurangProyek.length) {
    const s = await bagian('paket-proyek', 'Paket', false);
    baru.push(s.id);
    await isi(s.id, kurangProyek, PAKET_PROYEK);
  }
  if (kurangPaket.length) {
    const s = await bagian('data-paket', 'Data paket', true);
    baruPaket.push(s.id);
    await isi(s.id, kurangPaket, PER_PAKET);
  }
  if (kurangTagging.length) {
    const s = await bagian('tagging-paket', 'Tagging paket', true, true);
    baruPaket.push(s.id);
    await isi(s.id, kurangTagging, TAGGING);
  }
  // Bagian baru sekali-per-proyek di atas, lalu yang sudah ada, lalu bagian
  // baru per paket.
  const urutan = [
    ...new Set([...baru.filter((id) => !urutanLama.includes(id)), ...urutanLama, ...baruPaket]),
  ];
  for (const [order, id] of urutan.entries())
    await tx.formSection.update({ where: { id }, data: { order } });
  return true;
}

/** Key inti Pemaketan per paket (tidak boleh pindah ke bagian per proyek). */
export const KEY_PER_PAKET = new Set([...PER_PAKET, ...TAGGING].map(([k]) => k));
export const KEY_PROYEK_PEMAKETAN = new Set([...SALDO, ...PAKET_PROYEK].map(([k]) => k));

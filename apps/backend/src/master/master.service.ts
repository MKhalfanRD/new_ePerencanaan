import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BASE_ROLES } from '../auth/role';

import { kolomDaftar, rapikanKolom } from '../common/daftar-isian';
import type { Rincian } from '../common/form-value-rows';
import { JENIS_TAGGING, KEY_TAGGING } from '../paket/tagging';
import { nilaiKondisi, pecahSatuan, SKALA_RP } from '../proyek/form-skor';
import {
  bagianPerTahun,
  KEY_BAKU,
  KEY_PER_PAKET,
  KEY_PER_TAHUN,
  KEY_PROYEK_PEMAKETAN,
  pastikanIsianBaku,
} from './isian-baku';
import {
  asalTerapkan,
  kunciUnik,
  rencanaTerapkan,
  ringkasTerapkan,
  terapkanKe,
  type JenisTerapkan,
} from './terapkan';

/** Kolom & relasi tabel Proyek: key isian bawaan, tidak boleh dipakai isian buatan admin. */
const KOLOM_PROYEK = new Set(
  Prisma.dmmf.datamodel.models.find((x) => x.name === 'Proyek')!.fields.map((f) => f.name),
);
/** Isian bawaan tidak bisa dibuat ulang dari kanvas, jadi hanya bisa disembunyikan. */
export const isianBawaan = (key: string) => KOLOM_PROYEK.has(key) || KEY_BAKU.has(key);
const AWALAN_TAB_ADMIN = 'tab-';
const BAGIAN_TAHUN_TETAP =
  'Bagian ini diulang untuk tiap tahun paket, jadi isian lain ditambahkan di bagian lain';
/** Kolom JSON: null = dikosongkan (Prisma menolak null polos). */
const jsonAtauKosong = (v: any) => (v === null ? Prisma.DbNull : v);
const jsonKolom = (kolom: ReturnType<typeof rapikanKolom>) =>
  ({ kolom }) as unknown as Prisma.InputJsonObject;

/** Isian (dan pilihan) yang ikut hilang kalau sesuatu di form dihapus. */
type Dampak = [
  item: Prisma.FormItemWhereInput,
  pilihan?: (Prisma.ProyekFormValueWhereInput & Prisma.PaketFormValueWhereInput)[],
];

export interface KategoriPaketInput {
  kegiatanId?: string;
  name?: string;
  jenis?: string;
  raro?: number | null;
  rairo?: number | null;
  rroiro?: number | null;
  raroSatuan?: string | null;
  rairoSatuan?: string | null;
  rroiroSatuan?: string | null;
  dokumenTeknis?: boolean;
}
/** Isian baru di dua tab ini langsung jadi pilihan tagging paket. */
const TAGGING_TAB: Record<string, string> = { dasar: 'paketTagDasar', tematik: 'paketTagTematik' };

@Injectable()
export class MasterService {
  constructor(private prisma: PrismaService) {}

  /**
   * Hapus banyak baris sekaligus by id. Dipakai fitur "pilih pakai checkbox
   * lalu Hapus" di halaman master. Prisma tetap menolak baris yang masih
   * dirujuk FK — errornya diteruskan ke klien apa adanya.
   */
  private async bulkDelete(
    model: { deleteMany: (args: any) => Promise<{ count: number }> },
    ids: (string | number)[],
    label: string,
  ) {
    const result = await model.deleteMany({ where: { id: { in: ids } } });
    return {
      message: `${result.count} ${label} berhasil dihapus`,
      count: result.count,
    };
  }

  bulkDeleteBalai(ids: (string | number)[]) {
    return this.bulkDelete(this.prisma.balai, ids.map(Number), 'Balai');
  }
  bulkDeleteWilayahSungai(ids: string[]) {
    return this.bulkDelete(this.prisma.wilayahSungai, ids, 'Wilayah Sungai');
  }
  bulkDeleteIndikatorRO(ids: string[]) {
    return this.bulkDelete(this.prisma.indikatorRO, ids, 'Indikator RO');
  }
  bulkDeleteProgram(ids: string[]) {
    return this.bulkDelete(this.prisma.program, ids, 'Program');
  }
  async bulkDeleteRole(ids: string[]) {
    // Per-id: deleteRole() punya pengaman (role sistem / masih dipakai user).
    let count = 0;
    for (const id of ids) {
      await this.deleteRole(id);
      count++;
    }
    return { message: `${count} role berhasil dihapus`, count };
  }

  // ========== READ ==========
  getBalai() {
    return this.prisma.balai.findMany({
      include: { kegiatan: { select: { id: true, code: true, name: true } } },
      // Semua data berkode diurutkan dari kode/nomor terkecil.
      orderBy: { id: 'asc' },
    });
  }
  getPeriodes() {
    return this.prisma.periode.findMany({ orderBy: { startYear: 'desc' } });
  }
  getPrograms() {
    return this.prisma.program.findMany({ orderBy: { code: 'asc' } });
  }
  getKegiatan() {
    return this.prisma.kegiatan.findMany({
      include: {
        program: true,
      },
      orderBy: { code: 'asc' },
    });
  }
  getKRO() {
    return this.prisma.kRO.findMany({
      include: { kegiatan: { include: { program: true } } },
      // id = kode berjenjang "7691.CBR" -> urut per kegiatan lalu kode KRO.
      orderBy: { id: 'asc' },
    });
  }
  getRO() {
    return this.prisma.rO.findMany({
      include: {
        // Satuannya terisi sendiri di paket saat indikatornya dipilih.
        indikatorRO: {
          include: { satuanList: { include: { satuan: true }, orderBy: { satuan: { name: 'asc' } } } },
          orderBy: { nama: 'asc' },
        },
        kro: { include: { kegiatan: { include: { program: true } } } },
        satuan: true,
      },
      orderBy: { id: 'asc' },
    });
  }
  getKomponen() {
    return this.prisma.komponen.findMany({
      include: { ro: true, satuan: true },
      orderBy: [{ roId: 'asc' }, { code: 'asc' }],
    });
  }
  getIndikatorRO() {
    return this.prisma.indikatorRO.findMany({
      include: { ro: true, satuanList: { include: { satuan: true } } },
      orderBy: [{ roId: 'asc' }, { nama: 'asc' }],
    });
  }

  // ========== SATUAN (dropdown creatable) ==========
  getSatuan() {
    return this.prisma.satuan.findMany({ orderBy: { name: 'asc' } });
  }
  /** Upsert by name supaya combobox creatable idempoten (dua user ketik nama sama tidak error). */
  createSatuan(dto: { name: string }) {
    const name = dto.name?.trim();
    if (!name) throw new BadRequestException('Nama satuan wajib diisi');
    return this.prisma.satuan.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  // ========== FORM PROYEK (kanvas Master Data, per Kegiatan) ==========
  private readonly formTemplateInclude = {
    tabs: {
      orderBy: { order: 'asc' as const },
      include: {
        sections: {
          orderBy: [{ order: 'asc' as const }, { id: 'asc' as const }],
          include: {
            // id = pemecah seri supaya urutan selalu sama tiap dimuat.
            items: {
              orderBy: [{ order: 'asc' as const }, { id: 'asc' as const }],
              include: {
                options: { orderBy: [{ order: 'asc' as const }, { id: 'asc' as const }] },
              },
            },
          },
        },
      },
    },
  };

  /** Tree lengkap template 1 kegiatan. Dibuat otomatis kalau belum ada
   * supaya kanvas Master Data selalu punya sesuatu untuk diedit. Dengan
   * activeOnly=true, tab/section/item yang nonaktif dibuang — ini yang
   * dipakai form Proyek untuk merender dirinya. Opsi nonaktif tetap ikut
   * (isActive false) supaya jawaban lama yang memakainya masih terbaca. */
  async getFormTemplate(kegiatanId: string, activeOnly = false) {
    let template = await this.prisma.formTemplate.findUnique({
      where: { kegiatanId },
      include: this.formTemplateInclude,
    });
    if (!template) {
      template = await this.prisma.formTemplate.create({
        data: { kegiatanId },
        include: this.formTemplateInclude,
      });
    }
    // Isian bawaan format baru (template lama/salinan) — lihat isian-baku.ts.
    // Sekali buat, pemanggilan berikutnya langsung lewat.
    if (await this.prisma.$transaction((tx) => pastikanIsianBaku(tx, template!.id)))
      template = await this.prisma.formTemplate.findUniqueOrThrow({
        where: { kegiatanId },
        include: this.formTemplateInclude,
      });
    if (!activeOnly) return template;

    return {
      ...template,
      tabs: template.tabs
        .filter((t) => t.isActive)
        .map((t) => ({
          ...t,
          sections: t.sections
            .filter((s) => s.isActive)
            .map((s) => ({
              ...s,
              items: s.items.filter((i) => i.isActive),
            })),
        })),
    };
  }

  updateFormTemplate(kegiatanId: string, dto: any) {
    return this.prisma.formTemplate.update({
      where: { kegiatanId },
      data: { tampilSkor: dto.tampilSkor },
      select: { id: true, tampilSkor: true },
    });
  }

  /** Tab baru di urutan paling belakang. */
  async createFormTab(dto: { kegiatanId: string; label: string }) {
    const label = dto.label?.trim();
    if (!label) throw new BadRequestException('Nama tab wajib diisi');
    const template = await this.prisma.formTemplate.findUniqueOrThrow({
      where: { kegiatanId: dto.kegiatanId },
      include: { tabs: { select: { key: true, order: true } } },
    });
    const key = kunciUnik(
      AWALAN_TAB_ADMIN + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40),
      new Set(template.tabs.map((t) => t.key)),
    );
    return this.prisma.formTab.create({
      data: {
        templateId: template.id,
        key,
        label,
        order: Math.max(-1, ...template.tabs.map((t) => t.order)) + 1,
        // Langsung punya 1 bagian supaya isian pertamanya bisa ditambah.
        sections: { create: { key: 'isian', label, order: 0 } },
      },
    });
  }
  async deleteFormTab(id: string) {
    const tab = await this.prisma.formTab.findUniqueOrThrow({
      where: { id },
      include: { sections: { include: { _count: { select: { items: true } } } } },
    });
    if (!tab.key.startsWith(AWALAN_TAB_ADMIN))
      throw new BadRequestException('Tab bawaan tidak bisa dihapus, tapi bisa disembunyikan');
    if (tab.sections.some((s) => s._count.items))
      throw new BadRequestException('Tab ini masih punya isian. Pindahkan atau hapus dulu isiannya');
    await this.prisma.formTab.delete({ where: { id } });
    return { message: 'Tab dihapus' };
  }

  updateFormTab(id: string, dto: any) {
    return this.prisma.formTab.update({
      where: { id },
      data: {
        label: dto.label,
        isActive: dto.isActive,
        bobot: dto.bobot,
        order: dto.order,
        description: dto.description,
      },
    });
  }

  async createFormSection(dto: any) {
    // Bagian baru di urutan paling bawah tab-nya (lihat createFormItem).
    const ada = await this.prisma.formSection.findMany({
      where: { tabId: dto.tabId },
      select: { key: true, order: true },
    });
    return this.prisma.formSection.create({
      data: {
        tabId: dto.tabId,
        key: kunciUnik(String(dto.key).slice(0, 45), new Set(ada.map((s) => s.key))),
        label: dto.label,
        order: dto.order ?? Math.max(-1, ...ada.map((s) => s.order)) + 1,
        perPaket: dto.perPaket ?? false,
      },
    });
  }
  async updateFormSection(id: string, dto: any) {
    if (dto.perPaket !== undefined) {
      const { perPaket, items } = await this.prisma.formSection.findUniqueOrThrow({
        where: { id },
        select: { perPaket: true, items: { select: { key: true } } },
      });
      if (perPaket !== dto.perPaket && items.some((i) => isianBawaan(i.key)))
        throw new BadRequestException('Bagian ini berisi isian bawaan, jadi tempat mengisinya tetap');
      // Jawaban per proyek dan per paket disimpan terpisah.
      if (perPaket !== dto.perPaket)
        await this.cegahJawabanHilang(
          (n) =>
            `Isian di bagian ini sudah dijawab di ${n} proyek, jadi tempat mengisinya tidak bisa diganti`,
          { sectionId: id },
        );
    }
    return this.prisma.formSection.update({
      where: { id },
      data: {
        label: dto.label,
        isActive: dto.isActive,
        order: dto.order,
        conditionItemId: dto.conditionItemId,
        conditionValue: dto.conditionValue,
        perPaket: dto.perPaket,
      },
    });
  }
  /** Jawaban proyek menempel ke isiannya dan ikut terhapus bersamanya, jadi
   * yang sudah dijawab tidak boleh dihapus atau ditimpa. */
  private async cegahJawabanHilang(
    pesan: (jumlahProyek: number) => string,
    ...dampak: Dampak
  ) {
    const n = await this.jumlahJawaban(...dampak);
    if (n) throw new BadRequestException(pesan(n));
  }
  private jumlahJawaban(...[item, pilihan = []]: Dampak) {
    const formValues = { some: { OR: [{ item }, ...pilihan] } };
    return this.prisma.proyek.count({
      where: {
        OR: [
          { formValues },
          { paket: { some: { formValues } } },
          { dokumenPendukung: { some: { formItem: item } } },
        ],
      },
    });
  }
  /** Berapa proyek yang jawabannya ikut hilang kalau ini dihapus. */
  async jumlahDijawab(jenis: string, id: string) {
    const dampak: Dampak =
      jenis === 'pilihan'
        ? (await this.dampakPilihan(id)).dampak
        : jenis === 'bagian'
          ? [{ sectionId: id }]
          : [{ id: { in: [id, ...(await this.kolomTambahan(id))] } }];
    return { proyek: await this.jumlahJawaban(...dampak) };
  }
  async deleteFormSection(id: string) {
    const items = await this.prisma.formItem.findMany({
      where: { sectionId: id },
      select: { key: true, label: true },
    });
    const bawaan = items.find((i) => isianBawaan(i.key));
    if (bawaan)
      throw new BadRequestException(
        `Bagian ini berisi isian bawaan "${bawaan.label}". Pindahkan dulu ke bagian lain`,
      );
    await this.cegahJawabanHilang(
      (n) =>
        `Isian di bagian ini sudah dijawab di ${n} proyek, jadi tidak bisa dihapus. Sembunyikan saja bagiannya supaya jawabannya tetap tersimpan`,
      { sectionId: id },
    );
    await this.prisma.formSection.delete({ where: { id } });
    return { message: 'Section dihapus' };
  }

  // Key field = identitas yang dipakai isian proyek & kolom tambahan
  // (conditionItemId). Dibuat dari nama, jadi bisa kembar dalam 1 template —
  // kembar (atau sama dengan kolom tabel Proyek, mis. "status") diberi
  // akhiran acak supaya tidak tertukar.
  private async keyUnik(sectionId: string, key: string) {
    const section = await this.prisma.formSection.findUniqueOrThrow({
      where: { id: sectionId },
      select: { tab: { select: { templateId: true } } },
    });
    let hasil = key;
    while (
      KOLOM_PROYEK.has(hasil) ||
      (await this.prisma.formItem.findFirst({
        where: { key: hasil, section: { tab: { templateId: section.tab.templateId } } },
        select: { id: true },
      }))
    ) {
      hasil = `${key}-${Math.random().toString(36).slice(2, 6)}`;
    }
    return hasil;
  }

  // Kolom tambahan suatu field = item di SECTION YANG SAMA yang
  // conditionItemId-nya = key field itu (kondisi lintas section, mis.
  // Kinerja <- Kategori Paket, bukan kolom tambahan & tidak ikut terhapus).
  private async kolomTambahan(itemId: string): Promise<string[]> {
    const item = await this.prisma.formItem.findUniqueOrThrow({
      where: { id: itemId },
      select: { key: true, sectionId: true },
    });
    const anak = await this.prisma.formItem.findMany({
      where: { sectionId: item.sectionId, conditionItemId: item.key },
      select: { id: true },
    });
    const semua: string[] = [];
    for (const a of anak) semua.push(a.id, ...(await this.kolomTambahan(a.id)));
    return semua;
  }

  private tagging(nilai: unknown) {
    if (nilai && !KEY_TAGGING.includes(nilai as string))
      throw new BadRequestException('Kelompok tagging paket tidak dikenal');
    return nilai as string | null | undefined;
  }

  async createFormItem(dto: any) {
    // Field baru masuk di urutan paling bawah bagiannya (bukan 0 — nomor
    // kembar bikin urutan field "lompat" sendiri tiap dimuat ulang).
    const terakhir = await this.prisma.formItem.aggregate({
      where: { sectionId: dto.sectionId },
      _max: { order: true },
    });
    const bagian = await this.prisma.formSection.findUniqueOrThrow({
      where: { id: dto.sectionId },
      select: { key: true, tab: { select: { key: true } } },
    });
    if (bagianPerTahun(bagian)) throw new BadRequestException(BAGIAN_TAHUN_TETAP);
    return this.prisma.formItem.create({
      data: {
        sectionId: dto.sectionId,
        key: await this.keyUnik(dto.sectionId, String(dto.key).slice(0, 45)),
        label: dto.label,
        fieldType: dto.fieldType,
        order: dto.order ?? (terakhir._max.order ?? -1) + 1,
        required: dto.required ?? false,
        score: dto.score,
        bobot: dto.bobot,
        thresholdValue: dto.thresholdValue,
        conditionItemId: dto.conditionItemId,
        conditionValue: dto.conditionValue,
        width: dto.width,
        petunjuk: dto.petunjuk,
        optionSource: dto.optionSource,
        optionParentKey: dto.optionParentKey,
        tambahSendiri: dto.tambahSendiri,
        lampiran: dto.lampiran,
        rasio: dto.rasio,
        indikator: dto.indikator,
        subLabels: dto.subLabels,
        konfig: dto.fieldType === 'DAFTAR' ? jsonKolom(rapikanKolom(dto.konfig)) : undefined,
        tagging:
          this.tagging(dto.tagging) ??
          (JENIS_TAGGING.includes(dto.fieldType) ? TAGGING_TAB[bagian.tab.key] : undefined),
      },
    });
  }
  /** Pindah isian ke bagian lain (tab mana pun) beserta kolom tambahannya;
   * masuk di urutan paling bawah bagian tujuan. */
  private async pindahBagian(id: string, sectionId: string) {
    const item = await this.prisma.formItem.findUniqueOrThrow({
      where: { id },
      include: { section: { include: { tab: true } } },
    });
    if (item.sectionId === sectionId) return;
    const tujuan = await this.prisma.formSection.findUniqueOrThrow({
      where: { id: sectionId },
      include: { tab: true },
    });
    if (tujuan.tabId !== item.section.tabId) {
      if (tujuan.tab.templateId !== item.section.tab.templateId)
        throw new BadRequestException('Isian hanya bisa dipindah di form kegiatan yang sama');
      // Dihitung/ditampilkan khusus di tabnya (rasio, indikator, isian paket).
      if (
        ['RASIO', 'INDIKATOR'].includes(item.fieldType) ||
        KEY_PER_PAKET.has(item.key) ||
        KEY_PROYEK_PEMAKETAN.has(item.key) ||
        item.section.perPaket
      )
        throw new BadRequestException(`"${item.label}" hanya bisa dipindah di tab yang sama`);
      if (tujuan.perPaket)
        throw new BadRequestException('Isian proyek tidak bisa dipindah ke bagian yang diisi per paket');
    }
    if (KEY_PER_TAHUN.has(item.key))
      throw new BadRequestException(`"${item.label}" diisi untuk tiap tahun, jadi tetap di bagiannya`);
    if (bagianPerTahun(tujuan)) throw new BadRequestException(BAGIAN_TAHUN_TETAP);
    if (KEY_PER_PAKET.has(item.key) && !tujuan.perPaket)
      throw new BadRequestException('Field inti paket hanya bisa dipindah ke bagian "per paket"');
    if (KEY_PROYEK_PEMAKETAN.has(item.key) && tujuan.perPaket)
      throw new BadRequestException('Field ini diisi sekali per proyek, tidak bisa ke bagian "per paket"');
    const terakhir = await this.prisma.formItem.aggregate({
      where: { sectionId },
      _max: { order: true },
    });
    const ids = [id, ...(await this.kolomTambahan(id))];
    await this.prisma.$transaction(
      ids.map((itemId, i) =>
        this.prisma.formItem.update({
          where: { id: itemId },
          data: { sectionId, order: (terakhir._max.order ?? -1) + 1 + i },
        }),
      ),
    );
  }

  async updateFormItem(id: string, dto: any) {
    if ([dto.fieldType, dto.optionSource, dto.konfig].some((x) => x !== undefined)) {
      const lama = await this.prisma.formItem.findUniqueOrThrow({ where: { id } });
      const baru = {
        fieldType: lama.fieldType,
        optionSource: lama.optionSource,
        konfig: lama.konfig,
        ...dto,
      };
      if (baru.fieldType === 'DAFTAR' && !baru.konfig)
        throw new BadRequestException('Kolom daftarnya belum diatur');
      const teks = (t: string) => t === 'TEXT' || t === 'FIELDBOX';
      if (
        (baru.fieldType !== lama.fieldType && !(teks(baru.fieldType) && teks(lama.fieldType))) ||
        baru.optionSource !== lama.optionSource
      )
        await this.cegahJawabanHilang(
          (n) =>
            `"${lama.label}" sudah dijawab di ${n} proyek, jadi jenis dan asal pilihannya tidak bisa diganti. Sembunyikan isian ini, lalu buat isian baru`,
          { id },
        );
    }
    const konfig = dto.konfig ? await this.kolomBaru(id, dto.konfig) : jsonAtauKosong(dto.konfig);
    if (dto.conditionItemId) {
      const induk = await this.prisma.formItem.findFirst({
        where: { key: dto.conditionItemId, section: { items: { some: { id } } } },
        select: { id: true },
      });
      if (!induk || induk.id === id || (await this.kolomTambahan(id)).includes(induk.id))
        throw new BadRequestException(
          'Syarat tampil harus memakai isian lain di bagian yang sama, bukan isian lanjutannya sendiri',
        );
    }
    return this.prisma.formItem.update({
      where: { id },
      data: {
        label: dto.label,
        fieldType: dto.fieldType,
        isActive: dto.isActive,
        required: dto.required,
        order: dto.order,
        score: dto.score,
        bobot: dto.bobot,
        thresholdValue: dto.thresholdValue,
        conditionItemId: dto.conditionItemId,
        conditionValue: dto.conditionValue,
        width: dto.width,
        petunjuk: dto.petunjuk,
        optionSource: dto.optionSource,
        optionParentKey: dto.optionParentKey,
        tambahSendiri: dto.tambahSendiri,
        lampiran: dto.lampiran,
        rasio: jsonAtauKosong(dto.rasio),
        indikator: jsonAtauKosong(dto.indikator),
        subLabels: jsonAtauKosong(dto.subLabels),
        tagging: this.tagging(dto.tagging),
        konfig,
      },
    });
  }
  /** Kolom isian DAFTAR: yang sudah diisi proyek tidak boleh dihapus atau
   * diganti jenisnya, karena isinya ikut hilang. */
  private async kolomBaru(id: string, kiriman: unknown) {
    const baru = rapikanKolom(kiriman);
    const lama = await this.prisma.formItem.findUniqueOrThrow({
      where: { id },
      select: { konfig: true, values: { select: { rincian: true } } },
    });
    // ponytail: semua jawaban isian ini dibaca; pindah ke SQL kalau proyeknya puluhan ribu.
    for (const k of kolomDaftar(lama.konfig)) {
      const kini = baru.find((x) => x.key === k.key);
      if (kini && kini.jenis === k.jenis) continue;
      const n = lama.values.filter((v) =>
        Object.values((v.rincian ?? {}) as Rincian).some((b) => b.isi?.[k.key] != null),
      ).length;
      if (n)
        throw new BadRequestException(
          `Kolom "${k.label}" sudah diisi di ${n} proyek, jadi tidak bisa ${kini ? 'diganti jenisnya' : 'dihapus'}. Sembunyikan saja supaya isinya tetap tersimpan`,
        );
    }
    return jsonKolom(baru);
  }
  async deleteFormItem(id: string) {
    const item = await this.prisma.formItem.findUniqueOrThrow({ where: { id } });
    if (isianBawaan(item.key))
      throw new BadRequestException('Isian bawaan tidak bisa dihapus, tapi bisa disembunyikan');
    const ids = [id, ...(await this.kolomTambahan(id))];
    await this.cegahJawabanHilang(
      (n) =>
        `"${item.label}" sudah dijawab di ${n} proyek, jadi tidak bisa dihapus. Sembunyikan saja supaya jawabannya tetap tersimpan`,
      { id: { in: ids } },
    );
    await this.prisma.formItem.deleteMany({ where: { id: { in: ids } } });
    return { message: 'Item dihapus', deleted: ids.length };
  }

  async createFormItemOption(dto: any) {
    // Pilihan baru di urutan paling bawah (lihat createFormItem). `value` =
    // yang disimpan di jawaban, jadi tidak boleh kembar walau namanya sama
    // dengan nama lama pilihan yang sudah diganti.
    const ada = await this.prisma.formItemOption.findMany({
      where: { itemId: dto.itemId },
      select: { value: true, order: true },
    });
    return this.prisma.formItemOption.create({
      data: {
        itemId: dto.itemId,
        value: kunciUnik(dto.value, new Set(ada.map((o) => o.value))),
        label: dto.label,
        order: dto.order ?? Math.max(-1, ...ada.map((o) => o.order)) + 1,
        score: dto.score,
        bobot: dto.bobot,
      },
    });
  }
  updateFormItemOption(id: string, dto: any) {
    return this.prisma.formItemOption.update({
      where: { id },
      data: {
        value: dto.value,
        label: dto.label,
        isActive: dto.isActive,
        order: dto.order,
        score: dto.score,
        bobot: dto.bobot,
      },
    });
  }
  /** Hapus pilihan -> isian lanjutannya ikut terhapus (kalau isian itu juga
   * milik pilihan lain, pilihan ini saja yang dilepas). */
  private async dampakPilihan(id: string) {
    const opt = await this.prisma.formItemOption.findUniqueOrThrow({
      where: { id },
      select: { value: true, label: true, itemId: true, item: { select: { key: true, sectionId: true } } },
    });
    const anak = await this.prisma.formItem.findMany({
      where: { sectionId: opt.item.sectionId, conditionItemId: opt.item.key },
      select: { id: true, conditionValue: true },
    });
    const hapus: string[] = [];
    const lepas: { id: string; conditionValue: string }[] = [];
    for (const a of anak) {
      const nilai = nilaiKondisi(a.conditionValue);
      if (!nilai.includes(opt.value)) continue;
      const sisa = nilai.filter((v) => v !== opt.value);
      if (sisa.length) lepas.push({ id: a.id, conditionValue: JSON.stringify(sisa) });
      else hapus.push(a.id, ...(await this.kolomTambahan(a.id)));
    }
    const dampak: Dampak = [
      { id: { in: hapus } },
      // Pilih satu = optionId, centang = daftar nilai (JSON).
      [{ optionId: id }, { itemId: opt.itemId, valueText: { contains: JSON.stringify(opt.value) } }],
    ];
    return { label: opt.label, hapus, lepas, dampak };
  }
  async deleteFormItemOption(id: string) {
    const { label, hapus, lepas, dampak } = await this.dampakPilihan(id);
    await this.cegahJawabanHilang(
      (n) =>
        `Pilihan "${label}" sudah dipakai di ${n} proyek, jadi tidak bisa dihapus. Sembunyikan saja supaya tidak ditawarkan lagi`,
      ...dampak,
    );
    await this.prisma.$transaction([
      ...lepas.map(({ id, conditionValue }) =>
        this.prisma.formItem.update({ where: { id }, data: { conditionValue } }),
      ),
      this.prisma.formItem.deleteMany({ where: { id: { in: hapus } } }),
      this.prisma.formItemOption.delete({ where: { id } }),
    ]);
    return { message: 'Opsi dihapus' };
  }

  /** Urutan tab, bagian, isian, atau pilihan sekaligus. `pindah` = satu isian
   * yang sekalian dipindah ke bagian lain. */
  async urutkanForm(dto: {
    jenis: string;
    ids: string[];
    pindah?: { id: string; sectionId: string };
  }) {
    const tabel = new Map<string, { updateMany: (a: any) => Prisma.PrismaPromise<unknown> }>([
      ['tab', this.prisma.formTab],
      ['bagian', this.prisma.formSection],
      ['isian', this.prisma.formItem],
      ['pilihan', this.prisma.formItemOption],
    ]).get(dto.jenis);
    if (!tabel || !Array.isArray(dto.ids)) throw new BadRequestException('Urutan tidak valid');
    if (dto.pindah) await this.pindahBagian(dto.pindah.id, dto.pindah.sectionId);
    await this.prisma.$transaction(
      dto.ids.map((id, order) => tabel.updateMany({ where: { id }, data: { order } })),
    );
    return { message: 'Urutan disimpan' };
  }

  // ===== Terapkan ke kegiatan lain (lihat terapkan.ts) =====
  private async sumberTerapkan(jenis: JenisTerapkan, id: string) {
    const isi = { some: { id } };
    const tabs =
      jenis === 'tab'
        ? isi
        : { some: { sections: jenis === 'bagian' ? isi : { some: { items: isi } } } };
    const template = await this.prisma.formTemplate.findFirst({
      where: { tabs },
      include: this.formTemplateInclude,
    });
    const asal = template && asalTerapkan(template.tabs, jenis, id);
    if (!asal) throw new NotFoundException('Yang mau diterapkan sudah tidak ada. Muat ulang halaman');
    return { asal, kegiatanId: template.kegiatanId };
  }
  /** Kegiatan lain yang sudah punya form, dan apa yang akan terjadi di sana. */
  async daftarTerapkan(jenis: JenisTerapkan, id: string) {
    const { asal, kegiatanId } = await this.sumberTerapkan(jenis, id);
    const lain = await this.prisma.formTemplate.findMany({
      where: { kegiatanId: { not: kegiatanId }, tabs: { some: {} } },
      include: this.formTemplateInclude,
      orderBy: { kegiatan: { code: 'asc' } },
    });
    return lain.map((t) => ({
      kegiatanId: t.kegiatanId,
      ...ringkasTerapkan(rencanaTerapkan(asal, t.tabs)),
    }));
  }
  async terapkanForm(dto: {
    jenis: JenisTerapkan;
    id: string;
    kegiatanIds: string[];
    samakanPilihan?: boolean;
  }) {
    const { asal, kegiatanId } = await this.sumberTerapkan(dto.jenis, dto.id);
    const tujuan = await this.prisma.formTemplate.findMany({
      where: { kegiatanId: { in: dto.kegiatanIds ?? [], not: kegiatanId }, tabs: { some: {} } },
      include: this.formTemplateInclude,
    });
    if (!tujuan.length) throw new BadRequestException('Pilih minimal satu kegiatan');
    // Semua kegiatan berhasil, atau tidak ada yang berubah.
    await this.prisma.$transaction(
      async (tx) => {
        for (const t of tujuan) await terapkanKe(tx, asal, t, !!dto.samakanPilihan);
      },
      { timeout: 60_000 },
    );
    return { message: `Diterapkan ke ${tujuan.length} kegiatan` };
  }

  /** Duplikat seluruh tab/section/item/opsi kegiatan sumber ke kegiatan
   * target — dipakai admin supaya tidak mengisi kerangka dari nol tiap
   * kegiatan baru (isi/skor/bobot tetap bisa disesuaikan lagi sesudahnya).
   * Menimpa template kegiatan target kalau sudah ada. */
  async cloneFormTemplate(kegiatanId: string, sourceKegiatanId: string) {
    const source = await this.prisma.formTemplate.findUnique({
      where: { kegiatanId: sourceKegiatanId },
      include: this.formTemplateInclude,
    });
    if (!source) {
      throw new BadRequestException('Kegiatan itu belum punya Form Proyek');
    }
    await this.cegahJawabanHilang(
      (n) =>
        `Form kegiatan ini sudah dijawab di ${n} proyek, jadi tidak bisa ditimpa. Ubah isiannya langsung di sini supaya jawabannya tidak hilang`,
      { section: { tab: { template: { kegiatanId } } } },
    );
    // Kategori paket berbeda tiap kegiatan. Syarat yang memilihnya dilepas dan
    // dipilih lagi di kegiatan ini; kalau ikut disalin, isiannya tidak pernah tampil.
    const syarat = (x: { conditionItemId: string | null; conditionValue: string | null }) =>
      x.conditionItemId === 'paketKategori'
        ? {}
        : { conditionItemId: x.conditionItemId, conditionValue: x.conditionValue };

    return this.prisma.$transaction(async (tx) => {
      await tx.formTemplate.deleteMany({ where: { kegiatanId } });
      return tx.formTemplate.create({
        data: {
          kegiatanId,
          tampilSkor: source.tampilSkor,
          tabs: {
            create: source.tabs.map((t) => ({
              key: t.key,
              label: t.label,
              description: t.description,
              order: t.order,
              isActive: t.isActive,
              bobot: t.bobot,
              sections: {
                create: t.sections.map((s) => ({
                  key: s.key,
                  label: s.label,
                  order: s.order,
                  isActive: s.isActive,
                  ...syarat(s),
                  perPaket: s.perPaket,
                  items: {
                    create: s.items.map((i) => ({
                      key: i.key,
                      label: i.label,
                      fieldType: i.fieldType,
                      order: i.order,
                      isActive: i.isActive,
                      required: i.required,
                      score: i.score,
                      bobot: i.bobot,
                      thresholdValue: i.thresholdValue,
                      ...syarat(i),
                      width: i.width,
                      petunjuk: i.petunjuk,
                      optionSource: i.optionSource,
                      optionParentKey: i.optionParentKey,
                      tambahSendiri: i.tambahSendiri,
                      lampiran: i.lampiran,
                      rasio: i.rasio ?? undefined,
                      indikator: i.indikator
                        ? { ...(i.indikator as Prisma.JsonObject), kategori: [] }
                        : undefined,
                      subLabels: i.subLabels ?? undefined,
                      tagging: i.tagging,
                      konfig: i.konfig ?? undefined,
                      options: {
                        create: i.options.map((o) => ({
                          value: o.value,
                          label: o.label,
                          order: o.order,
                          isActive: o.isActive,
                          score: o.score,
                          bobot: o.bobot,
                        })),
                      },
                    })),
                  },
                })),
              },
            })),
          },
        },
        include: this.formTemplateInclude,
      });
    });
  }
  // Indikator RENJA (lihat docs-planning/fitur-paket/04-rekonsiliasi-referensi.md)
  getPrioritasNasional() {
    return this.prisma.prioritasNasional.findMany({
      include: {
        programPrioritas: { include: { kegiatanPrioritas: true } },
      },
      orderBy: { code: 'asc' },
    });
  }
  getProgramPrioritas() {
    return this.prisma.programPrioritas.findMany({
      include: { prioritasNasional: true },
      orderBy: { code: 'asc' },
    });
  }
  getKegiatanPrioritas() {
    return this.prisma.kegiatanPrioritas.findMany({
      include: {
        programPrioritas: { include: { prioritasNasional: true } },
      },
      orderBy: { code: 'asc' },
    });
  }
  getPkpn() {
    return this.prisma.pkpn.findMany({ orderBy: { name: 'asc' } });
  }
  getTematikRenja() {
    return this.prisma.tematikRenja.findMany({ orderBy: { name: 'asc' } });
  }
  getSumberUsulanProyek() {
    return this.prisma.sumberUsulanProyek.findMany({
      orderBy: [{ urutan: 'asc' }, { name: 'asc' }],
    });
  }
  getTaggingDinamis() {
    return this.prisma.taggingDinamis.findMany({
      orderBy: [{ urutan: 'asc' }, { name: 'asc' }],
    });
  }
  // Pilihan di form dan tabel master: urutan selalu sama.
  getSasaranProgram() {
    return this.prisma.sasaranProgram.findMany({
      include: {
        program: { include: { kegiatan: { select: { id: true } } } },
        indikator: { orderBy: { id: 'asc' } },
      },
      orderBy: { id: 'asc' },
    });
  }
  getSasaranKegiatan() {
    return this.prisma.sasaranKegiatan.findMany({
      include: { kegiatan: true, indikator: { orderBy: { id: 'asc' } } },
      orderBy: { id: 'asc' },
    });
  }

  getWilayahSungai() {
    return this.prisma.wilayahSungai.findMany({
      orderBy: [{ code: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
    });
  }
  getRoles() {
    return this.prisma.role.findMany({
      include: { kegiatan: { select: { id: true, code: true, name: true } } },
      orderBy: { name: 'asc' },
    });
  }
  /**
   * Role bawaan sistem: kode & keberadaannya dipakai langsung di kode
   * (RolesGuard, filter kegiatan, halaman log aktivitas), jadi tidak boleh
   * dihapus atau diikat ke satu kegiatan lewat UI.
   */
  private readonly ROLE_SISTEM = ['SUPER_ADMIN', 'ADMINISTRATOR'];

  /** Buat role baru dari UI. Kode dinormalkan jadi HURUF_BESAR karena
   * dipakai apa adanya di @Roles() dan pengecekan role di frontend. */
  async createRole(dto: {
    code: string;
    name: string;
    kegiatanId?: string;
    baseRole?: string;
  }) {
    const code = String(dto.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_');
    if (!code) throw new BadRequestException('Kode role wajib diisi');
    if (!dto.name?.trim())
      throw new BadRequestException('Nama role wajib diisi');

    const duplikat = await this.prisma.role.findUnique({ where: { code } });
    if (duplikat)
      throw new BadRequestException(`Role dengan kode "${code}" sudah ada`);

    // Tanpa baseRole, role baru ditolak semua endpoint karena kodenya tidak
    // ada di dekorator @Roles() mana pun — jadi wajib diisi, bukan opsional.
    if (!dto.baseRole || !BASE_ROLES.includes(dto.baseRole))
      throw new BadRequestException(
        `Template izin wajib dipilih: ${BASE_ROLES.join(', ')}`,
      );
    this.cekRolePembina(dto.baseRole, dto.kegiatanId);

    return this.prisma.role.create({
      data: {
        code,
        name: dto.name.trim(),
        kegiatanId: dto.kegiatanId || null,
        baseRole: dto.baseRole,
      },
      include: { kegiatan: true },
    });
  }

  private cekRolePembina(izin: string, kegiatanId?: string | null) {
    if (izin === 'PEMBINA' && !kegiatanId)
      throw new BadRequestException('Role Pembina harus terikat satu kegiatan. Pilih kegiatannya dulu.');
  }

  async deleteRole(id: string) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!role) throw new NotFoundException('Role tidak ditemukan');
    if (this.ROLE_SISTEM.includes(role.code))
      throw new BadRequestException(
        `Role "${role.code}" dipakai sistem dan tidak bisa dihapus`,
      );
    // Kalau tetap dihapus, user-nya jadi tanpa role dan kehilangan seluruh
    // akses tanpa jejak — lebih baik ditolak dengan pesan yang jelas.
    if (role._count.users > 0)
      throw new BadRequestException(
        `Role masih dipakai ${role._count.users} pengguna — pindahkan dulu penggunanya`,
      );

    await this.prisma.role.delete({ where: { id } });
    return { message: 'Role berhasil dihapus' };
  }

  /** Ganti nama / cakupan kegiatan sebuah role. SUPER_ADMIN & ADMINISTRATOR
   * memang lintas kegiatan, jadi kegiatanId-nya dipaksa null. */
  async updateRole(
    id: string,
    dto: { kegiatanId?: string | null; name?: string; baseRole?: string },
  ) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role tidak ditemukan');
    // Dipaksa di server, bukan cuma di-disable di UI: dua role ini memang
    // lintas kegiatan, mengikatnya ke satu kegiatan akan mengunci admin
    // dari proyek kegiatan lain.
    const lintasKegiatan = this.ROLE_SISTEM.includes(role.code);
    if (dto.baseRole !== undefined && !BASE_ROLES.includes(dto.baseRole))
      throw new BadRequestException(
        `Template izin tidak dikenal: ${dto.baseRole}`,
      );
    this.cekRolePembina(
      dto.baseRole ?? role.baseRole ?? role.code,
      dto.kegiatanId === undefined ? role.kegiatanId : dto.kegiatanId,
    );
    return this.prisma.role.update({
      where: { id },
      data: {
        name: dto.name,
        // Yang tidak dikirim tidak berubah, mis. saat cuma mengganti nama.
        kegiatanId: lintasKegiatan ? null : dto.kegiatanId === undefined ? undefined : dto.kegiatanId || null,
        baseRole: dto.baseRole,
      },
      include: { kegiatan: true },
    });
  }

  // ========== BALAI ==========
  // kegiatanId '' dari form = tanpa kegiatan.
  private dataBalai(dto: any) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { kegiatan, ...data } = dto;
    if ('kegiatanId' in data) data.kegiatanId = data.kegiatanId || null;
    return data;
  }
  async createBalai(dto: any) {
    const data = this.dataBalai(dto);
    // ID balai (= kdbalai) dibuat otomatis: lanjut dari ID terbesar.
    if (!Number.isInteger(data.id)) {
      const akhir = await this.prisma.balai.findFirst({
        orderBy: { id: 'desc' },
        select: { id: true },
      });
      data.id = (akhir?.id ?? 0) + 1;
    }
    return this.prisma.balai.create({ data });
  }
  updateBalai(id: number, dto: any) {
    return this.prisma.balai.update({ where: { id }, data: this.dataBalai(dto) });
  }
  async deleteBalai(id: number) {
    await this.prisma.balai.delete({ where: { id } });
    return { message: 'Balai berhasil dihapus' };
  }

  // ========== PERIODE ==========
  createPeriode(dto: any) {
    return this.prisma.periode.create({ data: dto });
  }
  updatePeriode(id: number, dto: any) {
    return this.prisma.periode.update({ where: { id }, data: dto });
  }
  async deletePeriode(id: number) {
    await this.prisma.periode.delete({ where: { id } });
    return { message: 'Periode berhasil dihapus' };
  }

  // ========== PROGRAM ==========
  createProgram(dto: any) {
    return this.prisma.program.create({ data: dto });
  }
  updateProgram(id: string, dto: any) {
    return this.prisma.program.update({ where: { id }, data: dto });
  }
  async deleteProgram(id: string) {
    await this.prisma.program.delete({ where: { id } });
    return { message: 'Program berhasil dihapus' };
  }

  // ========== KEGIATAN ==========
  createKegiatan(dto: any) {
    return this.prisma.kegiatan.create({ data: dto });
  }
  updateKegiatan(id: string, dto: any) {
    return this.prisma.kegiatan.update({ where: { id }, data: dto });
  }
  async deleteKegiatan(id: string) {
    await this.prisma.kegiatan.delete({ where: { id } });
    return { message: 'Kegiatan berhasil dihapus' };
  }
  async bulkDeleteKegiatan(ids: string[]) {
    const result = await this.prisma.kegiatan.deleteMany({
      where: { id: { in: ids } },
    });
    return {
      message: `${result.count} Kegiatan berhasil dihapus`,
      count: result.count,
    };
  }

  // ========== KRO ==========
  createKRO(dto: any) {
    return this.prisma.kRO.create({ data: dto });
  }
  updateKRO(id: string, dto: any) {
    return this.prisma.kRO.update({ where: { id }, data: dto });
  }
  async deleteKRO(id: string) {
    await this.prisma.kRO.delete({ where: { id } });
    return { message: 'KRO berhasil dihapus' };
  }
  async bulkDeleteKRO(ids: string[]) {
    const result = await this.prisma.kRO.deleteMany({
      where: { id: { in: ids } },
    });
    return {
      message: `${result.count} KRO berhasil dihapus`,
      count: result.count,
    };
  }

  // ========== RO ==========
  // provinceIds dari klien lama diabaikan — provinsi bukan lagi bagian RO
  // (Lokasi RO dipilih per paket dari master Provinsi).
  createRO(dto: any) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { provinceIds, ...data } = dto;
    return this.prisma.rO.create({ data });
  }
  updateRO(id: string, dto: any) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { provinceIds, ...data } = dto;
    return this.prisma.rO.update({ where: { id }, data });
  }

  // ========== KATEGORI PAKET (per kegiatan) ==========
  getKategoriProyek(kegiatanId?: string) {
    return this.prisma.kategoriProyek.findMany({
      where: kegiatanId ? { kegiatanId } : undefined,
      include: { kegiatan: { select: { id: true, code: true, name: true } } },
      orderBy: [{ kegiatanId: 'asc' }, { order: 'asc' }, { name: 'asc' }],
    });
  }
  private async cekKategori(kegiatanId: string, nama: unknown, kecuali?: string) {
    const name = typeof nama === 'string' ? nama.trim() : '';
    if (!kegiatanId) throw new BadRequestException('Kegiatan wajib dipilih');
    if (!name) throw new BadRequestException('Nama kategori wajib diisi');
    const sama = await this.prisma.kategoriProyek.findFirst({
      where: {
        kegiatanId,
        name: { equals: name, mode: 'insensitive' },
        NOT: kecuali ? { id: kecuali } : undefined,
      },
    });
    if (sama) throw new BadRequestException(`Kategori "${name}" sudah ada di kegiatan ini`);
    return name;
  }
  /** Status & standar rasio; yang tidak dikirim tidak diubah, kosong = belum ditetapkan. */
  private isianKategori(dto: KategoriPaketInput, lama?: KategoriPaketInput) {
    if (dto.jenis !== undefined && !['UTAMA', 'PENDUKUNG'].includes(dto.jenis))
      throw new BadRequestException('Status kategori harus Utama atau Pendukung');
    /** Nilai dan satuannya sepasang: nilai kosong = satuannya ikut kosong. */
    const standar = (kunci: 'raro' | 'rairo' | 'rroiro') => {
      const label = kunci.toUpperCase();
      const kunciSatuan = `${kunci}Satuan` as const;
      if (dto[kunci] === undefined && dto[kunciSatuan] === undefined) return {};
      const v: unknown = dto[kunci] === undefined ? lama?.[kunci] : dto[kunci];
      if (v == null || v === '') return { [kunci]: null, [kunciSatuan]: null };
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0)
        throw new BadRequestException(`Standar ${label} harus angka lebih dari 0, atau dikosongkan`);
      const anggaran = kunci !== 'rroiro';
      const contoh = anggaran ? 'miliar/Km' : 'Ha/Km';
      const teks = dto[kunciSatuan] === undefined ? lama?.[kunciSatuan] : dto[kunciSatuan];
      const satuan = pecahSatuan(typeof teks === 'string' ? teks : null, anggaran);
      if (!satuan) throw new BadRequestException(`Isi satuan ${label}, misalnya ${contoh}`);
      if (anggaran) {
        satuan[0] = satuan[0].toLowerCase();
        if (!(satuan[0] in SKALA_RP))
          throw new BadRequestException(
            `Satuan ${label} diawali rp, ribu, juta, atau miliar, misalnya ${contoh}`,
          );
      }
      const hasil = satuan.join('/');
      if (hasil.length > 60) throw new BadRequestException(`Satuan ${label} paling banyak 60 huruf`);
      return { [kunci]: n, [kunciSatuan]: hasil };
    };
    return {
      jenis: dto.jenis,
      dokumenTeknis: dto.dokumenTeknis,
      ...standar('raro'),
      ...standar('rairo'),
      ...standar('rroiro'),
    };
  }
  async createKategoriProyek(dto: KategoriPaketInput) {
    const kegiatanId = dto.kegiatanId ?? '';
    const name = await this.cekKategori(kegiatanId, dto.name);
    const isian = this.isianKategori(dto);
    const ada = await this.prisma.kategoriProyek.findMany({
      where: { kegiatanId },
      select: { kode: true, order: true },
    });
    // Kode dibuat sekali (7691.K.14 dst.) & tidak berubah saat nama diganti.
    const nomor = ada.map((k) => Number(k.kode.match(/\.K\.(\d+)$/)?.[1] ?? 0));
    return this.prisma.kategoriProyek.create({
      data: {
        kegiatanId,
        kode: `${kegiatanId}.K.${Math.max(0, ...nomor) + 1}`,
        name,
        order: Math.max(-1, ...ada.map((k) => k.order)) + 1,
        ...isian,
      },
    });
  }
  async updateKategoriProyek(id: string, dto: KategoriPaketInput) {
    const lama = await this.prisma.kategoriProyek.findUniqueOrThrow({ where: { id } });
    const name = await this.cekKategori(lama.kegiatanId, dto.name ?? lama.name, id);
    return this.prisma.kategoriProyek.update({
      where: { id },
      data: { name, ...this.isianKategori(dto, lama) },
    });
  }
  async deleteKategoriProyek(id: string) {
    await this.cegahDipakaiPaket({ kategoriId: id });
    await this.prisma.kategoriProyek.delete({ where: { id } });
    return { message: 'Kategori berhasil dihapus' };
  }

  // ========== SATKER (di bawah Balai) ==========
  getSatker(balaiId?: number) {
    return this.prisma.satker.findMany({
      where: balaiId ? { balaiId } : undefined,
      include: { balai: { select: { id: true, name: true } } },
      orderBy: [{ balaiId: 'asc' }, { kode: 'asc' }],
    });
  }
  private async dataSatker(dto: { balaiId?: unknown; name?: unknown }, kecuali?: string) {
    const name = typeof dto.name === 'string' ? dto.name.trim() : '';
    const balaiId = Number(dto.balaiId);
    if (!balaiId) throw new BadRequestException('Balai wajib dipilih');
    if (!name) throw new BadRequestException('Nama satker wajib diisi');
    const sama = await this.prisma.satker.findFirst({
      where: {
        balaiId,
        name: { equals: name, mode: 'insensitive' },
        NOT: kecuali ? { id: kecuali } : undefined,
      },
    });
    if (sama) throw new BadRequestException(`Satker "${name}" sudah ada di balai ini`);
    return { balaiId, name };
  }
  /**
   * Kode berikutnya: lanjut dari kode satker resmi (angka, mis. 694120) yang
   * terbesar + 1. Kode lama berformat lain (huruf) diabaikan.
   */
  private async kodeSatkerBaru() {
    const semua = await this.prisma.satker.findMany({ select: { kode: true } });
    const terbesar = Math.max(
      0,
      ...semua.map((s) => s.kode).filter((k) => /^\d+$/.test(k)).map(Number),
    );
    return String(terbesar + 1);
  }
  async createSatker(dto: { balaiId?: unknown; name?: unknown }) {
    const data = await this.dataSatker(dto);
    // Dua admin menyimpan bersamaan bisa dapat kode sama -> coba lagi.
    for (let coba = 0; ; coba++) {
      try {
        return await this.prisma.satker.create({
          data: { ...data, kode: await this.kodeSatkerBaru() },
        });
      } catch (err: any) {
        if (err?.code !== 'P2002' || coba >= 3) throw err;
      }
    }
  }
  async updateSatker(id: string, dto: { balaiId?: unknown; name?: unknown }) {
    return this.prisma.satker.update({ where: { id }, data: await this.dataSatker(dto, id) });
  }
  async deleteSatker(id: string) {
    await this.cegahDipakaiPaket({ satkerId: id });
    await this.prisma.satker.delete({ where: { id } });
    return { message: 'Satker berhasil dihapus' };
  }

  // ========== PROVINSI (tabel wilayah_provinces) ==========
  getProvinsi() {
    return this.prisma.wilayahProvince.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }
  private async namaProvinsiUnik(name: unknown, kecuali?: string) {
    const nama = typeof name === 'string' ? name.trim() : '';
    if (!nama) throw new BadRequestException('Nama provinsi wajib diisi');
    const sama = await this.prisma.wilayahProvince.findFirst({
      where: { name: { equals: nama, mode: 'insensitive' }, NOT: kecuali ? { id: kecuali } : undefined },
    });
    if (sama) throw new BadRequestException(`Provinsi "${nama}" sudah ada`);
    return nama;
  }
  async createProvinsi(dto: { name?: string }) {
    const name = await this.namaProvinsiUnik(dto.name);
    // Kode BPS tidak diketik admin — provinsi tambahan diberi kode internal.
    const id = `P${Date.now().toString(36).toUpperCase()}`.slice(0, 10);
    return this.prisma.wilayahProvince.create({ data: { id, name }, select: { id: true, name: true } });
  }
  async updateProvinsi(id: string, dto: { name?: string }) {
    const name = await this.namaProvinsiUnik(dto.name, id);
    return this.prisma.wilayahProvince.update({ where: { id }, data: { name }, select: { id: true, name: true } });
  }
  async deleteProvinsi(id: string) {
    const kab = await this.prisma.wilayahRegency.count({ where: { provinceId: id } });
    if (kab > 0)
      throw new BadRequestException(
        `Provinsi ini masih punya ${kab} kabupaten/kota di data wilayah, jadi tidak bisa dihapus.`,
      );
    await this.prisma.wilayahProvince.delete({ where: { id } });
    return { message: 'Provinsi berhasil dihapus' };
  }
  async deleteRO(id: string) {
    await this.prisma.rO.delete({ where: { id } });
    return { message: 'RO berhasil dihapus' };
  }
  async bulkDeleteRO(ids: string[]) {
    const result = await this.prisma.rO.deleteMany({
      where: { id: { in: ids } },
    });
    return {
      message: `${result.count} RO berhasil dihapus`,
      count: result.count,
    };
  }

  // ========== KOMPONEN ==========
  private cekJenisKomponen(dto: any) {
    if (dto.jenis !== undefined && !['UTAMA', 'PENDUKUNG'].includes(dto.jenis))
      throw new BadRequestException('Jenis komponen harus UTAMA atau PENDUKUNG');
    return dto;
  }
  createKomponen(dto: any) {
    return this.prisma.komponen.create({ data: this.cekJenisKomponen(dto) });
  }
  /** satuanIds dikirim terpisah — di-replace-all ke IndikatorRoSatuan. */
  private async syncIndikatorRoSatuan(
    indikatorRoId: string,
    satuanIds?: string[],
  ) {
    if (!satuanIds) return;
    await this.prisma.indikatorRoSatuan.deleteMany({
      where: { indikatorRoId },
    });
    if (satuanIds.length === 0) return;
    await this.prisma.indikatorRoSatuan.createMany({
      data: satuanIds.map((satuanId) => ({ indikatorRoId, satuanId })),
    });
  }
  async createIndikatorRO(dto: any) {
    const { satuanIds, ...data } = dto;
    const iro = await this.prisma.indikatorRO.create({ data });
    await this.syncIndikatorRoSatuan(iro.id, satuanIds);
    return iro;
  }
  async updateIndikatorRO(id: string, dto: any) {
    const { satuanIds, ...data } = dto;
    const iro = await this.prisma.indikatorRO.update({ where: { id }, data });
    await this.syncIndikatorRoSatuan(id, satuanIds);
    return iro;
  }
  async deleteIndikatorRO(id: string) {
    await this.prisma.indikatorRO.delete({ where: { id } });
    return { message: 'Indikator RO berhasil dihapus' };
  }
  updateKomponen(id: string, dto: any) {
    return this.prisma.komponen.update({ where: { id }, data: this.cekJenisKomponen(dto) });
  }
  async deleteKomponen(id: string) {
    await this.cegahDipakaiPaket({ alokasi: { some: { komponenId: id } } });
    await this.prisma.komponen.delete({ where: { id } });
    return { message: 'Komponen berhasil dihapus' };
  }
  async bulkDeleteKomponen(ids: string[]) {
    await this.cegahDipakaiPaket({ alokasi: { some: { komponenId: { in: ids } } } });
    const result = await this.prisma.komponen.deleteMany({
      where: { id: { in: ids } },
    });
    return {
      message: `${result.count} Komponen berhasil dihapus`,
      count: result.count,
    };
  }

  /** Tanpa ini pilihan paketnya jadi kosong diam-diam (FK-nya SET NULL). */
  private async cegahDipakaiPaket(where: Prisma.PaketWhereInput) {
    const n = await this.prisma.paket.count({ where: { ...where, deletedAt: null } });
    if (n) throw new BadRequestException(`Masih dipakai ${n} paket, jadi tidak bisa dihapus`);
  }

  /** Isian form menyimpan id baris master (tanpa FK), jadi yang masih
   * dipakai proyek tidak boleh dihapus. */
  private async cegahMasterDipakai(sumber: string, id: string) {
    const formValues = {
      some: {
        item: { optionSource: sumber },
        OR: [{ option: { value: id } }, { valueText: id }, { valueText: { contains: `"${id}"` } }],
      },
    };
    const n = await this.prisma.proyek.count({
      where: { OR: [{ formValues }, { paket: { some: { formValues } } }] },
    });
    if (n) throw new BadRequestException(`Masih dipakai di ${n} proyek, jadi tidak bisa dihapus`);
  }

  // ========== PRIORITAS NASIONAL (PN) ==========
  createPrioritasNasional(dto: any) {
    return this.prisma.prioritasNasional.create({ data: dto });
  }
  updatePrioritasNasional(id: string, dto: any) {
    return this.prisma.prioritasNasional.update({ where: { id }, data: dto });
  }
  async deletePrioritasNasional(id: string) {
    await this.cegahMasterDipakai('prioritasNasional', id);
    await this.prisma.prioritasNasional.delete({ where: { id } });
    return { message: 'Prioritas Nasional berhasil dihapus' };
  }

  // ========== PROGRAM PRIORITAS (PP) ==========
  createProgramPrioritas(dto: any) {
    return this.prisma.programPrioritas.create({ data: dto });
  }
  updateProgramPrioritas(id: string, dto: any) {
    return this.prisma.programPrioritas.update({ where: { id }, data: dto });
  }
  async deleteProgramPrioritas(id: string) {
    await this.cegahMasterDipakai('programPrioritas', id);
    await this.prisma.programPrioritas.delete({ where: { id } });
    return { message: 'Program Prioritas berhasil dihapus' };
  }

  // ========== KEGIATAN PRIORITAS (KP) ==========
  createKegiatanPrioritas(dto: any) {
    return this.prisma.kegiatanPrioritas.create({ data: dto });
  }
  updateKegiatanPrioritas(id: string, dto: any) {
    return this.prisma.kegiatanPrioritas.update({ where: { id }, data: dto });
  }
  async deleteKegiatanPrioritas(id: string) {
    await this.cegahMasterDipakai('kegiatanPrioritas', id);
    await this.prisma.kegiatanPrioritas.delete({ where: { id } });
    return { message: 'Kegiatan Prioritas berhasil dihapus' };
  }

  // ========== PKPN ==========
  createPkpn(dto: any) {
    return this.prisma.pkpn.create({ data: dto });
  }
  updatePkpn(id: string, dto: any) {
    return this.prisma.pkpn.update({ where: { id }, data: dto });
  }
  async deletePkpn(id: string) {
    await this.cegahMasterDipakai('pkpn', id);
    await this.prisma.pkpn.delete({ where: { id } });
    return { message: 'PKPN berhasil dihapus' };
  }

  // ========== TEMATIK RENJA ==========
  createTematikRenja(dto: any) {
    return this.prisma.tematikRenja.create({ data: dto });
  }
  updateTematikRenja(id: string, dto: any) {
    return this.prisma.tematikRenja.update({ where: { id }, data: dto });
  }
  async deleteTematikRenja(id: string) {
    await this.cegahMasterDipakai('tematikRenja', id);
    await this.prisma.tematikRenja.delete({ where: { id } });
    return { message: 'Tematik RENJA berhasil dihapus' };
  }

  // ========== SUMBER USULAN PROYEK ==========
  async createSumberUsulanProyek(dto: any) {
    // Tanpa nomor urut = paling bawah.
    const { _max } = await this.prisma.sumberUsulanProyek.aggregate({ _max: { urutan: true } });
    return this.prisma.sumberUsulanProyek.create({
      data: { name: dto.name, urutan: dto.urutan ?? (_max.urutan ?? 0) + 1 },
    });
  }
  // Proyek & opsi skor Form Proyek menyimpan NAMA (bukan id) — rename di
  // sini harus ikut diterapkan ke keduanya, kalau tidak nilai proyek lama
  // yatim & skornya diam-diam jadi 0.
  async updateSumberUsulanProyek(id: string, dto: any) {
    return this.prisma.$transaction(async (tx) => {
      const lama = await tx.sumberUsulanProyek.findUniqueOrThrow({ where: { id } });
      const baru = await tx.sumberUsulanProyek.update({ where: { id }, data: dto });
      if (baru.name !== lama.name) {
        await tx.proyek.updateMany({
          where: { sumberUsulanProyek: lama.name },
          data: { sumberUsulanProyek: baru.name },
        });
        await tx.formItemOption.updateMany({
          where: { value: lama.name, item: { key: 'sumberUsulanProyek' } },
          data: { value: baru.name, label: baru.name },
        });
      }
      return baru;
    });
  }
  async deleteSumberUsulanProyek(id: string) {
    await this.cegahMasterDipakai('sumberUsulan', id);
    await this.prisma.sumberUsulanProyek.delete({ where: { id } });
    return { message: 'Sumber Usulan Proyek berhasil dihapus' };
  }

  // ========== TAGGING DINAMIS ==========
  async createTaggingDinamis(dto: any) {
    // Tanpa nomor urut = paling bawah.
    const { _max } = await this.prisma.taggingDinamis.aggregate({ _max: { urutan: true } });
    return this.prisma.taggingDinamis.create({
      data: { name: dto.name, urutan: dto.urutan ?? (_max.urutan ?? 0) + 1 },
    });
  }
  updateTaggingDinamis(id: string, dto: any) {
    return this.prisma.taggingDinamis.update({ where: { id }, data: dto });
  }
  async deleteTaggingDinamis(id: string) {
    await this.cegahMasterDipakai('taggingDinamis', id);
    await this.prisma.taggingDinamis.delete({ where: { id } });
    return { message: 'Tagging Dinamis berhasil dihapus' };
  }

  // ========== SASARAN PROGRAM (SP) & INDIKATORNYA (ISP) ==========
  createSasaranProgram(dto: any) {
    return this.prisma.sasaranProgram.create({ data: dto });
  }
  updateSasaranProgram(id: string, dto: any) {
    return this.prisma.sasaranProgram.update({ where: { id }, data: dto });
  }
  async deleteSasaranProgram(id: string) {
    await this.cegahMasterDipakai('sasaranProgram', id);
    await this.prisma.sasaranProgram.delete({ where: { id } });
    return { message: 'Sasaran Program berhasil dihapus' };
  }
  createIndikatorSasaranProgram(dto: any) {
    return this.prisma.indikatorSasaranProgram.create({ data: dto });
  }
  updateIndikatorSasaranProgram(id: string, dto: any) {
    return this.prisma.indikatorSasaranProgram.update({
      where: { id },
      data: dto,
    });
  }
  async deleteIndikatorSasaranProgram(id: string) {
    await this.cegahMasterDipakai('isp', id);
    await this.prisma.indikatorSasaranProgram.delete({ where: { id } });
    return { message: 'Indikator Sasaran Program berhasil dihapus' };
  }

  // ========== SASARAN KEGIATAN (SK) & INDIKATORNYA (ISK) ==========
  createSasaranKegiatan(dto: any) {
    return this.prisma.sasaranKegiatan.create({ data: dto });
  }
  updateSasaranKegiatan(id: string, dto: any) {
    return this.prisma.sasaranKegiatan.update({ where: { id }, data: dto });
  }
  async deleteSasaranKegiatan(id: string) {
    await this.cegahMasterDipakai('sasaranKegiatan', id);
    await this.prisma.sasaranKegiatan.delete({ where: { id } });
    return { message: 'Sasaran Kegiatan berhasil dihapus' };
  }
  createIndikatorSasaranKegiatan(dto: any) {
    return this.prisma.indikatorSasaranKegiatan.create({ data: dto });
  }
  updateIndikatorSasaranKegiatan(id: string, dto: any) {
    return this.prisma.indikatorSasaranKegiatan.update({
      where: { id },
      data: dto,
    });
  }
  async deleteIndikatorSasaranKegiatan(id: string) {
    await this.cegahMasterDipakai('isk', id);
    await this.prisma.indikatorSasaranKegiatan.delete({ where: { id } });
    return { message: 'Indikator Sasaran Kegiatan berhasil dihapus' };
  }

  // ========== WILAYAH SUNGAI ==========
  createWilayahSungai(dto: any) {
    return this.prisma.wilayahSungai.create({ data: dto });
  }
  updateWilayahSungai(id: string, dto: any) {
    return this.prisma.wilayahSungai.update({ where: { id }, data: dto });
  }
  async deleteWilayahSungai(id: string) {
    await this.prisma.wilayahSungai.delete({ where: { id } });
    return { message: 'Wilayah Sungai berhasil dihapus' };
  }
}

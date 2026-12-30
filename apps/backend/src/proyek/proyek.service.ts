import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { AksiPemeriksaan, Prisma, StatusProyek } from '@prisma/client';
import { unlink } from 'fs/promises';
import { join } from 'path';

import { cekSaldoKegiatan } from '../saldo-kegiatan/saldo';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CreateProyekDto } from './dto/create-proyek.dto';
import {
  FormValueRow,
  paketFormValueRows,
  pilihanTambahan,
  rapikanRincian,
  storedValue,
  toFormValueRows,
} from '../common/form-value-rows';
import { UpdateProyekDto } from './dto/update-proyek.dto';
import { QueryProyekDto } from './dto/query-proyek.dto';
import { generateKodeProyek } from '../common/kode-generator';
import {
  hitungSkorEvaluasi,
  ScoringTabDef,
  ItemValueLookup,
  kondisiTerpenuhi,
  rincianSkor,
  RincianTab,
  RingkasKategori,
  RasioConfig,
  ringkasPerKategori,
  paketRingkasDb,
  porsiRasio,
} from './form-skor';
import { LINTAS_KEGIATAN, roleEfektif } from '../auth/role';
import { LABEL_STATUS, STATUS_TERKUNCI, cekBolehUbah, pemeriksa, wajibCatatan } from './alur-status';
import { periodeOtomatis } from './periode';
import { Perubahan, catatRiwayat, potretProyek } from './riwayat';
import { PeriksaDto, PutuskanDto, QueryPemeriksaanDto } from './dto/pemeriksaan.dto';
import {
  cekIsianPaket,
  cekKategoriKegiatan,
  cekRoKegiatan,
  cekSaldo,
  kolomPaket,
  relasiPaketBaru,
  ringkasIsian,
  satkerPaket,
} from '../paket/paket-data';
import {
  cekTaggingDihapus,
  cekTaggingPaket,
  denganTambahan,
  fieldTagging,
  isianTersimpan,
  nilaiProyek,
} from '../paket/tagging';
import { cekIndikatorPaket, cekIndikatorProyek, KonfigIndikator, PaketSkor, porsiKelompok } from './indikator';
import { PreviewSkorDto, FormValueDto } from './dto/preview-skor.dto';


// Data paket utk rasio Valuasi & saldo (lihat paketRingkasDb).
const paketRingkasInclude = {
  kategori: true,
  ro: { select: { satuan: { select: { name: true } } } },
  indikatorRo: { select: { satuan: true } },
  alokasi: {
    select: {
      status: true,
      total: true,
      outputTarget: true,
      outcomeTarget: true,
      komponen: { select: { jenis: true } },
    },
  },
} satisfies Prisma.PaketInclude;

const paketSkorDb = (p: {
  kategori: PaketSkor['kategori'];
  formValues: (Parameters<typeof storedValue>[0] & { item: { key: string } })[];
}): PaketSkor => ({
  kategori: p.kategori,
  nilai: Object.fromEntries(p.formValues.map((f) => [f.item.key, storedValue(f)])),
});

/** Disetujui & rinciannya sudah tersimpan = skor tidak dihitung ulang. */
const skorTerkunci = (p: { status: string; rincianSkor?: unknown }) =>
  p.status === 'APPROVED' && p.rincianSkor != null;

/** Akun Balai/Satker: proyek selalu di balainya sendiri. */
const balaiAkun = (user: any, balaiId?: number) =>
  user?.balaiId && !LINTAS_KEGIATAN.includes(user.role) ? user.balaiId : balaiId;
/** Saklar izin satker cuma boleh diubah akun pusat/Balai. */
const izinSatker = (user: any, nilai?: boolean) =>
  user?.satkerId && !LINTAS_KEGIATAN.includes(user.role) ? undefined : nilai;

const proyekInclude = Prisma.validator<Prisma.ProyekInclude>()({
  balai: true,
  periode: true,
  kegiatan: { include: { program: true, formTemplate: { select: { tampilSkor: true } } } },
  createdBy: {
    select: {
      id: true,
      username: true,
      name: true,
      role: { select: { code: true, name: true } },
    },
  },
  paket: {
    where: { deletedAt: null },
    include: {
      ro: {
        include: {
          kro: { include: { kegiatan: { include: { program: true } } } },
          satuan: true,
        },
      },
      satker: { select: { id: true, name: true } },
      kategori: true,
      indikatorRo: {
        include: {
          indikatorRo: { include: { satuanList: { include: { satuan: true } } } },
        },
        orderBy: { order: Prisma.SortOrder.asc },
      },
      formValues: { include: { item: true, option: true } },
      alokasi: {
        include: { lokasi: true, komponen: true },
        orderBy: [
          { tahun: Prisma.SortOrder.asc },
          { status: Prisma.SortOrder.asc },
        ],
      },
    },
    // Paket urut kode paket (kosong di akhir), lalu urutan dibuat.
    orderBy: [
      { kodePaket: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
      { createdAt: Prisma.SortOrder.asc },
    ],
  },
  wilayahSungai: true,
  kegiatanPrioritas: {
    include: { programPrioritas: { include: { prioritasNasional: true } } },
  },
  pkpn: true,
  // sasaran* ikut di-include: form edit butuh id-nya utk isi dropdown SP/SK.
  indikatorSasaranProgram: { include: { sasaranProgram: true } },
  indikatorSasaranKegiatan: { include: { sasaranKegiatan: true } },
  tematikRenja: true,
  dokumenPendukung: true,
  formValues: { include: { item: true, option: true } },
});

/** Kolom lokasi Proyek dari DTO — sama seperti LokasiAlokasi: TITIK cuma
 * simpan lat/long, GARIS/POLIGON cuma coordinates (sisi lain dikosongkan
 * supaya ganti tipe tidak meninggalkan data basi). */
function lokasiData(dto: Partial<CreateProyekDto>) {
  const titik = dto.tipeKoordinat === 'TITIK';
  const adaTipe = dto.tipeKoordinat !== undefined;
  return {
    tipeKoordinat: dto.tipeKoordinat as any,
    provinceId: dto.provinceId,
    provinceName: dto.provinceName,
    cityId: dto.cityId,
    cityName: dto.cityName,
    districtId: dto.districtId,
    districtName: dto.districtName,
    villageId: dto.villageId,
    villageName: dto.villageName,
    latitude: adaTipe && !titik ? null : dto.latitude,
    longitude: adaTipe && !titik ? null : dto.longitude,
    coordinates: adaTipe && titik ? Prisma.DbNull : (dto.coordinates ?? undefined),
  };
}

/** FormItem.key yang dibackup kolom Proyek tetap — nilainya dibaca langsung
 * dari input, TIDAK disimpan lagi ke ProyekFormValue (sudah ada tempatnya).
 * Dipertahankan supaya admin bisa nonaktifkan/atur score-nya di tab Dasar
 * Pelaksanaan/Kesiapan Teknis/Tematik tanpa nambah tabel baru. */
const FIXED_ITEM_KEYS = new Set([
  'sumberUsulanProyek',
  'statusStudiLayak',
  'statusDed',
  'statusLarap',
  'statusDokumenLingkungan',
  'kewenangan',
  'kebutuhanTanah',
  'kegiatanPrioritasId',
  'pkpnId',
  'indikatorSasaranProgramId',
  'indikatorSasaranKegiatanId',
  'tematikRenjaId',
  'fkb',
  'fkw',
  'mpa',
  'taggingDinamis',
]);

const scoringTabInclude = Prisma.validator<Prisma.FormTabInclude>()({
  sections: {
    where: { isActive: true },
    include: {
      items: {
        where: { isActive: true },
        // Opsi yang disembunyikan ikut: jawaban lama tetap tersambung ke opsinya.
        include: { options: true },
      },
    },
  },
});
type FormTabScoring = Prisma.FormTabGetPayload<{
  include: typeof scoringTabInclude;
}>;

/**
 * Batas kegiatan yang boleh dilihat/diubah seorang user. SUPER_ADMIN &
 * ADMINISTRATOR lintas kegiatan; role lain WAJIB terikat satu kegiatan
 * (Role.kegiatanId) dan cuma melihat proyek di kegiatan itu.
 */
function filterKegiatan(user: any): Prisma.ProyekWhereInput | null {
  if (LINTAS_KEGIATAN.includes(user?.role)) return null;
  if (!user?.kegiatanId) return null;
  return { kegiatanId: user.kegiatanId };
}

/** Kegiatan yang boleh dipakai akun ini untuk proyek baru. */
function kegiatanAkun(user: any, kegiatanId?: string): string | undefined {
  if (LINTAS_KEGIATAN.includes(user?.role)) return kegiatanId;
  const terkunci = user?.kegiatanId ?? user?.balaiKegiatanId;
  if (terkunci && kegiatanId && kegiatanId !== terkunci)
    throw new ForbiddenException(`Akun ini hanya boleh membuat proyek di kegiatan ${terkunci}`);
  return terkunci ?? kegiatanId;
}

@Injectable()
export class ProyekService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  /**
   * Skor evaluasi dihitung dari struktur Form Proyek (Master Data) kegiatan
   * proyek, bukan lagi checklist tetap (lihat form-skor.ts). Item
   * yang dibackup kolom Proyek tetap (Dasar Pelaksanaan/Kesiapan
   * Teknis/Tematik) nilainya diambil dari `input`; item Valuasi dari rasio
   * dana/output/outcome; sisanya (Kategori Proyek, Kinerja) dari
   * `formValues` yang dikirim client.
   */
  private async hitungEvaluasi(
    tx: Prisma.TransactionClient,
    input: any,
    kegiatanId: string | null | undefined,
    // Total per Kategori Paket (alokasi RENCANA) utk field RASIO — lihat
    // ringkasPerKategori() di form-skor.ts.
    perKategori: RingkasKategori[] = [],
    formValues?: FormValueDto[],
    // Proyek yang SUDAH ada (edit, atau recalc setelah upload) — dipakai
    // buat cek field UPLOAD ("terisi" = ada DokumenPendukung, bukan dari
    // formValues yang memang tidak pernah membawa file). undefined saat
    // proyek baru pertama kali dibuat (belum punya id, belum ada file).
    proyekIdUntukUpload?: string,
    // Kategori + volume indikator tiap paket — skor Aset dan Kinerja.
    paketSkor: PaketSkor[] = [],
  ): Promise<{
    skorEvaluasi: number | null;
    formValueCreates: Prisma.ProyekFormValueCreateManyProyekInput[];
    rincian?: RincianTab[];
    /** Field aktif: isian field yang disembunyikan admin tidak ikut dihapus saat edit. */
    itemIds?: string[];
  }> {
    if (!kegiatanId) {
      return { skorEvaluasi: null, formValueCreates: [] };
    }

    const formTabs = await tx.formTab.findMany({
      where: { template: { kegiatanId }, isActive: true, bobot: { not: null } },
      include: scoringTabInclude,
    });
    // Item generik (formValues) bisa ada di TAB APAPUN (termasuk tab
    // struktural non-skoring, mis. Identitas) — query terpisah tanpa filter
    // bobot supaya field tambahan admin di tab manapun tetap tersimpan.
    const allActiveTabs = await tx.formTab.findMany({
      where: { template: { kegiatanId }, isActive: true },
      include: scoringTabInclude,
    });

    const genericValues = new Map(
      (formValues ?? []).map((f) => [f.key, f.value]),
    );

    const allItems = allActiveTabs.flatMap((t) =>
      t.sections.flatMap((s) => s.items),
    );

    // Field UPLOAD: "terisi" ditentukan dari ada/tidaknya DokumenPendukung
    // yang di-tag ke item ini, bukan dari formValues (yang tidak pernah
    // membawa file — lihat field-control.tsx/proyek-form-dialog.tsx).
    const uploadItemIds = allItems
      .filter((i) => i.fieldType === 'UPLOAD' || i.lampiran)
      .map((i) => i.id);
    const uploadedKeys = new Set<string>();
    // Pilihan centang berlampiran ("key|pilihan") yang keterangan atau
    // dokumennya sudah ada — skornya baru dihitung setelah itu.
    const berlampiran = new Set(
      (formValues ?? []).flatMap((f) =>
        Object.entries(rapikanRincian(f.rincian) ?? {}).flatMap(([id, r]) =>
          r.ket ? [`${f.key}|${id}`] : [],
        ),
      ),
    );
    if (proyekIdUntukUpload && uploadItemIds.length) {
      const dokumen = await tx.dokumenPendukung.findMany({
        where: {
          proyekId: proyekIdUntukUpload,
          formItemId: { in: uploadItemIds },
        },
        select: { formItemId: true, barisId: true },
      });
      for (const d of dokumen) {
        const item = allItems.find((i) => i.id === d.formItemId)!;
        if (item.fieldType === 'UPLOAD') uploadedKeys.add(item.key);
        else berlampiran.add(`${item.key}|${d.barisId}`);
      }
    }

    // Nilai field RASIO (per key) = bagian kategori Utama yang lolos.
    const nilaiRasio = new Map<string, number>();
    for (const i of allItems)
      if (i.fieldType === 'RASIO')
        nilaiRasio.set(i.key, porsiRasio(i.rasio as RasioConfig | null, i.thresholdValue, perKategori));
    const kodeKategori = perKategori.map((k) => k.kategori.kode);

    const lookup: ItemValueLookup = (key) => {
      // Syarat "Berlaku untuk kategori paket" (mis. bagian Kinerja).
      if (key === 'paketKategori') return kodeKategori;
      // Kolom tetap Proyek (field bawaan) — termasuk field teks seperti
      // sumberUsulanLainnya yang bisa diberi skor "jika terisi".
      if (FIXED_ITEM_KEYS.has(key) || (input && key in input))
        return input[key];
      if (nilaiRasio.has(key)) return nilaiRasio.get(key);
      if (uploadedKeys.has(key)) return true;
      return genericValues.get(key);
    };
    // Bagian bersyarat (mis. "Khusus kategori …") tampil & dihitung hanya
    // kalau field pemicunya bernilai salah satu dari conditionValue.
    const bagianTampil = (s: { conditionItemId: string | null; conditionValue: string | null }) =>
      !s.conditionItemId || kondisiTerpenuhi(s.conditionValue, lookup(s.conditionItemId));
    const tabs: ScoringTabDef[] = formTabs
      .sort((a, b) => a.order - b.order)
      .map((t) => ({
      key: t.key,
      label: t.label,
      bobot: t.bobot,
      porsiIndikator: porsiKelompok(
        t.sections.filter(bagianTampil).map((s) =>
          s.items
            .filter((i) => i.fieldType === 'INDIKATOR')
            .map((i) => ({ key: i.key, indikator: i.indikator as KonfigIndikator | null })),
        ),
        paketSkor,
        (key) => genericValues.get(key),
      ),
      items: t.sections
        .filter(bagianTampil)
        .flatMap((s) => s.items)
        .filter(
          (i) =>
            !i.conditionItemId ||
            kondisiTerpenuhi(i.conditionValue, lookup(i.conditionItemId)),
        )
        .map((i) => ({
          key: i.key,
          score: i.score,
          isActive: true,
          fieldType: i.fieldType,
          conditionItemId: i.conditionItemId,
          conditionValue: i.conditionValue,
          options: i.options.map((o) => ({
            value: o.value,
            score: i.lampiran && !berlampiran.has(`${i.key}|${o.value}`) ? 0 : o.score,
            isActive: o.isActive,
          })),
        })),
    }));

    const skorEvaluasi = hitungSkorEvaluasi(tabs, lookup);
    const rincian = rincianSkor(tabs, lookup);

    // Simpan cuma item yang BUKAN backed kolom fixed/rasio — itu sudah
    // tersimpan di kolomnya sendiri (mis. Kategori Proyek, item Kinerja).
    const formValueCreates: Prisma.ProyekFormValueCreateManyProyekInput[] =
      toFormValueRows(
        allItems,
        formValues?.filter(
          (f) => !FIXED_ITEM_KEYS.has(f.key) && !nilaiRasio.has(f.key),
        ),
      );

    return { skorEvaluasi, formValueCreates, rincian, itemIds: allItems.map((i) => i.id) };
  }

  /** Preview skor evaluasi tanpa menyimpan apa pun — dipakai form Proyek
   * (create maupun edit) supaya tab Evaluasi ter-update live. */
  async previewEvaluasi(dto: PreviewSkorDto) {
    // Total per kategori dari form (sudah dijumlah frontend); status & standar
    // kategori tetap dibaca dari master.
    const kiriman = dto.perKategori ?? [];
    const paketIndikator = dto.paketIndikator ?? [];
    const master = await this.prisma.kategoriProyek.findMany({
      where: { id: { in: [...kiriman, ...paketIndikator].map((k) => k.kategoriId) } },
    });
    const perKategori = kiriman.flatMap(({ kategoriId, ...ringkas }) => {
      const kategori = master.find((k) => k.id === kategoriId);
      return kategori ? [{ kategori, ringkas }] : [];
    });

    const kegiatanId =
      dto.kegiatanId ??
      (dto.roId
        ? (await this.prisma.rO.findUnique({ where: { id: dto.roId }, select: { kro: { select: { kegiatanId: true } } } }))?.kro.kegiatanId
        : undefined);
    const { skorEvaluasi, rincian } = await this.hitungEvaluasi(
      this.prisma,
      dto,
      kegiatanId,
      perKategori,
      dto.formValues,
      dto.proyekId,
      paketIndikator.map((p) => ({ kategori: master.find((k) => k.id === p.kategoriId), nilai: p.nilai })),
    );

    return { skorEvaluasi, rincian: rincian ?? [] };
  }

  async create(dto: CreateProyekDto, user: any) {
    const userId: string = user?.userId;
    const userRole: string | undefined = user?.role;
    dto.balaiId = balaiAkun(user, dto.balaiId);
    const kegiatanId = kegiatanAkun(user, dto.kegiatanId);
    if (!kegiatanId) throw new BadRequestException('Kegiatan proyek wajib dipilih');
    const tabForm = await this.prisma.formTab.count({
      where: { template: { kegiatanId }, isActive: true },
    });
    if (!tabForm)
      throw new BadRequestException(
        `Form kegiatan ${kegiatanId} belum disusun admin (Master Data › Form Proyek)`,
      );
    for (const p of dto.paket ?? []) cekIsianPaket(p);
    if (dto.paket?.length && userRole !== 'ADMINISTRATOR') {
      const balai = await this.prisma.balai.findUnique({
        where: { id: dto.balaiId },
        select: { isActive: true },
      });
      if (!balai?.isActive) {
        throw new ForbiddenException(
          'Balai ini sedang dinonaktifkan oleh admin, tidak bisa membuat paket baru',
        );
      }
    }

    const proyek = await this.prisma.$transaction(async (tx) => {
      // Kode Proyek & Kode Paket digenerate otomatis, tidak lagi diisi
      // manual — lihat src/common/kode-generator.ts.
      const kodeProyek = await generateKodeProyek(tx);
      const proyekPart = kodeProyek.slice(2);

      await cekRoKegiatan(tx, kegiatanId, (dto.paket ?? []).map((p) => p.roId));
      await cekKategoriKegiatan(tx, kegiatanId, (dto.paket ?? []).map((p) => p.kategoriId));
      const fields = dto.paket?.length
        ? denganTambahan(await fieldTagging(tx, kegiatanId), dto.formValues)
        : [];
      for (const p of dto.paket ?? [])
        await cekTaggingPaket(tx, fields, nilaiProyek(dto, dto.formValues), p);
      await cekIndikatorProyek(tx, kegiatanId, dto.formValues);
      for (const p of dto.paket ?? []) await cekIndikatorPaket(tx, kegiatanId, p);
      for (const p of dto.paket ?? [])
        p.satkerId = await satkerPaket(tx, user, dto.balaiId, p.satkerId);
      // Anggaran semua paket, volume paket UTAMA — rasio Valuasi & saldo.
      const ringkasan = (await Promise.all((dto.paket ?? []).map((p) => ringkasIsian(tx, p)))).flat();
      cekSaldo(dto, ringkasan);
      await cekSaldoKegiatan(tx, kegiatanId, [], (dto.paket ?? []).flatMap((p) => p.alokasi ?? []));
      const perKategori = ringkasPerKategori(ringkasan);
      const kategoriPaket = await tx.kategoriProyek.findMany({
        where: { id: { in: (dto.paket ?? []).flatMap((p) => p.kategoriId ?? []) } },
      });
      const { skorEvaluasi, formValueCreates } = await this.hitungEvaluasi(
        tx,
        dto,
        kegiatanId,
        perKategori,
        dto.formValues,
        undefined,
        (dto.paket ?? []).map((p) => ({
          kategori: kategoriPaket.find((k) => k.id === p.kategoriId),
          nilai: Object.fromEntries((p.formValues ?? []).map((f) => [f.key, f.value])),
        })),
      );

      const paketValues = await Promise.all(
        (dto.paket ?? []).map((p) =>
          paketFormValueRows(tx, p.roId, p.formValues),
        ),
      );

      return tx.proyek.create({
        data: {
          balaiId: dto.balaiId,
          kegiatanId,
          periodeId: await periodeOtomatis(tx, (dto.paket ?? []).map((p) => p.tahunMulai)),
          kodeProyek,
          projectName: dto.projectName,
          kewenangan: (dto.kewenangan ?? 'PUSAT') as any,
          ...lokasiData(dto),
          kebutuhanTanah: dto.kebutuhanTanah ?? false,
          wilayahSungaiId: dto.wilayahSungaiId,
          kegiatanPrioritasId: dto.kegiatanPrioritasId,
          skorEvaluasi,
          formValues: formValueCreates.length
            ? { create: formValueCreates }
            : undefined,
          tahunStudiLayak: dto.tahunStudiLayak,
          statusStudiLayak: dto.statusStudiLayak as any,
          tahunDed: dto.tahunDed,
          statusDed: dto.statusDed as any,
          tahunLarap: dto.tahunLarap,
          statusLarap: dto.statusLarap as any,
          tahunDokumenLingkungan: dto.tahunDokumenLingkungan,
          statusDokumenLingkungan: dto.statusDokumenLingkungan as any,
          sumberUsulanProyek: dto.sumberUsulanProyek,
          sumberUsulanLainnya: dto.sumberUsulanLainnya,
          justifikasiProyek: dto.justifikasiProyek,
          pkpnId: dto.pkpnId,
          indikatorSasaranProgramId: dto.indikatorSasaranProgramId,
          indikatorSasaranKegiatanId: dto.indikatorSasaranKegiatanId,
          tematikRenjaId: dto.tematikRenjaId,
          fkb: dto.fkb ?? [],
          fkw: dto.fkw ?? [],
          mpa: dto.mpa ?? [],
          taggingDinamis: dto.taggingDinamis ?? [],
          catatanPembina: dto.catatanPembina,
          catatanSspsda: dto.catatanSspsda,
          status: 'DRAFT',
          createdById: userId,
          saldoVolumeRo: dto.saldoVolumeRo,
          saldoVolumeIro: dto.saldoVolumeIro,
          satkerBolehUbahPaket: izinSatker(user, dto.satkerBolehUbahPaket),

          paket: dto.paket
            ? {
                create: dto.paket.map((p, idx) => ({
                  kodePaket: `PA${proyekPart}${String(idx + 1).padStart(4, '0')}`,
                  ...kolomPaket(p),
                  ...relasiPaketBaru(p),
                  formValues: paketValues[idx].length
                    ? { create: paketValues[idx] }
                    : undefined,
                })),
              }
            : undefined,
        },
        include: proyekInclude,
      });
    });

    await this.redis.delByPrefix('proyek:list:');
    await catatRiwayat(this.prisma, { proyekId: proyek.id, userId, aksi: 'Proyek dibuat', selaluCatat: true });
    return proyek;
  }

  /** Proyek yang dibuat/ditambah oleh sesi import terakhir user ini. Entri
   * riwayat import ditulis sekaligus (1 createMany = 1 waktu), jadi waktu
   * entri terbaru menandai satu sesi import. */
  private async proyekImportTerakhir(user: any): Promise<string[]> {
    const dariImport: Prisma.RiwayatProyekWhereInput = {
      userId: user.userId,
      OR: [{ aksi: { startsWith: 'Proyek dibuat lewat Import Excel' } }, { aksi: { startsWith: 'Import Excel:' } }],
    };
    const terakhir = await this.prisma.riwayatProyek.findFirst({
      where: dariImport,
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (!terakhir) return [];
    const entri = await this.prisma.riwayatProyek.findMany({
      where: { ...dariImport, createdAt: terakhir.createdAt },
      select: { proyekId: true },
    });
    return entri.map((e) => e.proyekId);
  }

  /** Proyek yang boleh dilihat user (dipakai daftar proyek & ringkasan dashboard). */
  private whereAkses(user: any): Prisma.ProyekWhereInput {
    const where: Prisma.ProyekWhereInput = {};
    // Verifikator (termasuk role turunannya, mis. VERIFIKATOR_7691) melihat
    // semua proyek dalam cakupannya, bukan cuma buatannya sendiri.
    if (
      !LINTAS_KEGIATAN.includes(user.role) &&
      !pemeriksa(user)
    ) {
      where.createdById = user.userId;
    }
    // Role yang terikat 1 kegiatan (mis. operator 7691) tidak boleh melihat
    // proyek kegiatan lain, termasuk VERIFICATOR.
    const scope = filterKegiatan(user);
    if (scope) Object.assign(where, scope);
    return where;
  }

  /**
   * Angka dashboard dihitung di database atas SEMUA proyek yang boleh
   * dilihat user (bukan halaman pertama daftar proyek): jumlah per status,
   * alokasi per tahun & status (paket terhapus tidak ikut), titik lokasi,
   * dan 6 proyek yang terakhir diubah.
   */
  async ringkasan(user: any) {
    const where = this.whereAkses(user);
    const whereAlokasi: Prisma.AlokasiWhereInput = {
      paket: { deletedAt: null, proyek: where },
    };
    const [jumlahProyek, perStatus, alokasi, lokasi, terbaru, periodeAktif] =
      await Promise.all([
        this.prisma.proyek.count({ where }),
        this.prisma.proyek.groupBy({ by: ['status'], where, _count: true }),
        this.prisma.alokasi.groupBy({
          by: ['tahun', 'status'],
          where: whereAlokasi,
          _sum: { total: true, rm: true, rmp: true, pln: true, sbsn: true, kpbu: true },
          orderBy: { tahun: 'asc' },
        }),
        // Peta mini Dashboard: proyek yang sudah punya titik/garis/poligon.
        this.prisma.proyek.findMany({
          where: {
            ...where,
            OR: [
              { latitude: { not: null }, longitude: { not: null } },
              { coordinates: { not: Prisma.AnyNull } },
            ],
          },
          select: {
            id: true,
            projectName: true,
            status: true,
            tipeKoordinat: true,
            latitude: true,
            longitude: true,
            coordinates: true,
          },
        }),
        this.prisma.proyek.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          take: 6,
          select: {
            id: true,
            projectName: true,
            status: true,
            balai: { select: { name: true, shortName: true } },
            periode: { select: { label: true } },
          },
        }),
        this.prisma.periode.findFirst({ where: { isActive: true }, select: { label: true } }),
      ]);
    // "Realisasi belum diisi": paket per tahun (sampai tahun berjalan) di proyek
    // Disetujui yang punya rencana tapi belum punya realisasi.
    // ponytail: dihitung di aplikasi; pindah ke SQL bila paket puluhan ribu.
    const rencanaLalu = await this.prisma.alokasi.findMany({
      where: {
        status: { in: ['RENCANA', 'REALISASI'] },
        tahun: { lte: new Date().getFullYear() },
        paket: { deletedAt: null, proyek: { ...where, status: 'APPROVED' } },
      },
      select: { paketId: true, tahun: true, status: true },
    });
    const adaReal = new Set(rencanaLalu.filter((a) => a.status === 'REALISASI').map((a) => `${a.paketId}:${a.tahun}`));
    const realisasiBelum = rencanaLalu.filter(
      (a) => a.status === 'RENCANA' && !adaReal.has(`${a.paketId}:${a.tahun}`),
    ).length;
    return {
      jumlahProyek,
      perStatus: Object.fromEntries(perStatus.map((s) => [s.status, s._count])),
      alokasi: alokasi.map((a) => ({
        tahun: a.tahun,
        status: a.status,
        total: Number(a._sum.total ?? 0),
        rm: Number(a._sum.rm ?? 0),
        rmp: Number(a._sum.rmp ?? 0),
        pln: Number(a._sum.pln ?? 0),
        sbsn: Number(a._sum.sbsn ?? 0),
        kpbu: Number(a._sum.kpbu ?? 0),
      })),
      lokasi,
      terbaru,
      realisasiBelum,
      periodeAktif: periodeAktif?.label ?? null,
    };
  }

  async findAll(user: any, query: QueryProyekDto) {
    const { status, page = 1, limit = 10, search, periodeId, importTerakhir } =
      query;
    const skip = (page - 1) * limit;

    const cacheKey = `proyek:list:${user.userId}:${user.role}:${user.kegiatanId ?? ''}:${status ?? ''}:${page}:${limit}:${search ?? ''}:${periodeId ?? ''}:${importTerakhir ?? ''}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return cached;

    const where = this.whereAkses(user);
    if (status) where.status = status as any;
    if (periodeId) where.periodeId = Number(periodeId);
    if (search) where.projectName = { contains: search, mode: 'insensitive' };
    if (importTerakhir === '1') where.id = { in: await this.proyekImportTerakhir(user) };

    const [data, total] = await Promise.all([
      this.prisma.proyek.findMany({
        where,
        include: proyekInclude,
        // Urut kode proyek (terkecil dulu); yang belum berkode di akhir.
        orderBy: [
          { kodeProyek: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { createdAt: Prisma.SortOrder.desc },
        ],
        skip,
        take: limit,
      }),
      this.prisma.proyek.count({ where }),
    ]);

    const result = {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };

    await this.redis.setWithPrefix('proyek:list:', cacheKey, result, 60);
    return result;
  }

  async findOne(id: string, user: any) {
    const cacheKey = `proyek:${id}`;
    // Cache dipakai sebagai sumber data, TAPI otorisasi di bawah tetap
    // jalan untuk hasil cache — jangan pernah return lebih awal di sini.
    const proyek: any =
      (await this.redis.get(cacheKey)) ??
      (await this.prisma.proyek.findUnique({
        where: { id },
        include: proyekInclude,
      }));

    if (!proyek) throw new NotFoundException('Proyek tidak ditemukan');

    if (
      !LINTAS_KEGIATAN.includes(user.role) &&
      !pemeriksa(user) &&
      proyek.createdById !== user.userId
    ) {
      throw new ForbiddenException('Anda tidak memiliki akses ke proyek ini');
    }

    // Role terikat kegiatan: proyek di luar kegiatannya tidak boleh dibuka
    // walaupun dia yang membuat (mis. setelah role-nya dipindah).
    if (
      !LINTAS_KEGIATAN.includes(user.role) &&
      user.kegiatanId &&
      proyek.kegiatanId !== user.kegiatanId
    ) {
      throw new ForbiddenException(
        'Proyek ini di luar kegiatan yang Anda tangani',
      );
    }

    // Form kegiatan bisa diubah admin kapan saja — skor selalu mengikuti
    // form yang sekarang; kalau beda dari yang tersimpan, simpan yang baru.
    // Proyek Disetujui: skornya terkunci begitu rinciannya tersimpan.
    if (!skorTerkunci(proyek)) {
      const hasil = await this.hitungTersimpan(id);
      const tersimpan = proyek.skorEvaluasi == null ? null : Number(proyek.skorEvaluasi);
      if (hasil && (hasil.skorEvaluasi !== tersimpan || proyek.status === 'APPROVED')) {
        Object.assign(proyek, await this.simpanSkor(id, hasil));
        await this.invalidateCache(id);
      }
    }

    await this.redis.set(cacheKey, proyek, 300);
    return proyek;
  }

  // ===================== Alur status & pemeriksaan =====================
  // Lihat alur-status.ts & docs-planning/flowchart-alur-status.pdf.

  /** Pindah status + catat jejak dalam satu transaksi. */
  private async ubahStatus(
    id: string,
    user: any,
    status: StatusProyek,
    aksi: AksiPemeriksaan,
    catatan?: string,
  ) {
    const sebelum = await potretProyek(this.prisma, id);
    const statusLama = (await this.prisma.proyek.findUnique({ where: { id }, select: { status: true } }))?.status;
    const [updated] = await this.prisma.$transaction([
      this.prisma.proyek.update({ where: { id }, data: { status }, include: proyekInclude }),
      this.prisma.pemeriksaanProyek.create({
        data: { proyekId: id, aksi, catatan: catatan?.trim() || null, userId: user.userId },
      }),
    ]);
    await this.invalidateCache(id);
    const labelAksi: Record<AksiPemeriksaan, string> = {
      AJUKAN: statusLama === 'DIKEMBALIKAN' ? 'Diajukan ulang' : 'Diajukan',
      SESUAI: 'Pemeriksaan: Sesuai',
      REVISI: 'Pemeriksaan: Perlu revisi',
      SETUJU: 'Disetujui',
      KEMBALIKAN: 'Dikembalikan untuk revisi',
    };
    await catatRiwayat(this.prisma, {
      proyekId: id,
      userId: user.userId,
      aksi: labelAksi[aksi],
      catatan,
      sebelum,
      selaluCatat: true,
    });
    return updated;
  }

  /** Riwayat proyek berlabel (khusus admin, panel kanan detail). */
  async riwayat(id: string, user: any) {
    await this.findOne(id, user);
    return this.prisma.riwayatProyek.findMany({
      where: { proyekId: id },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { user: { select: { name: true, role: { select: { name: true } } } } },
    });
  }

  /** Yang berubah sejak pengembalian terakhir (tabel di Pemeriksaan). */
  async perubahanSejakDikembalikan(id: string, user: any) {
    await this.findOne(id, user);
    const kembali = await this.prisma.pemeriksaanProyek.findFirst({
      where: { proyekId: id, aksi: { in: ['REVISI', 'KEMBALIKAN'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!kembali) return { sejak: null, perubahan: [] };
    const entri = await this.prisma.riwayatProyek.findMany({
      where: { proyekId: id, createdAt: { gt: kembali.createdAt } },
      orderBy: { createdAt: 'asc' },
    });
    // Gabung per kolom: nilai sebelum pertama -> nilai sesudah terakhir.
    const gabung = new Map<string, Perubahan>();
    for (const e of entri)
      for (const p of e.perubahan as unknown as Perubahan[]) {
        if (p.bagian === 'Status') continue;
        const ada = gabung.get(p.key);
        gabung.set(p.key, ada ? { ...ada, kolom: p.kolom, sesudah: p.sesudah } : p);
      }
    return {
      sejak: kembali.createdAt,
      catatan: kembali.catatan,
      perubahan: [...gabung.values()].filter((p) => p.sebelum !== p.sesudah),
    };
  }

  /** Pengisi mengajukan (Draft) atau mengajukan ulang (Dikembalikan). */
  async ajukan(id: string, user: any) {
    const proyek = await this.findOne(id, user);
    if (!['DRAFT', 'DIKEMBALIKAN'].includes(proyek.status))
      throw new BadRequestException(
        `Proyek berstatus ${LABEL_STATUS[proyek.status as StatusProyek]} tidak bisa diajukan`,
      );
    if (!(proyek.paket ?? []).length)
      throw new BadRequestException('Tambahkan minimal satu paket sebelum mengajukan proyek');
    return this.ubahStatus(id, user, 'DIAJUKAN', 'AJUKAN');
  }

  /** Hasil Verifikator/Operator: Sesuai -> Diperiksa; Perlu revisi -> Dikembalikan (catatan wajib). */
  async periksa(id: string, user: any, dto: PeriksaDto) {
    const proyek = await this.findOne(id, user);
    if (proyek.status !== 'DIAJUKAN')
      throw new BadRequestException('Hanya proyek berstatus Diajukan yang bisa diperiksa');
    if (dto.hasil === 'REVISI')
      return this.ubahStatus(id, user, 'DIKEMBALIKAN', 'REVISI', wajibCatatan(dto.catatan));
    return this.ubahStatus(id, user, 'DIPERIKSA', 'SESUAI', dto.catatan);
  }

  /** Keputusan Admin/Super Admin. Admin boleh langsung dari Diajukan (keputusan 20 Okt). */
  async putuskan(id: string, user: any, dto: PutuskanDto) {
    const proyek = await this.findOne(id, user);
    if (dto.hasil === 'SETUJU') {
      if (!['DIAJUKAN', 'DIPERIKSA'].includes(proyek.status))
        throw new BadRequestException('Hanya proyek Diajukan/Diperiksa yang bisa disetujui');
      await this.recalcSkorEvaluasi(id); // skor terakhir, terkunci selama Disetujui
      return this.ubahStatus(id, user, 'APPROVED', 'SETUJU', dto.catatan);
    }
    if (!['DIAJUKAN', 'DIPERIKSA', 'APPROVED'].includes(proyek.status))
      throw new BadRequestException('Proyek ini tidak sedang menunggu keputusan');
    return this.ubahStatus(id, user, 'DIKEMBALIKAN', 'KEMBALIKAN', wajibCatatan(dto.catatan));
  }

  /** Aksi massal: tiap proyek dicek sendiri; yang gagal dilaporkan, tidak membatalkan yang lain. */
  async massal(ids: string[], user: any, jalan: (id: string) => Promise<unknown>) {
    const gagal: { id: string; alasan: string }[] = [];
    let berhasil = 0;
    for (const id of [...new Set(ids)]) {
      try {
        await jalan(id);
        berhasil++;
      } catch (e: any) {
        gagal.push({ id, alasan: e?.response?.message ?? e?.message ?? 'Gagal' });
      }
    }
    return { berhasil, gagal };
  }

  /** Jejak pengajuan/pemeriksaan 1 proyek (terbaru dulu) — banner di detail. */
  async riwayatPemeriksaan(id: string, user: any) {
    await this.findOne(id, user);
    return this.prisma.pemeriksaanProyek.findMany({
      where: { proyekId: id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { user: { select: { name: true, role: { select: { name: true } } } } },
    });
  }

  /** Menu Pemeriksaan: daftar per tab + jumlah tiap tab, dalam cakupan akun. */
  async daftarPemeriksaan(user: any, q: QueryPemeriksaanDto) {
    const scope: Prisma.ProyekWhereInput = { ...(filterKegiatan(user) ?? {}) };
    if (q.kegiatanId) scope.kegiatanId = q.kegiatanId;
    if (q.balaiId) scope.balaiId = Number(q.balaiId);
    const statusTab: Record<string, StatusProyek[]> = {
      perlu: ['DIAJUKAN'],
      keputusan: ['DIPERIKSA'],
      selesai: ['APPROVED', 'DIKEMBALIKAN'],
    };
    const tab = q.tab ?? 'perlu';
    const [jumlah, proyek] = await Promise.all([
      this.prisma.proyek.groupBy({ by: ['status'], where: scope, _count: true }),
      this.prisma.proyek.findMany({
        where: { ...scope, status: { in: statusTab[tab] } },
        take: 300,
        orderBy: { updatedAt: tab === 'selesai' ? 'desc' : 'asc' },
        select: {
          id: true,
          kodeProyek: true,
          projectName: true,
          status: true,
          kegiatanId: true,
          kegiatan: { select: { formTemplate: { select: { tampilSkor: true } } } },
          skorEvaluasi: true,
          balai: { select: { id: true, name: true } },
          paket: {
            where: { deletedAt: null },
            select: { alokasi: { where: { status: 'RENCANA' }, select: { total: true } } },
          },
          pemeriksaan: {
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: {
              aksi: true,
              catatan: true,
              createdAt: true,
              user: { select: { name: true, role: { select: { name: true } } } },
            },
          },
        },
      }),
    ]);
    const n = (s: StatusProyek[]) => jumlah.filter((j) => s.includes(j.status)).reduce((a, j) => a + j._count, 0);
    const data = proyek.map((p) => {
      const ajukan = p.pemeriksaan.filter((x) => x.aksi === 'AJUKAN');
      return {
        id: p.id,
        kodeProyek: p.kodeProyek,
        projectName: p.projectName,
        status: p.status,
        kegiatanId: p.kegiatanId,
        skorEvaluasi: p.skorEvaluasi == null ? null : Number(p.skorEvaluasi),
        tampilSkor: !!p.kegiatan?.formTemplate?.tampilSkor,
        balai: p.balai,
        totalRencana: p.paket.flatMap((k) => k.alokasi).reduce((s, a) => s + Number(a.total), 0),
        diajukanPada: ajukan[0]?.createdAt ?? null,
        // Diajukan ulang = pernah dikembalikan (tabel "yang berubah" di Pemeriksaan).
        diajukanUlang: p.pemeriksaan.some((x) => x.aksi === 'REVISI' || x.aksi === 'KEMBALIKAN'),
        jejak: p.pemeriksaan,
      };
    });
    // Perlu diperiksa & menunggu keputusan: paling lama menunggu di atas.
    if (tab !== 'selesai')
      data.sort((a, b) => +(a.diajukanPada ?? 0) - +(b.diajukanPada ?? 0));
    return {
      jumlah: { perlu: n(statusTab.perlu), keputusan: n(statusTab.keputusan), selesai: n(statusTab.selesai) },
      data,
    };
  }

  async update(id: string, dto: UpdateProyekDto, user: any) {
    const proyek = await this.prisma.proyek.findUnique({
      where: { id },
      include: {
        paket: {
          where: { deletedAt: null },
          orderBy: { createdAt: Prisma.SortOrder.asc },
          include: { ...paketRingkasInclude, formValues: { include: { item: true, option: true } } },
        },
        formValues: { include: { item: true, option: true } },
      },
    });
    if (!proyek) throw new NotFoundException('Proyek tidak ditemukan');
    if (
      !LINTAS_KEGIATAN.includes(user.role) &&
      proyek.createdById !== user.userId
    )
      throw new ForbiddenException('Bukan proyek milik anda');
    cekBolehUbah(proyek.status);
    const sebelum = await potretProyek(this.prisma, id);

    // Kegiatan terkunci setelah proyek dibuat; data lama tanpa kegiatan boleh diisi sekali.
    const kegiatanId = proyek.kegiatanId ?? kegiatanAkun(user, dto.kegiatanId) ?? null;
    // Total per kategori, semua tahun (alokasi RENCANA) — rasio Valuasi.
    const perKategori = ringkasPerKategori(proyek.paket.flatMap(paketRingkasDb));
    cekSaldo({ ...proyek, ...dto }, proyek.paket.flatMap(paketRingkasDb));
    if (proyek.paket.length) {
      // Kolom yang tidak dikirim (undefined) tetap nilai lama.
      const kiriman = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
      const tersimpan = isianTersimpan(proyek.formValues);
      await cekTaggingDihapus(
        this.prisma,
        denganTambahan(await fieldTagging(this.prisma, kegiatanId), tersimpan),
        nilaiProyek(proyek, tersimpan),
        nilaiProyek({ ...proyek, ...kiriman }, dto.formValues),
        proyek.paket,
      );
    }

    await cekIndikatorProyek(this.prisma, kegiatanId, dto.formValues);

    // Skor evaluasi dihitung ulang tiap kali proyek disimpan dari struktur
    // Form Proyek (Master Data) — lihat hitungEvaluasi/form-skor.ts.
    // Bukan $transaction — cuma pembacaan sebelum satu nested-write .update().
    const { skorEvaluasi, formValueCreates, itemIds } = await this.hitungEvaluasi(
      this.prisma,
      { ...proyek, ...dto },
      kegiatanId,
      perKategori,
      dto.formValues,
      id,
      proyek.paket.map(paketSkorDb),
    );

    const updated = await this.prisma.proyek.update({
      where: { id },
      data: {
        // kodeProyek sengaja tidak diikutkan — permanen sejak dibuat.
        skorEvaluasi,
        formValues: {
          deleteMany: itemIds ? { itemId: { in: itemIds } } : {},
          create: formValueCreates,
        },
        balaiId: balaiAkun(user, dto.balaiId),
        kegiatanId: proyek.kegiatanId ? undefined : kegiatanId,
        projectName: dto.projectName,
        kewenangan: dto.kewenangan as any,
        ...lokasiData(dto),
        // Akun Satker cuma boleh ubah saldo kalau saklar izin menyala.
        ...(izinSatker(user, true) === undefined && !proyek.satkerBolehUbahPaket
          ? {}
          : {
              saldoVolumeRo: dto.saldoVolumeRo,
              saldoVolumeIro: dto.saldoVolumeIro,
            }),
        satkerBolehUbahPaket: izinSatker(user, dto.satkerBolehUbahPaket),
        kebutuhanTanah: dto.kebutuhanTanah,
        wilayahSungaiId: dto.wilayahSungaiId,
        kegiatanPrioritasId: dto.kegiatanPrioritasId,
        tahunStudiLayak: dto.tahunStudiLayak,
        statusStudiLayak: dto.statusStudiLayak as any,
        tahunDed: dto.tahunDed,
        statusDed: dto.statusDed as any,
        tahunLarap: dto.tahunLarap,
        statusLarap: dto.statusLarap as any,
        tahunDokumenLingkungan: dto.tahunDokumenLingkungan,
        statusDokumenLingkungan: dto.statusDokumenLingkungan as any,
        sumberUsulanProyek: dto.sumberUsulanProyek,
        sumberUsulanLainnya: dto.sumberUsulanLainnya,
        justifikasiProyek: dto.justifikasiProyek,
        pkpnId: dto.pkpnId,
        indikatorSasaranProgramId: dto.indikatorSasaranProgramId,
        indikatorSasaranKegiatanId: dto.indikatorSasaranKegiatanId,
        tematikRenjaId: dto.tematikRenjaId,
        fkb: dto.fkb,
        fkw: dto.fkw,
        mpa: dto.mpa,
        taggingDinamis: dto.taggingDinamis,
        catatanPembina: dto.catatanPembina,
        catatanSspsda: dto.catatanSspsda,
      },
      include: proyekInclude,
    });
    if (
      dto.formValues &&
      (await this.buangDokumenBaris(id, itemIds, proyek.formValues, formValueCreates as FormValueRow[]))
    )
      updated.dokumenPendukung = await this.prisma.dokumenPendukung.findMany({ where: { proyekId: id } });

    await this.invalidateCache(id);
    await catatRiwayat(this.prisma, { proyekId: id, userId: user.userId, aksi: 'Edit proyek', sebelum });
    return updated;
  }

  /** Pilihan tambahan (nama di rincian) yang dihapus pengisi: dokumennya ikut
   * dihapus, termasuk file yang diunggah untuk baris yang tidak jadi disimpan
   * (id baris baru selalu berawalan "x-"). `itemIds` = kolom yang tampil di
   * form; milik kolom tersembunyi dibiarkan. Mengembalikan jumlah yang dibuang. */
  private async buangDokumenBaris(
    proyekId: string,
    itemIds: string[] | undefined,
    lama: { itemId: string; rincian: unknown }[],
    baru: FormValueRow[],
  ) {
    const kunci = (baris: { itemId: string; rincian?: unknown }[]) =>
      new Set(baris.flatMap((b) => pilihanTambahan(b.rincian).map((o) => `${b.itemId}|${o.value}`)));
    const [dulu, kini] = [kunci(lama), kunci(baru)];
    const dokumen = await this.prisma.dokumenPendukung.findMany({
      where: { proyekId, barisId: { not: null }, formItemId: { in: itemIds ?? [] } },
    });
    const buang = dokumen.filter((d) => {
      const k = `${d.formItemId}|${d.barisId}`;
      return !kini.has(k) && (dulu.has(k) || d.barisId!.startsWith('x-'));
    });
    for (const d of buang) await this.buangDokumen(d);
    return buang.length;
  }

  private async buangDokumen(d: { id: string; filePath: string }) {
    await this.prisma.dokumenPendukung.delete({ where: { id: d.id } });
    await unlink(join(process.cwd(), 'uploads', d.filePath)).catch(
      () => undefined, // file fisik sudah hilang duluan — bukan error fatal
    );
  }

  async remove(id: string, user: any) {
    const proyek = await this.prisma.proyek.findUnique({ where: { id } });
    if (!proyek) throw new NotFoundException('Proyek tidak ditemukan');
    if (
      !LINTAS_KEGIATAN.includes(user.role) &&
      proyek.createdById !== user.userId
    ) {
      throw new ForbiddenException('Bukan proyek milik anda');
    }
    // Admin boleh menghapus kapan saja; pengisi hanya sebelum diajukan.
    if (!LINTAS_KEGIATAN.includes(user.role)) cekBolehUbah(proyek.status);

    await this.prisma.proyek.delete({ where: { id } });
    await this.invalidateCache(id);
    return { message: 'Proyek berhasil dihapus' };
  }

  async tambahDokumen(
    proyekId: string,
    files: Express.Multer.File[],
    userId: string,
    formItemId?: string,
    // Pilihan centang pemilik dokumen (FormItem.lampiran).
    barisId?: string,
  ) {
    const proyek = await this.prisma.proyek.findUnique({
      where: { id: proyekId },
    });
    if (!proyek) throw new NotFoundException('Proyek tidak ditemukan');
    cekBolehUbah(proyek.status);
    const sebelum = await potretProyek(this.prisma, proyekId);
    if (!files?.length) {
      throw new BadRequestException('Tidak ada file yang diupload');
    }

    // create() satu-satu (bukan createMany) supaya baris yang baru dibuat
    // (dengan id-nya) bisa langsung dikembalikan ke frontend.
    const created = await Promise.all(
      files.map((f) =>
        this.prisma.dokumenPendukung.create({
          data: {
            proyekId,
            formItemId,
            barisId: formItemId ? barisId : undefined,
            fileName: f.originalname,
            // Path relatif terhadap folder uploads/ — disajikan statis di
            // /uploads/... (lihat app.useStaticAssets di main.ts).
            filePath: `proyek/${proyekId}/${f.filename}`,
            mimeType: f.mimetype,
            size: f.size,
            uploadedById: userId,
          },
        }),
      ),
    );

    // File yang di-tag ke field UPLOAD di form dinamis mengubah skor
    // evaluasi (lihat hitungEvaluasi) — hitung ulang & simpan.
    if (formItemId) {
      await this.recalcSkorEvaluasi(proyekId);
    }

    await this.invalidateCache(proyekId);
    await catatRiwayat(this.prisma, { proyekId, userId, aksi: 'Tambah dokumen', sebelum });
    return created;
  }

  /** Hitung ulang skorEvaluasi proyek dari data yang SUDAH tersimpan (paket +
   * ProyekFormValue + DokumenPendukung) — dipakai setelah upload file ke
   * field UPLOAD, karena skor awal saat create/update belum tahu file itu
   * (di-upload belakangan, lihat pola staging di proyek-form-dialog.tsx). */
  /** Skor & rincian per tab proyek tersimpan — ditampilkan di tab Evaluasi detail proyek. */
  async skor(id: string, user: any) {
    const proyek = await this.findOne(id, user); // otorisasi sama dengan membuka detail
    if (skorTerkunci(proyek))
      return {
        skorEvaluasi: proyek.skorEvaluasi == null ? null : Number(proyek.skorEvaluasi),
        rincian: proyek.rincianSkor,
      };
    const hasil = await this.hitungTersimpan(id);
    return { skorEvaluasi: hasil?.skorEvaluasi ?? null, rincian: hasil?.rincian ?? [] };
  }

  private async recalcSkorEvaluasi(proyekId: string) {
    const hasil = await this.hitungTersimpan(proyekId);
    if (hasil) await this.simpanSkor(proyekId, hasil);
  }

  private async simpanSkor(id: string, hasil: { skorEvaluasi: number | null; rincian?: RincianTab[] }) {
    const data = { skorEvaluasi: hasil.skorEvaluasi, rincianSkor: hasil.rincian ?? [] };
    await this.prisma.proyek.update({
      where: { id },
      data: { ...data, rincianSkor: data.rincianSkor as unknown as Prisma.InputJsonValue },
    });
    return data;
  }

  /** Hitung skor dari data yang SUDAH tersimpan (paket + ProyekFormValue + DokumenPendukung). */
  private async hitungTersimpan(proyekId: string) {
    const proyek = await this.prisma.proyek.findUnique({
      where: { id: proyekId },
      include: {
        paket: {
          where: { deletedAt: null },
          orderBy: { createdAt: Prisma.SortOrder.asc },
          include: { ...paketRingkasInclude, formValues: { include: { item: true, option: true } } },
        },
        formValues: { include: { item: true, option: true } },
      },
    });
    if (!proyek) return;

    // Total per kategori, semua tahun (alokasi RENCANA) — rasio Valuasi.
    const perKategori = ringkasPerKategori(proyek.paket.flatMap(paketRingkasDb));

    const formValues: FormValueDto[] = proyek.formValues.map((fv) => ({
      key: fv.item.key,
      value: storedValue(fv) as FormValueDto['value'],
      rincian: fv.rincian as FormValueDto['rincian'],
    }));

    return this.hitungEvaluasi(
      this.prisma,
      proyek,
      proyek.kegiatanId,
      perKategori,
      formValues,
      proyekId,
      proyek.paket.map(paketSkorDb),
    );
  }

  async hapusDokumen(docId: string, userId?: string) {
    const dokumen = await this.prisma.dokumenPendukung.findUnique({
      where: { id: docId },
    });
    if (!dokumen) throw new NotFoundException('Dokumen tidak ditemukan');
    const pemilik = await this.prisma.proyek.findUnique({ where: { id: dokumen.proyekId }, select: { status: true } });
    if (pemilik) cekBolehUbah(pemilik.status);
    const sebelum = await potretProyek(this.prisma, dokumen.proyekId);

    await this.buangDokumen(dokumen);
    await this.invalidateCache(dokumen.proyekId);
    await catatRiwayat(this.prisma, { proyekId: dokumen.proyekId, userId, aksi: 'Hapus dokumen', sebelum });
    return { message: 'Dokumen berhasil dihapus' };
  }

  private async invalidateCache(id: string) {
    await this.redis.del(`proyek:${id}`);
    await this.redis.delByPrefix('proyek:list:');
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { cekBolehUbah } from '../proyek/alur-status';
import { DI_LUAR_CAKUPAN, bolehLihat } from '../proyek/akses';
import { SUMBER } from '../saldo-kegiatan/saldo';
import { RealisasiDto } from './dto/realisasi.dto';
import { selaraskanPeriode } from '../proyek/periode';
import { catatRiwayat, potretProyek } from '../proyek/riwayat';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CreatePaketDto } from './dto/create-paket.dto';
import { UpdatePaketDto } from './dto/update-paket.dto';
import {
  kodeProyekBaru,
  kodePaketBaru,
} from '../common/kode-generator';
import { paketFormValueRows } from '../common/form-value-rows';
import { cekIndikatorPaket } from '../proyek/indikator';
import {
  cekPaketDipakai,
  cekTaggingPaket,
  denganTambahan,
  fieldPaket,
  fieldTagging,
  isianTersimpan,
  nilaiProyek,
} from './tagging';
import {
  cekAksesPaket,
  cekKategoriKegiatan,
  cekTahunPaket,
  isiPaket,
  kolomPaket,
  lintasUnit,
  satkerPaket,
  simpanTahunPaket,
  tahunPaketBaru,
} from './paket-data';

const paketDetailInclude = {
  proyek: { select: { id: true, projectName: true, status: true } },
  ...isiPaket,
} satisfies Prisma.PaketInclude;

@Injectable()
export class PaketService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  /** Tagging paket wajib ada di isian proyek, atau paket lain di proyek itu. */
  private async cekTagging(
    tx: Prisma.TransactionClient,
    proyek: { id: string; kegiatanId: string | null },
    paket: { name: string; formValues?: CreatePaketDto['formValues'] },
    paketId?: string,
  ) {
    if (!paket.formValues?.length) return;
    const include = { item: true, option: true };
    const [fields, isian, lama, sekandung] = await Promise.all([
      fieldTagging(tx, proyek.kegiatanId),
      tx.proyekFormValue.findMany({ where: { proyekId: proyek.id }, include }),
      paketId ? tx.paketFormValue.findMany({ where: { paketId }, include }) : [],
      tx.paket.findMany({ where: { proyekId: proyek.id, deletedAt: null }, include: { kategori: true } }),
    ]);
    const tersimpan = isianTersimpan(isian);
    await cekTaggingPaket(
      tx,
      [...denganTambahan(fields, tersimpan), fieldPaket(sekandung, paketId)],
      nilaiProyek(proyek, tersimpan),
      paket,
      isianTersimpan(lama),
    );
  }

  async create(dto: CreatePaketDto, user?: any) {
    const proyek = await this.prisma.proyek.findUnique({
      where: { id: dto.proyekId },
      include: { balai: { select: { isActive: true } } },
    });
    if (!proyek) throw new NotFoundException('Proyek tidak ditemukan');
    // ADMINISTRATOR tidak terkena batasan — flag ini cuma membatasi SATKER
    // balai yang dinonaktifkan admin.
    if (!proyek.balai?.isActive && user?.role !== 'ADMINISTRATOR') {
      throw new ForbiddenException(
        'Balai ini sedang dinonaktifkan oleh admin, tidak bisa membuat paket baru',
      );
    }
    cekAksesPaket(user, proyek);
    cekBolehUbah(proyek.status);
    const sebelum = await potretProyek(this.prisma, proyek.id);

    const result = await this.prisma.$transaction(async (tx) => {
      await cekTahunPaket(tx, proyek.kegiatanId, dto);
      await cekKategoriKegiatan(tx, proyek.kegiatanId, [dto.kategoriId]);
      await this.cekTagging(tx, proyek, dto);
      await cekIndikatorPaket(tx, proyek.kegiatanId, dto);
      dto.satkerId = await satkerPaket(tx, user, proyek.balaiId, dto.satkerId);
      // Kode Proyek seharusnya sudah ada dari saat proyek dibuat — fallback
      // generate di sini cuma jaga-jaga untuk data lama sebelum fitur ini ada.
      const kodeProyek =
        proyek.kodeProyek ??
        (await (async () => {
          const [kode] = await kodeProyekBaru(tx);
          await tx.proyek.update({ where: { id: proyek.id }, data: { kodeProyek: kode } });
          return kode;
        })());
      const [[kodePaket]] = await kodePaketBaru(tx, [[kodeProyek, 1]]);
      const formValues = await paketFormValueRows(tx, proyek.kegiatanId, dto.formValues);

      const paket = await tx.paket.create({
        data: {
          proyekId: dto.proyekId,
          kodePaket,
          ...kolomPaket(dto),
          alokasi: tahunPaketBaru(dto),
          formValues: formValues.length ? { create: formValues } : undefined,
        },
        include: paketDetailInclude,
      });
      await selaraskanPeriode(tx, dto.proyekId);
      return paket;
    });

    await this.redis.gantiVersi('proyek');
    await catatRiwayat(this.prisma, { proyekId: dto.proyekId, userId: user?.userId, aksi: 'Tambah paket', sebelum });
    return result;
  }

  async findOne(id: string, user?: any) {
    const paket = await this.prisma.paket.findUnique({
      where: { id },
      include: paketDetailInclude,
    });
    if (!paket) throw new NotFoundException('Paket tidak ditemukan');
    if (user) {
      const proyek = await this.prisma.proyek.findUniqueOrThrow({ where: { id: paket.proyekId } });
      if (!bolehLihat(user, proyek)) throw new ForbiddenException(DI_LUAR_CAKUPAN);
    }
    return paket;
  }

  private async paketDanProyek(id: string) {
    const paket = await this.prisma.paket.findUnique({
      where: { id },
      include: { proyek: true, kategori: true },
    });
    if (!paket || paket.deletedAt) throw new NotFoundException('Paket tidak ditemukan');
    return paket;
  }

  async update(id: string, dto: UpdatePaketDto, user?: any) {
    const paket = await this.paketDanProyek(id);
    cekAksesPaket(user, paket.proyek, paket.satkerId);
    cekBolehUbah(paket.proyek.status);
    const sebelum = await potretProyek(this.prisma, paket.proyekId);
    // PATCH sebagian: kolom yang tidak dikirim tetap nilai lama.
    const lama = {
      name: paket.name,
      satkerId: paket.satkerId ?? undefined,
      kategoriId: paket.kategoriId ?? undefined,
      lokasiRo: paket.lokasiRo,
      tipeKoordinat: paket.tipeKoordinat ?? undefined,
      latitude: paket.latitude ?? undefined,
      longitude: paket.longitude ?? undefined,
      coordinates: (paket.coordinates as number[][] | null) ?? undefined,
      provinceId: paket.provinceId ?? undefined,
      provinceName: paket.provinceName ?? undefined,
      cityId: paket.cityId ?? undefined,
      cityName: paket.cityName ?? undefined,
      districtId: paket.districtId ?? undefined,
      districtName: paket.districtName ?? undefined,
      villageId: paket.villageId ?? undefined,
      villageName: paket.villageName ?? undefined,
    };
    const isian = {
      ...lama,
      ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)),
    } as UpdatePaketDto & { name: string };

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.alokasi !== undefined) {
        await cekTahunPaket(tx, paket.proyek.kegiatanId, isian);
        await this.cekRencanaVsRealisasi(tx, id, dto.alokasi);
      }
      await cekKategoriKegiatan(tx, paket.proyek.kegiatanId, [isian.kategoriId]);
      if (paket.kategori?.dokumenTeknis && isian.kategoriId !== paket.kategoriId) {
        const baru = await tx.kategoriProyek.findUnique({ where: { id: isian.kategoriId || '' } });
        if (!baru?.dokumenTeknis)
          await cekPaketDipakai(tx, paket, baru ? 'dipindah ke kategori itu' : 'dikosongkan kategorinya');
      }
      await this.cekTagging(tx, paket.proyek, isian, id);
      await cekIndikatorPaket(tx, paket.proyek.kegiatanId, isian);
      isian.satkerId = await satkerPaket(tx, user, paket.proyek.balaiId, isian.satkerId);
      await simpanTahunPaket(tx, id, isian);
      // formValues tidak dikirim = jangan sentuh isian lama.
      const formValues =
        dto.formValues === undefined
          ? undefined
          : {
              deleteMany: {},
              create: await paketFormValueRows(tx, paket.proyek.kegiatanId, dto.formValues),
            };
      const hasil = await tx.paket.update({
        where: { id },
        // kodePaket sengaja tidak diikutkan — dibuat sekali saat create.
        data: { formValues, ...kolomPaket(isian) },
        include: paketDetailInclude,
      });
      await selaraskanPeriode(tx, paket.proyekId);
      return hasil;
    });

    await this.redis.gantiVersi('proyek');
    await catatRiwayat(this.prisma, { proyekId: paket.proyekId, userId: user?.userId, aksi: 'Edit paket', sebelum });
    return updated;
  }

  /** Rencana tidak boleh di bawah realisasi yang sudah diisi (flowchart-realisasi.pdf). */
  private async cekRencanaVsRealisasi(
    tx: Prisma.TransactionClient,
    paketId: string,
    alokasi: NonNullable<UpdatePaketDto['alokasi']>,
  ) {
    const realisasi = await tx.alokasi.findMany({ where: { paketId, status: 'REALISASI' } });
    const salah: string[] = [];
    for (const r of realisasi) {
      const baru = alokasi.find((a) => a.tahun === r.tahun);
      if (!baru) {
        salah.push(`Tahun ${r.tahun} sudah punya realisasi; kosongkan realisasinya dulu sebelum menghapus tahun ini`);
        continue;
      }
      for (const k of SUMBER)
        if (Number(baru[k] ?? 0) < Number(r[k]))
          salah.push(`Rencana ${k.toUpperCase()} ${r.tahun} tidak boleh di bawah realisasinya (Rp ${Number(r[k]).toLocaleString('id-ID')})`);
    }
    if (salah.length) throw new BadRequestException(salah.join('; '));
  }

  /**
   * Isi/ubah realisasi 1 tahun. Admin: semua status. Pengisi: hanya proyek
   * Disetujui & paket yang boleh ia ubah. Tiap sumber dana <= rencananya.
   */
  async simpanRealisasi(id: string, dto: RealisasiDto, user?: any) {
    const paket = await this.paketDanProyek(id);
    if (!lintasUnit(user)) {
      cekAksesPaket(user, paket.proyek, paket.satkerId);
      if (paket.proyek.status !== 'APPROVED')
        throw new ForbiddenException('Realisasi diisi setelah proyek disetujui');
    }
    const rencana = await this.prisma.alokasi.findUnique({
      where: { paketId_tahun_status: { paketId: id, tahun: dto.tahun, status: 'RENCANA' } },
    });
    if (!rencana) throw new BadRequestException(`Tahun ${dto.tahun} tidak ada di rencana paket ini`);
    const sebelum = await potretProyek(this.prisma, paket.proyekId);

    const nilai = Object.fromEntries(SUMBER.map((k) => [k, Number(dto[k] ?? 0)])) as Record<
      (typeof SUMBER)[number],
      number
    >;
    const lebih = SUMBER.filter((k) => nilai[k] > Number(rencana[k])).map(
      (k) =>
        `${k.toUpperCase()} Rp ${nilai[k].toLocaleString('id-ID')} melebihi rencana Rp ${Number(rencana[k]).toLocaleString('id-ID')}`,
    );
    if (lebih.length) throw new BadRequestException(`Realisasi ${dto.tahun}: ${lebih.join('; ')}`);

    const total = SUMBER.reduce((s, k) => s + nilai[k], 0);
    const where = { paketId_tahun_status: { paketId: id, tahun: dto.tahun, status: 'REALISASI' as const } };
    if (total === 0) await this.prisma.alokasi.deleteMany({ where: { paketId: id, tahun: dto.tahun, status: 'REALISASI' } });
    else
      await this.prisma.alokasi.upsert({
        where,
        create: { paketId: id, tahun: dto.tahun, status: 'REALISASI', ...nilai, total },
        update: { ...nilai, total },
      });
    await this.redis.gantiVersi('proyek');
    await catatRiwayat(this.prisma, { proyekId: paket.proyekId, userId: user?.userId, aksi: `Realisasi ${dto.tahun}`, sebelum });
    return this.findOne(id);
  }

  async remove(id: string, user?: any) {
    const paket = await this.paketDanProyek(id);
    cekAksesPaket(user, paket.proyek, paket.satkerId);
    cekBolehUbah(paket.proyek.status);
    await cekPaketDipakai(this.prisma, paket, 'dihapus');
    const sebelum = await potretProyek(this.prisma, paket.proyekId);
    // Soft delete, konsisten dengan Proyek.deletedAt
    await this.prisma.$transaction(async (tx) => {
      await tx.paket.update({ where: { id }, data: { deletedAt: new Date() } });
      await selaraskanPeriode(tx, paket.proyekId);
    });
    await this.redis.gantiVersi('proyek');
    await catatRiwayat(this.prisma, { proyekId: paket.proyekId, userId: user?.userId, aksi: `Hapus paket ${paket.name}`, sebelum });
    return { message: 'Paket berhasil dihapus' };
  }
}

import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PaketAlokasiDto, PaketInputDto } from './dto/create-paket.dto';
import { PaketRingkas } from '../proyek/form-skor';
import { BUKAN_PENGUBAH, DI_LUAR_CAKUPAN, bolehLihat, bolehUbah, type ProyekAkses } from '../proyek/akses';

/**
 * Aturan paket — dipakai POST/PATCH /paket & Buat Proyek supaya isian per
 * tahun & hak akses satker sama di kedua jalur.
 */

const roRingkas = {
  select: {
    id: true,
    code: true,
    name: true,
    satuan: { select: { name: true } },
    kro: { select: { id: true, code: true, name: true, kegiatanId: true } },
  },
};
/** Isi paket yang dibaca detail proyek & daftar proyek. */
export const isiPaket = {
  // RO & indikator tingkat paket: hanya paket lama yang belum punya tahun.
  ro: roRingkas,
  indikatorRo: {
    select: { indikatorRoId: true, satuan: true, indikatorRo: { select: { nama: true } } },
    orderBy: { order: 'asc' },
  },
  satker: { select: { id: true, name: true } },
  kategori: true,
  formValues: { include: { item: true, option: true } },
  alokasi: {
    include: { komponen: true, ro: roRingkas, indikatorRo: { select: { id: true, nama: true } } },
    orderBy: [{ tahun: 'asc' }, { status: 'asc' }],
  },
} satisfies Prisma.PaketInclude;

const SUMBER_DANA = ['rm', 'rmp', 'pln', 'sbsn', 'kpbu'] as const;
export const totalAlokasi = (a: Partial<Record<(typeof SUMBER_DANA)[number], unknown>>) =>
  SUMBER_DANA.reduce((s, k) => s + Number(a[k] ?? 0), 0);

/** Kolom tabel Paket dari isian (paket selalu dikirim utuh dari form). */
export function kolomPaket(dto: PaketInputDto) {
  const titik = (dto.tipeKoordinat ?? 'TITIK') === 'TITIK';
  const latLong = titik && dto.latitude != null && dto.longitude != null;
  const garis = !titik && !!dto.coordinates?.length;
  const tahun = dto.alokasi?.map((a) => a.tahun);
  return {
    name: dto.name,
    satkerId: dto.satkerId || null,
    kategoriId: dto.kategoriId || null,
    lokasiRo: dto.lokasiRo ?? [],
    // Begitu tahunnya diisi, RO tingkat paket (format lama) tidak dipakai lagi.
    ...(tahun && { roId: null, tahunMulai: Math.min(...tahun), tahunSelesai: Math.max(...tahun) }),
    tipeKoordinat: latLong || garis ? ((dto.tipeKoordinat ?? 'TITIK') as any) : null,
    latitude: latLong ? dto.latitude : null,
    longitude: latLong ? dto.longitude : null,
    coordinates: garis ? dto.coordinates : Prisma.DbNull,
    provinceId: dto.provinceId ?? null,
    provinceName: dto.provinceName ?? null,
    cityId: dto.cityId ?? null,
    cityName: dto.cityName ?? null,
    districtId: dto.districtId ?? null,
    districtName: dto.districtName ?? null,
    villageId: dto.villageId ?? null,
    villageName: dto.villageName ?? null,
  };
}

const ANGKA_TAHUN = {
  volumeRo: 'Vol RO',
  volumeIro: 'Vol indikator',
  rm: 'RM',
  rmp: 'RMP',
  pln: 'PLN',
  sbsn: 'SBSN',
  kpbu: 'KPBU',
} as const;
const BATAS_ANGKA = 1e14; // muat di kolom volume maupun rupiah

/** Isian per tahun: minimal satu tahun, tidak kembar, RO milik kegiatan proyek
 * (Kegiatan -> Proyek -> Paket satu jalur), indikator & komponennya milik RO itu. */
export async function cekTahunPaket(
  tx: Prisma.TransactionClient,
  kegiatanId: string | null | undefined,
  { name, alokasi = [] }: Pick<PaketInputDto, 'name' | 'alokasi'>,
) {
  const tolak: (pesan: string) => never = (pesan) => {
    throw new BadRequestException(`Paket "${name}": ${pesan}`);
  };
  if (!alokasi.length) tolak('tambahkan minimal satu tahun pelaksanaan');
  const daftarRo = await tx.rO.findMany({
    where: { id: { in: alokasi.flatMap((a) => a.roId || []) } },
    select: {
      id: true,
      code: true,
      kro: { select: { code: true, kegiatanId: true } },
      komponen: { select: { id: true } },
      indikatorRO: { select: { id: true } },
    },
  });
  const tahun = new Set<number>();
  for (const a of alokasi) {
    const t = `tahun ${a.tahun}`;
    if (a.tahun < 1900 || a.tahun > 2100) tolak(`${t} tidak masuk akal`);
    if (tahun.has(a.tahun)) tolak(`${t} terisi dua kali`);
    tahun.add(a.tahun);
    if (!a.roId) tolak(`RO ${t} belum dipilih`);
    const ro = daftarRo.find((r) => r.id === a.roId) ?? tolak(`RO ${t} tidak ditemukan`);
    if (kegiatanId && ro.kro.kegiatanId !== kegiatanId)
      tolak(
        `RO ${t} (${ro.kro.code}.${ro.code}, kegiatan ${ro.kro.kegiatanId}) bukan bagian kegiatan ${kegiatanId}. Paket untuk kegiatan lain dibuat di proyek lain`,
      );
    if (a.indikatorRoId && !ro.indikatorRO.some((i) => i.id === a.indikatorRoId))
      tolak(`indikator RO ${t} bukan milik RO yang dipilih`);
    if (a.komponenId && !ro.komponen.some((k) => k.id === a.komponenId))
      tolak(`komponen ${t} bukan milik RO yang dipilih`);
    for (const [k, label] of Object.entries(ANGKA_TAHUN)) {
      const v = a[k as keyof typeof ANGKA_TAHUN];
      if (v != null && !(v >= 0 && v < BATAS_ANGKA))
        tolak(`${label} ${t} harus antara 0 dan ${(BATAS_ANGKA - 1).toLocaleString('id-ID')}`);
    }
  }
}

/** Kategori Paket wajib milik kegiatan proyek. */
export async function cekKategoriKegiatan(
  tx: Prisma.TransactionClient,
  kegiatanId: string | null | undefined,
  kategoriIds: (string | undefined)[],
) {
  const ids = [...new Set(kategoriIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  const cocok = await tx.kategoriProyek.count({
    where: { id: { in: ids }, kegiatanId: kegiatanId ?? undefined },
  });
  if (cocok !== ids.length)
    throw new BadRequestException(`Kategori paket bukan bagian kegiatan ${kegiatanId ?? 'proyek ini'}`);
}

// Pemaketan cuma mengisi alokasi RENCANA; realisasi diisi setelah proyek disetujui.
const barisRencana = (a: PaketAlokasiDto) => ({
  tahun: a.tahun,
  status: 'RENCANA' as const,
  roId: a.roId,
  indikatorRoId: a.indikatorRoId || null,
  satuanIro: a.satuanIro || null,
  komponenId: a.komponenId || null,
  outputTarget: a.volumeRo ?? null,
  outcomeTarget: a.volumeIro ?? null,
  rm: a.rm ?? 0,
  rmp: a.rmp ?? 0,
  pln: a.pln ?? 0,
  sbsn: a.sbsn ?? 0,
  kpbu: a.kpbu ?? 0,
  total: totalAlokasi(a),
});

/** Nested create utk paket baru: rincian tiap tahunnya. */
export const tahunPaketBaru = (dto: PaketInputDto) => ({ create: (dto.alokasi ?? []).map(barisRencana) });

/** Edit paket: ganti rincian tiap tahunnya; tahun yang tidak dikirim dibuang
 * (realisasi yang sudah ada tidak disentuh). */
export async function simpanTahunPaket(
  tx: Prisma.TransactionClient,
  paketId: string,
  dto: PaketInputDto,
) {
  if (dto.alokasi === undefined) return;
  await tx.paketIndikatorRo.deleteMany({ where: { paketId } });
  const tahun = dto.alokasi.map((a) => a.tahun);
  await tx.alokasi.deleteMany({
    where: { paketId, status: 'RENCANA', tahun: { notIn: tahun } },
  });
  for (const a of dto.alokasi) {
    const rencana = barisRencana(a);
    await tx.alokasi.upsert({
      where: { paketId_tahun_status: { paketId, tahun: a.tahun, status: 'RENCANA' } },
      create: { paketId, ...rencana },
      update: rencana,
    });
  }
}

/** Ringkasan per tahun dari isian form; jenis komponen, satuan, & kategori
 * dibaca dari master supaya rasio Valuasi saat Buat Proyek sama dengan hitung ulang. */
export async function ringkasIsian(
  tx: Prisma.TransactionClient,
  { alokasi = [], kategoriId }: PaketInputDto,
): Promise<PaketRingkas[]> {
  const [komponen, ro, kategori] = await Promise.all([
    tx.komponen.findMany({
      where: { id: { in: alokasi.flatMap((a) => a.komponenId || []) } },
      select: { id: true, jenis: true },
    }),
    tx.rO.findMany({
      where: { id: { in: alokasi.flatMap((a) => a.roId || []) } },
      select: { id: true, satuan: { select: { name: true } } },
    }),
    kategoriId ? tx.kategoriProyek.findUnique({ where: { id: kategoriId } }) : null,
  ]);
  return alokasi.map((a) => ({
    kategori,
    total: totalAlokasi(a),
    utama: (komponen.find((k) => k.id === a.komponenId)?.jenis ?? 'UTAMA') === 'UTAMA',
    volumeRo: a.volumeRo ?? 0,
    satuanRo: ro.find((r) => r.id === a.roId)?.satuan?.name,
    iro: [{ volume: a.volumeIro ?? 0, satuan: a.satuanIro }],
  }));
}

const LINTAS_UNIT = ['SUPER_ADMIN', 'ADMINISTRATOR'];
export const lintasUnit = (user: any) =>
  LINTAS_UNIT.includes(user?.role) || LINTAS_UNIT.includes(user?.baseRole);

/** Hak ubah paket: sama dengan mengubah proyeknya, kecuali akun Satker yang
 * cuma mengubah paket satkernya sendiri kalau proyek mengizinkan. */
export function cekAksesPaket(
  user: any,
  proyek: ProyekAkses & { satkerBolehUbahPaket: boolean },
  satkerIdPaket?: string | null,
) {
  if (!bolehLihat(user, proyek)) throw new ForbiddenException(DI_LUAR_CAKUPAN);
  if (!user.satkerId || lintasUnit(user)) {
    if (!bolehUbah(user, proyek)) throw new ForbiddenException(BUKAN_PENGUBAH);
    return;
  }
  if (!proyek.satkerBolehUbahPaket)
    throw new ForbiddenException('Balai belum mengizinkan satker mengubah paket proyek ini');
  // undefined = paket baru; paket lama harus milik satker akun ini.
  if (satkerIdPaket !== undefined && satkerIdPaket !== user.satkerId)
    throw new ForbiddenException('Paket ini milik satker lain');
}

/** Akun Satker: satker paket selalu satker akunnya. Lainnya: satker harus
 * milik balai proyek. */
export async function satkerPaket(
  tx: Prisma.TransactionClient,
  user: any,
  balaiId: number,
  satkerId: string | undefined,
) {
  if (user?.satkerId && !lintasUnit(user)) return user.satkerId as string;
  if (!satkerId) return undefined;
  const s = await tx.satker.findUnique({ where: { id: satkerId }, select: { balaiId: true } });
  if (!s || s.balaiId !== balaiId)
    throw new BadRequestException('Satker paket tidak termasuk balai proyek');
  return satkerId;
}

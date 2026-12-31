import { Prisma } from '@prisma/client';

/** Id baris master -> namanya, untuk nilai isian yang menyimpan id (centang
 * dari master). Id yang tidak dikenal tidak ada di hasilnya. */
export async function namaMaster(tx: Prisma.TransactionClient, id: string[]): Promise<Map<string, string>> {
  const q = { where: { id: { in: [...new Set(id)].filter(Boolean) } }, select: { id: true, name: true } };
  if (!q.where.id.in.length) return new Map();
  const semua = await Promise.all([
    tx.sumberUsulanProyek.findMany(q),
    tx.prioritasNasional.findMany(q),
    tx.programPrioritas.findMany(q),
    tx.kegiatanPrioritas.findMany(q),
    tx.sasaranProgram.findMany(q),
    tx.indikatorSasaranProgram.findMany(q),
    tx.sasaranKegiatan.findMany(q),
    tx.indikatorSasaranKegiatan.findMany(q),
    tx.tematikRenja.findMany(q),
    tx.pkpn.findMany(q),
    tx.taggingDinamis.findMany(q),
    tx.wilayahSungai.findMany(q),
    tx.satuan.findMany(q),
  ]);
  return new Map(semua.flat().map((m) => [m.id, m.name]));
}

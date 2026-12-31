import type { Prisma } from '@prisma/client';
import { LINTAS_KEGIATAN, roleEfektif } from '../auth/role';
import { pemeriksa } from './alur-status';

/**
 * Siapa melihat dan mengubah proyek. Tingkat akun: Kegiatan (Pembina) -> Balai
 * -> Satker.
 *
 * Melihat: Admin semua proyek; Pembina, Verifikator, dan Operator semua proyek
 * di kegiatannya; akun Balai dan Satker proyek balainya; akun lain hanya
 * buatannya sendiri.
 * Mengubah isi: pembuatnya, akun Balai pemiliknya, Pembina kegiatannya, atau
 * Admin. Akun Satker hanya paketnya (cekAksesPaket di paket/paket-data.ts).
 */
export interface ProyekAkses {
  createdById: string;
  balaiId: number;
  kegiatanId: string | null;
}

export const DI_LUAR_CAKUPAN = 'Proyek ini di luar cakupan akun Anda';
export const BUKAN_PENGUBAH =
  'Proyek ini hanya bisa diubah pembuatnya, akun balainya, Pembina kegiatannya, atau Admin';

const lintas = (user: any) => LINTAS_KEGIATAN.includes(user?.role);
const semuaDiKegiatan = (user: any) => pemeriksa(user) || roleEfektif(user) === 'ADMINISTRATOR';

/** Saringan Prisma untuk proyek yang boleh dilihat, sama dengan bolehLihat. */
export function cakupanProyek(user: any): Prisma.ProyekWhereInput {
  if (lintas(user)) return {};
  const milik: Prisma.ProyekWhereInput = { createdById: user.userId };
  return {
    ...(user.kegiatanId && { kegiatanId: user.kegiatanId }),
    ...(!semuaDiKegiatan(user) && (user.balaiId ? { OR: [milik, { balaiId: user.balaiId }] } : milik)),
  };
}

export function bolehLihat(user: any, p: ProyekAkses): boolean {
  if (lintas(user)) return true;
  if (!user || (user.kegiatanId && p.kegiatanId !== user.kegiatanId)) return false;
  return semuaDiKegiatan(user) || p.createdById === user.userId || (!!user.balaiId && p.balaiId === user.balaiId);
}

export const bolehUbah = (user: any, p: ProyekAkses): boolean =>
  bolehLihat(user, p) &&
  (lintas(user) ||
    ['ADMINISTRATOR', 'PEMBINA'].includes(roleEfektif(user)!) ||
    p.createdById === user.userId ||
    (!!user.balaiId && !user.satkerId && p.balaiId === user.balaiId));

// Cek mandiri: npx ts-node -T src/proyek/akses.ts
if (require.main === module) {
  const p: ProyekAkses = { createdById: 'a', balaiId: 1, kegiatanId: '7691' };
  const cek = (nama: string, user: any, lihat: boolean, ubah: boolean) => {
    if (bolehLihat(user, p) !== lihat || bolehUbah(user, p) !== ubah) throw new Error(`akses salah: ${nama}`);
  };
  cek('admin', { role: 'ADMINISTRATOR' }, true, true);
  cek('pembina kegiatannya', { role: 'PEMBINA_7691', baseRole: 'PEMBINA', kegiatanId: '7691' }, true, true);
  cek('pembina kegiatan lain', { role: 'PEMBINA_7692', baseRole: 'PEMBINA', kegiatanId: '7692' }, false, false);
  cek('verifikator', { role: 'VERIFIKATOR_7691', baseRole: 'VERIFICATOR', kegiatanId: '7691' }, true, false);
  cek('admin satu kegiatan', { role: 'ADMIN_7692', baseRole: 'ADMINISTRATOR', kegiatanId: '7692' }, false, false);
  cek('pembuat', { role: 'SATKER', userId: 'a' }, true, true);
  cek('pusat lain', { role: 'SATKER', userId: 'b' }, false, false);
  cek('balainya', { role: 'SATKER', userId: 'b', balaiId: 1 }, true, true);
  cek('balai lain', { role: 'SATKER', userId: 'b', balaiId: 2 }, false, false);
  cek('satker balainya', { role: 'SATKER', userId: 'b', balaiId: 1, satkerId: 's' }, true, false);
  cek('balainya, kegiatan lain', { role: 'OPERATOR_7692', baseRole: 'SATKER', kegiatanId: '7692', userId: 'b', balaiId: 1 }, false, false);
  cek('tanpa akun', undefined, false, false);
  console.log('akses OK');
}

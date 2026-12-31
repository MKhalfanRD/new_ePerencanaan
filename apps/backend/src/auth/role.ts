/**
 * Izin di aplikasi ini ditempel ke KODE role (`@Roles('SATKER', ...)`).
 * Supaya role baru yang dibuat lewat UI — mis. `OPERATOR_7691` — tidak
 * langsung ditolak semua endpoint, tiap role boleh menunjuk satu `baseRole`:
 * template izin yang dipinjamnya. `OPERATOR_7691` dengan baseRole `SATKER`
 * lolos di semua `@Roles('SATKER')`, tapi tetap dibatasi ke kegiatannya
 * sendiri lewat `Role.kegiatanId`.
 */

/** Role yang izinnya boleh dipinjam role turunan. */
export const BASE_ROLES = [
  'ADMINISTRATOR',
  'PEMBINA',
  'VERIFICATOR',
  'SATKER',
  'OPERATOR',
  'MONITORING',
  'READONLY',
];

/**
 * Hanya dua role ini yang boleh lintas kegiatan. Sengaja dicek dari kode
 * role aslinya, BUKAN baseRole — kalau tidak, role turunan berbaseRole
 * ADMINISTRATOR ikut lolos dari filter kegiatan.
 */
export const LINTAS_KEGIATAN = ['SUPER_ADMIN', 'ADMINISTRATOR'];

/** Kode role yang dipakai untuk menentukan izin. */
export const roleEfektif = (user: any): string | undefined =>
  user?.baseRole || user?.role;

/** Semua kode izin satu akun. Pembina mengisi sekaligus memeriksa proyek di
 * kegiatannya, jadi izinnya gabungan pengisi dan pemeriksa. */
export const izinRole = (user: any): (string | undefined)[] => {
  const efektif = roleEfektif(user);
  return [user?.role, efektif, ...(efektif === 'PEMBINA' ? ['SATKER', 'VERIFICATOR'] : [])];
};

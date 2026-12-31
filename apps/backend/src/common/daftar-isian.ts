import { BadRequestException } from '@nestjs/common';
import { deepStrictEqual, strictEqual, throws } from 'assert';

/**
 * Isian DAFTAR: tabel beberapa baris di form proyek, mis. "Dokumen teknis".
 * Kolomnya diatur admin (FormItem.konfig). Nilainya = urutan id baris, isinya
 * di ProyekFormValue.rincian, dokumennya di DokumenPendukung.barisId.
 * Aturan sama dengan frontend lib/daftar-isian.ts.
 */
export const JENIS_KOLOM = ['TEKS', 'TAHUN', 'RUPIAH', 'ANGKA'] as const;
export interface KolomDaftar {
  key: string;
  label: string;
  jenis: (typeof JENIS_KOLOM)[number];
  aktif?: boolean;
}
export type IsiBaris = { nama?: string; ket?: string; isi?: Record<string, string | number> };

/** Kolom pertama selalu nama barisnya, disimpan di luar `isi`. */
export const KOLOM_NAMA = 'nama';
export const kolomDaftar = (konfig: unknown): KolomDaftar[] =>
  (konfig as { kolom?: KolomDaftar[] } | null)?.kolom ?? [];

/** "DED bendung (2000)": nama + tahun dari kolom tahun pertama. */
export function namaBaris(konfig: unknown, b: IsiBaris | undefined): string {
  const tahun = kolomDaftar(konfig).find((k) => k.jenis === 'TAHUN' && k.aktif !== false);
  const v = tahun && b?.isi?.[tahun.key];
  return `${b?.nama ?? ''}${v ? ` (${v})` : ''}`;
}

/** Isi satu baris sesuai kolomnya; yang salah ditolak dengan pesan jelas. */
export function rapikanBaris(label: string, konfig: unknown, b: IsiBaris): IsiBaris | null {
  const nama = typeof b?.nama === 'string' ? b.nama.trim().slice(0, 255) : '';
  const isi: Record<string, string | number> = {};
  for (const k of kolomDaftar(konfig).filter((x) => x.key !== KOLOM_NAMA)) {
    const v = typeof b?.isi?.[k.key] === 'string' ? (b.isi[k.key] as string).trim() : b?.isi?.[k.key];
    if (v == null || v === '') continue;
    if (k.jenis === 'TEKS') {
      isi[k.key] = String(v).slice(0, 255);
      continue;
    }
    const n = Number(v);
    const sah = k.jenis === 'TAHUN' ? Number.isInteger(n) && n >= 1900 && n <= 2100 : Number.isFinite(n) && n >= 0;
    if (!sah)
      throw new BadRequestException(
        `${label}, baris "${nama || 'tanpa nama'}": ${k.label} ${k.jenis === 'TAHUN' ? 'harus 4 angka, misalnya 2026' : 'harus angka 0 atau lebih'}`,
      );
    isi[k.key] = n;
  }
  if (nama) return { nama, ...(Object.keys(isi).length && { isi }) };
  if (Object.keys(isi).length) throw new BadRequestException(`${label}: ada baris yang belum diberi nama`);
  return null;
}

const angka = (n: unknown) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 4 });
/** Satu baris dalam satu kalimat, untuk riwayat perubahan. */
export const teksBaris = (konfig: unknown, b: IsiBaris | undefined): string =>
  [
    namaBaris(konfig, b),
    ...kolomDaftar(konfig).flatMap((k) => {
      const v = b?.isi?.[k.key];
      if (v == null || k.jenis === 'TAHUN') return [];
      return [`${k.label} ${k.jenis === 'RUPIAH' ? `Rp ${angka(v)}` : k.jenis === 'ANGKA' ? angka(v) : v}`];
    }),
  ].join(', ');

/** Kolom kiriman admin: nama kolom wajib, kolom pertama selalu nama baris. */
export function rapikanKolom(kiriman: unknown): KolomDaftar[] {
  const kolom = kolomDaftar(kiriman);
  if (!Array.isArray(kolom) || kolom[0]?.key !== KOLOM_NAMA)
    throw new BadRequestException('Kolom pertama harus nama barisnya');
  if (kolom.length > 12) throw new BadRequestException('Paling banyak 12 kolom');
  const kunci = new Set<string>();
  return kolom.map((k, i) => {
    const key = String(k?.key ?? '');
    const label = typeof k?.label === 'string' ? k.label.trim().slice(0, 100) : '';
    if (!/^[A-Za-z][\w-]{0,49}$/.test(key) || kunci.has(key)) throw new BadRequestException('Kolom tidak valid');
    if (!label) throw new BadRequestException('Nama kolom wajib diisi');
    if (!JENIS_KOLOM.includes(k.jenis)) throw new BadRequestException(`Jenis kolom "${label}" tidak dikenal`);
    kunci.add(key);
    return {
      key,
      label,
      jenis: i === 0 ? 'TEKS' : k.jenis,
      ...(i > 0 && k.aktif === false && { aktif: false }),
    };
  });
}

// npx ts-node src/common/daftar-isian.ts
if (require.main === module) {
  const konfig = {
    kolom: [
      { key: 'nama', label: 'Nama', jenis: 'TEKS' },
      { key: 'tahun', label: 'Tahun', jenis: 'TAHUN' },
      { key: 'anggaran', label: 'Anggaran', jenis: 'RUPIAH' },
      { key: 'vol', label: 'Vol output', jenis: 'TEKS' },
    ],
  };
  const b = rapikanBaris('Dokumen teknis', konfig, {
    nama: ' DED bendung ',
    isi: { tahun: '2000', anggaran: 45e6, vol: ' 1 dokumen ', asing: 'x' },
  })!;
  deepStrictEqual(b, { nama: 'DED bendung', isi: { tahun: 2000, anggaran: 45e6, vol: '1 dokumen' } });
  strictEqual(namaBaris(konfig, b), 'DED bendung (2000)');
  strictEqual(teksBaris(konfig, b), 'DED bendung (2000), Anggaran Rp 45.000.000, Vol output 1 dokumen');
  strictEqual(rapikanBaris('x', konfig, { nama: ' ', isi: { vol: '' } }), null);
  throws(() => rapikanBaris('x', konfig, { nama: '', isi: { vol: '1' } }), /belum diberi nama/);
  throws(() => rapikanBaris('x', konfig, { nama: 'a', isi: { tahun: 12 } }), /4 angka/);
  throws(() => rapikanBaris('x', konfig, { nama: 'a', isi: { anggaran: -1 } }), /0 atau lebih/);
  throws(() => rapikanKolom({ kolom: [{ key: 'tahun', label: 'Tahun', jenis: 'TAHUN' }] }), /pertama/);
  throws(() => rapikanKolom({ kolom: [konfig.kolom[0], konfig.kolom[0]] }), /tidak valid/);
  deepStrictEqual(rapikanKolom(konfig), konfig.kolom);
  console.log('daftar OK');
}

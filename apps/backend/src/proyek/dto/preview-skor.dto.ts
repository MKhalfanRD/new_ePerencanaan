import {
  IsInt,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber, IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * 1 baris isian utk FormItem yang TIDAK dibackup kolom Proyek tetap (tab
 * Valuasi/Kinerja & item "Kategori Proyek") — dicocokkan by `key`
 * (FormItem.key), bukan id, supaya tetap valid lintas kegiatan/clone
 * template. `value` string = value opsi terpilih (dropdown) ATAU
 * boolean/angka utk item tanpa opsi (checkbox/fieldbox). `note` = teks
 * tambahan opsional (kolom "fieldbox" di sheet, mis. justifikasi kinerja).
 */
export class FormValueDto {
  @ApiProperty() @IsString() key: string;

  @ApiPropertyOptional()
  @IsOptional()
  // string[] = checkbox multi-pilih dari master.
  // (number | null)[] = [eksisting, pengembangan] field INDIKATOR.
  value?: string | number | boolean | string[] | (number | null)[] | null;

  @ApiPropertyOptional() @IsOptional() @IsString() note?: string;

  // Centang ber-pilihan: {"<nilai pilihan>": {nama, ket}} — lihat Rincian di
  // common/form-value-rows.ts (dirapikan di sana sebelum disimpan).
  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  rincian?: Record<string, { nama?: string; ket?: string }>;
}

/** Total paket 1 kategori: anggaran (A), volume RO (B) & IRO (C) komponen utama. */
export class RingkasKategoriDto {
  @ApiProperty() @IsString() kategoriId: string;
  @ApiProperty() @IsNumber() A: number;
  @ApiProperty() @IsNumber() B: number;
  @ApiProperty() @IsNumber() C: number;
  @ApiProperty({ type: [String] }) @IsArray() @IsString({ each: true }) satuanB: string[];
  @ApiProperty({ type: [String] }) @IsArray() @IsString({ each: true }) satuanC: string[];
}

/** Volume indikator 1 paket — skor Aset dan Kinerja. */
export class PaketIndikatorDto {
  @ApiProperty() @IsString() kategoriId: string;
  @ApiProperty() @IsObject() nilai: Record<string, unknown>;
}

/**
 * Body untuk POST /proyek/preview-skor — hitung skor evaluasi tanpa
 * menyimpan apa pun, dipakai form Proyek supaya tab Evaluasi ter-update
 * live selagi user mengisi tab lain (lihat evaluasi-deteksi.ts).
 */
export class PreviewSkorDto {
  @ApiPropertyOptional({ description: 'Kegiatan proyek (template & bobot skor)' })
  @IsOptional()
  @IsString()
  kegiatanId?: string;

  @ApiPropertyOptional({ description: 'Data lama: kegiatan ditebak dari RO paket pertama bila kegiatanId kosong' })
  @IsOptional()
  @IsString()
  roId?: string;

  @ApiPropertyOptional({ description: 'Nama dari master data Sumber Usulan Proyek' })
  @IsOptional()
  @IsString()
  sumberUsulanProyek?: string;

  // Field teks bawaan yang bisa diberi skor "jika terisi" / jadi pemicu
  // field kondisional.
  @ApiPropertyOptional() @IsOptional() @IsString() sumberUsulanLainnya?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() justifikasiProyek?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  kegiatanPrioritasId?: string;

  @ApiPropertyOptional({ enum: ['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'] })
  @IsOptional()
  @IsEnum(['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'])
  statusStudiLayak?: string;

  @ApiPropertyOptional({ enum: ['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'] })
  @IsOptional()
  @IsEnum(['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'])
  statusDed?: string;

  @ApiPropertyOptional({ enum: ['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'] })
  @IsOptional()
  @IsEnum(['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'])
  statusLarap?: string;

  @ApiPropertyOptional({ enum: ['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'] })
  @IsOptional()
  @IsEnum(['RENCANA', 'SUDAH_ADA', 'TIDAK_PERLU'])
  statusDokumenLingkungan?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  kebutuhanTanah?: boolean;

  @ApiPropertyOptional({ enum: ['PUSAT', 'DAERAH'] })
  @IsOptional()
  @IsEnum(['PUSAT', 'DAERAH'])
  kewenangan?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pkpnId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  indikatorSasaranProgramId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  indikatorSasaranKegiatanId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tematikRenjaId?: string;

  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @IsInt({ each: true }) fkb?: number[];
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @IsInt({ each: true }) fkw?: number[];
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @IsInt({ each: true }) mpa?: number[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  taggingDinamis?: string[];

  // Total paket per Kategori Paket — dipakai rasio Valuasi.
  @ApiPropertyOptional({ type: [RingkasKategoriDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RingkasKategoriDto)
  perKategori?: RingkasKategoriDto[];

  @ApiPropertyOptional({ type: [PaketIndikatorDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaketIndikatorDto)
  paketIndikator?: PaketIndikatorDto[];

  @ApiPropertyOptional({ type: [FormValueDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormValueDto)
  formValues?: FormValueDto[];

  // Proyek yang sedang diedit — dipakai supaya field UPLOAD yang sudah
  // terupload ikut kehitung "terisi" di preview live (lihat DokumenPendukung
  // di hitungEvaluasi). Kosong saat bikin proyek baru.
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  proyekId?: string;
}

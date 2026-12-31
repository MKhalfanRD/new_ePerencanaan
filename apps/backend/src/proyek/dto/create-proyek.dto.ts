import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FormValueDto } from './preview-skor.dto';
import { PaketInputDto } from '../../paket/dto/create-paket.dto';

/** Paket di form Buat Proyek — isian sama dengan POST /paket. */
export class PaketDto extends PaketInputDto {
  @ApiPropertyOptional({ description: 'Penanda sementara dari form, supaya paket lain bisa menunjuknya di tagging' })
  @IsOptional()
  @IsString()
  id?: string;
}

export class CreateProyekDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  balaiId: number;

  @ApiProperty({ example: '7691', description: 'Kegiatan proyek — dikunci setelah proyek dibuat' })
  @IsString()
  kegiatanId: string;

  // kodeProyek & periodeId sengaja tidak ada di sini — diisi otomatis di
  // service (lihat src/common/kode-generator.ts & ./periode.ts).

  @ApiProperty({ example: 'Pembangunan Sumur Air Tanah' })
  @IsString()
  projectName: string;

  @ApiPropertyOptional({ enum: ['PUSAT', 'DAERAH'], default: 'PUSAT' })
  @IsOptional()
  @IsEnum(['PUSAT', 'DAERAH'])
  kewenangan?: string;

  @ApiPropertyOptional({ enum: ['TITIK', 'GARIS', 'POLIGON'] })
  @IsOptional()
  @IsIn(['TITIK', 'GARIS', 'POLIGON'])
  tipeKoordinat?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() provinceId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() provinceName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cityName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() districtId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() districtName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() villageId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() villageName?: string;

  @ApiPropertyOptional({
    description: 'Untuk tipe GARIS/POLIGON, array [[lat,lng],...]',
  })
  @IsOptional()
  coordinates?: number[][];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  longitude?: number;

  // Kesesuaian Proyek — cuma wilayah sungai & kebutuhan tanah.
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  kebutuhanTanah?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  wilayahSungaiId?: string;

  @ApiPropertyOptional({
    description: 'Nama dari master data Sumber Usulan Proyek',
  })
  @IsOptional()
  @IsString()
  sumberUsulanProyek?: string;

  @ApiPropertyOptional({
    description: 'Diisi kalau sumberUsulanProyek = LAINNYA',
  })
  @IsOptional()
  @IsString()
  sumberUsulanLainnya?: string;

  @ApiPropertyOptional({ description: 'Justifikasi/alasan pelaksanaan proyek' })
  @IsOptional()
  @IsString()
  justifikasiProyek?: string;

  // Pemaketan: izin satker ubah paket.
  @ApiPropertyOptional() @IsOptional() @IsBoolean() satkerBolehUbahPaket?: boolean;

  // Relasi
  @ApiPropertyOptional({ type: [PaketDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaketDto)
  paket?: PaketDto[];

  // Isian Form Proyek yang tidak punya kolom sendiri di tabel proyek
  // (Tematik, Riwayat Pekerjaan, Aset dan Kinerja, dst.), lihat FormValueDto.
  @ApiPropertyOptional({ type: [FormValueDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormValueDto)
  formValues?: FormValueDto[];
}

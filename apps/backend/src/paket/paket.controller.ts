import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guard/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaketService } from './paket.service';
import { CreatePaketDto } from './dto/create-paket.dto';
import { UpdatePaketDto } from './dto/update-paket.dto';
import { RealisasiDto } from './dto/realisasi.dto';

@ApiTags('Paket')
@ApiBearerAuth()
@Controller('paket')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PaketController {
  constructor(private readonly paketService: PaketService) {}

  @ApiOperation({ summary: 'Tambah paket ke proyek' })
  @Roles('SATKER', 'ADMINISTRATOR')
  @Post()
  create(@Body() dto: CreatePaketDto, @CurrentUser() user: any) {
    return this.paketService.create(dto, user);
  }

  @ApiOperation({
    summary: 'Detail paket lengkap (nomenklatur, alokasi, lokasi)',
  })
  @Roles('SATKER', 'VERIFICATOR', 'ADMINISTRATOR')
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.paketService.findOne(id, user);
  }

  @ApiOperation({ summary: 'Edit paket' })
  @Roles('SATKER', 'ADMINISTRATOR')
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePaketDto,
    @CurrentUser() user: any,
  ) {
    return this.paketService.update(id, dto, user);
  }

  @ApiOperation({ summary: 'Isi/ubah realisasi 1 tahun (admin semua status, pengisi saat Disetujui)' })
  @Roles('SATKER', 'ADMINISTRATOR')
  @Patch(':id/realisasi')
  simpanRealisasi(@Param('id') id: string, @Body() dto: RealisasiDto, @CurrentUser() user: any) {
    return this.paketService.simpanRealisasi(id, dto, user);
  }

  @ApiOperation({ summary: 'Hapus paket' })
  @Roles('SATKER', 'ADMINISTRATOR')
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.paketService.remove(id, user);
  }
}

import { ArgumentsHost, BadRequestException, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

/** Database menolak karena data dirujuk data lain (P2003): pesan yang bisa
 * dimengerti, bukan "Internal server error". */
@Catch(Prisma.PrismaClientKnownRequestError)
export class DipakaiFilter extends BaseExceptionFilter {
  catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    if (err.code !== 'P2003') return super.catch(err, host);
    const { method, url } = host.switchToHttp().getRequest<{ method: string; url: string }>();
    const hapus = method === 'DELETE' || url.includes('delete');
    super.catch(
      new BadRequestException(
        hapus ? 'Masih dipakai data lain, jadi tidak bisa dihapus' : 'Data yang dipilih sudah tidak ada. Muat ulang halaman ini',
      ),
      host,
    );
  }
}

import { Injectable, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { randomUUID } from 'crypto';

@Injectable()
export class RedisService {
  constructor(@Inject(CACHE_MANAGER) private cache: Cache) {}

  async get<T>(key: string): Promise<T | null> {
    const value = await this.cache.get<T>(key);
    return value !== undefined ? value : null;
  }

  // ttl dalam detik, dikonversi ke milidetik untuk cache-manager v7
  async set(key: string, value: any, ttlSeconds?: number): Promise<void> {
    await this.cache.set(
      key,
      value,
      ttlSeconds ? ttlSeconds * 1000 : undefined,
    );
  }

  async del(key: string): Promise<void> {
    await this.cache.del(key);
  }

  /**
   * Penanda versi sekelompok data, ikut di kunci cache-nya. Begitu datanya
   * berubah (gantiVersi), semua hasil lama tidak terbaca lagi, termasuk hasil
   * baca yang masih berjalan saat perubahannya disimpan.
   */
  async versi(kelompok: string): Promise<string> {
    return (await this.get<string>(`versi:${kelompok}`)) ?? '0';
  }

  async gantiVersi(kelompok: string): Promise<void> {
    // Jauh lebih lama dari umur cache mana pun; setelah lewat, kembali ke '0'.
    await this.set(`versi:${kelompok}`, randomUUID(), 60 * 60 * 24 * 30);
  }
}

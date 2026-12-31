"use client";

import { useEffect, useState } from "react";
import api from "@/lib/api";
import type { SumberDana } from "@/components/proyek/paket-template";

/** Saldo anggaran kegiatan per tahun: pembanding pemakaian, tidak menolak
 * simpanan paket (backend/src/saldo-kegiatan/saldo.ts). */
export type Dana = Record<SumberDana | "total", number>;
export type SaldoNilai = { total: number; alasan?: string | null } & Record<SumberDana, number | null>;
export type SaldoTahun = { tahun: number; saldo: SaldoNilai | null; terpakai: Dana };

export const LABEL_SD: Record<SumberDana, string> = { rm: "RM", rmp: "RMP", pln: "PLN", sbsn: "SBSN", kpbu: "KPBU" };
export const WARNA_SD: Record<SumberDana, string> = {
  rm: "bg-sd-rm",
  rmp: "bg-sd-rmp",
  pln: "bg-sd-pln",
  sbsn: "bg-sd-sbsn",
  kpbu: "bg-sd-kpbu",
};

/** Saldo & pemakaian kegiatan per tahun. */
export function useSaldoKegiatan(
  kegiatanId: string | null | undefined,
  dari: number | undefined,
  sampai: number | undefined,
  aktif = true,
) {
  const [data, setData] = useState<SaldoTahun[] | null>(null);
  useEffect(() => {
    if (!aktif || !kegiatanId || !dari || !sampai) return;
    let batal = false;
    api
      .get<SaldoTahun[]>(`/saldo-kegiatan/${kegiatanId}`, {
        params: { dari, sampai },
      })
      .then((r) => !batal && setData(r.data))
      .catch(() => !batal && setData([]));
    return () => {
      batal = true;
    };
  }, [aktif, kegiatanId, dari, sampai]);
  return data;
}

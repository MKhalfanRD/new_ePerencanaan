"use client";

import { useMemo } from "react";
import { Pencil } from "lucide-react";
import { PetaMini, type LokasiRingkas } from "@/components/map/peta-mini";
import { Button } from "@/components/ui/button";
import { teksLokasi, teksWilayah } from "./paket-template";

type PaketBerlokasi = { id?: string; name: string } & Parameters<typeof teksLokasi>[0] &
  Parameters<typeof teksWilayah>[0];

/** Semua paket satu proyek di satu peta, dengan daftar lokasinya. */
export function PetaPaket<T extends PaketBerlokasi>({
  paket,
  bolehUbah,
  onUbah,
}: {
  paket: T[];
  bolehUbah?: (pk: T) => boolean;
  /** Menerima urutan paketnya. */
  onUbah?: (i: number) => void;
}) {
  // Dibandingkan sebagai teks: peta tidak digambar ulang kalau letaknya sama.
  const letak = JSON.stringify(
    paket.flatMap((p, i) =>
      teksLokasi(p)
        ? [
            {
              id: p.id ?? String(i),
              name: p.name,
              tipeKoordinat: p.tipeKoordinat ?? "TITIK",
              latitude: p.latitude,
              longitude: p.longitude,
              coordinates: p.coordinates,
            },
          ]
        : [],
    ),
  );
  const lokasi = useMemo(() => JSON.parse(letak) as LokasiRingkas[], [letak]);
  return (
    <div className="space-y-3">
      {lokasi.length ? (
        <PetaMini lokasi={lokasi} className="h-72" />
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Belum ada paket yang digambar di peta.
          {onUbah && " Buka paketnya lewat tombol pensil, lalu isi lokasinya."}
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-tier-2 text-left text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                Paket
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Lokasi
              </th>
              {onUbah && (
                <th scope="col" className="w-12 px-2 py-2">
                  <span className="sr-only">Tindakan</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {paket.map((p, i) => {
              const wilayah = teksWilayah(p);
              return (
                <tr key={p.id ?? i} className="border-t align-top">
                  <td className="px-3 py-2.5">{p.name}</td>
                  <td className="px-3 py-2.5">
                    {teksLokasi(p) || <span className="text-warn-ink">Belum ada di peta</span>}
                    {wilayah && <p className="text-xs text-muted-foreground">{wilayah}</p>}
                  </td>
                  {onUbah && (
                    <td className="px-2 py-1.5 text-right">
                      {bolehUbah?.(p) !== false && (
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Ubah lokasi ${p.name}`}
                          onClick={() => onUbah(i)}
                        >
                          <Pencil aria-hidden />
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

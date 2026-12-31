"use client";

import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { namaBiasa } from "@/lib/form-item-width";
import { wilayahApi, type WilayahItem } from "@/lib/wilayah-api";

/** Provinsi sampai desa; pilihan tiap tingkat mengikuti tingkat di atasnya. */
const TINGKAT = [
  { kunci: "province", label: "Provinsi", muat: () => wilayahApi.getProvinces() },
  { kunci: "city", label: "Kota/Kabupaten", muat: (induk: string) => wilayahApi.getRegencies(induk) },
  { kunci: "district", label: "Kecamatan", muat: (induk: string) => wilayahApi.getDistricts(induk) },
  { kunci: "village", label: "Desa/Kelurahan", muat: (induk: string) => wilayahApi.getVillages(induk) },
] as const;
type Kunci = (typeof TINGKAT)[number]["kunci"];
export type WilayahValue = Partial<Record<`${Kunci}${"Id" | "Name"}`, string>>;

const sampaiTingkat = (w: WilayahValue, n: number): WilayahValue =>
  Object.fromEntries(
    TINGKAT.flatMap(({ kunci }, i) =>
      (["Id", "Name"] as const).map((x) => [`${kunci}${x}`, i < n ? w[`${kunci}${x}`] : undefined]),
    ),
  );
/** Wilayah selalu diganti seluruhnya: tingkat yang tidak ada = kosong lagi. */
export const wilayahPenuh = (w: WilayahValue) => sampaiTingkat(w, TINGKAT.length);

export function CascadingWilayah({
  value,
  onChange,
  labels,
}: {
  value: WilayahValue;
  onChange: (value: WilayahValue) => void;
  /** Nama tiap tingkat, bisa diganti admin dari Form Proyek (subLabels). */
  labels?: Partial<Record<Kunci, string>>;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {TINGKAT.map((t, i) => (
        <PilihTingkat
          key={t.kunci}
          label={labels?.[t.kunci] ?? t.label}
          muat={t.muat}
          induk={i ? value[`${TINGKAT[i - 1].kunci}Id`] : ""}
          id={value[`${t.kunci}Id`]}
          nama={value[`${t.kunci}Name`]}
          onPilih={(x) =>
            onChange({ ...sampaiTingkat(value, i), [`${t.kunci}Id`]: x.id, [`${t.kunci}Name`]: x.name })
          }
        />
      ))}
    </div>
  );
}

function PilihTingkat({
  label,
  muat,
  induk,
  id,
  nama,
  onPilih,
}: {
  label: string;
  muat: (induk: string) => Promise<WilayahItem[]>;
  /** Tingkat di atasnya; undefined = belum dipilih. */
  induk: string | undefined;
  id?: string;
  nama?: string;
  onPilih: (x: WilayahItem) => void;
}) {
  const isian = useId();
  const [data, setData] = useState<{ induk: string; daftar: WilayahItem[] } | null>(null);
  useEffect(() => {
    if (induk == null) return;
    let batal = false;
    muat(induk)
      .catch(() => [])
      .then((daftar) => !batal && setData({ induk, daftar }));
    return () => {
      batal = true;
    };
  }, [induk, muat]);
  const daftar = data?.induk === induk ? data?.daftar : undefined;
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={isian}>
        {label}
        {induk != null && !daftar && <Loader2 size={12} className="animate-spin" aria-label="Memuat" />}
      </Label>
      <Select
        value={id || ""}
        disabled={induk == null}
        onValueChange={(x) => {
          const item = daftar?.find((w) => w.id === x);
          if (item) onPilih(item);
        }}
      >
        <SelectTrigger
          id={isian}
          className="h-10 w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1"
        >
          {/* Nama langsung dari nilainya: wilayah yang terisi dari peta masuk
              sebelum daftar pilihannya selesai dimuat. */}
          <SelectValue placeholder={`Pilih ${namaBiasa(label)}`}>{id ? nama : undefined}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {daftar?.map((w) => (
            <SelectItem key={w.id} value={w.id}>
              {w.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

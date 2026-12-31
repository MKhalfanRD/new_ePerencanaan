"use client";

import { useEffect, useState } from "react";
import { FileDown, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { kodeKategori } from "@/lib/form-score";
import { indikatorPaket, itemIndikator } from "@/lib/indikator";
import { rowsForItem } from "@/lib/option-sources";
import { KEY_TAGGING, nilaiProyekTersimpan, taggingProyek, teksTagging } from "@/lib/tagging-paket";
import { useAuthStore } from "@/store/auth";
import type { Paket, Proyek } from "@/types";
import { teksIsian, useIsiUsulan } from "./isi-usulan";
import {
  fromFormValueRows,
  KEY_PER_TAHUN,
  paketSections,
  rencanaPaket,
  teksLokasi,
  teksTahun,
  teksWilayah,
} from "./paket-template";
import type { FormItemNode } from "./proyek-form-dialog";

/** Isian pokok paket: rinciannya tetap tampil walau kosong, juga kalau form
 * kegiatannya belum disusun admin. */
export const ISIAN_POKOK: FormItemNode[] = [
  ["paketSatker", "Satker"],
  ["paketKategori", "Kategori"],
  ["paketLokasi", "Lokasi"],
].map(([key, label]) => ({ id: key, key, label, fieldType: "TEXT", options: [] }));

export type JenisUnduh = "excel" | "pdf";

/** Isi satu proyek mengikuti form kegiatannya. Detail proyek dan file unduhan
 * memakai yang sama, jadi isinya selalu cocok. */
export function useIsiProyek(proyek: Proyek) {
  const user = useAuthStore((s) => s.user);
  const kegiatanId = proyek.kegiatanId ?? proyek.balai?.kegiatanId ?? null;
  const usulan = useIsiUsulan(proyek, kegiatanId);
  const { siap, gagal, sourceData: sumber } = usulan;
  const tabs = usulan.tabs ?? undefined;

  const tagging = taggingProyek(
    tabs,
    nilaiProyekTersimpan(proyek),
    kegiatanId,
    fromFormValueRows(proyek.formValues),
    (proyek.paket ?? [])
      .filter((pk) => pk.kategori?.dokumenTeknis)
      .map((pk) => ({ id: pk.id, name: pk.name, tahun: teksTahun(rencanaPaket(pk).map((a) => a.tahun)) })),
    sumber,
  );
  // Isian paket yang tidak diulang tiap tahun: urut, bernama, dan aktif seperti di form.
  const isianPaket = paketSections(tabs).flatMap((s) => s.items);
  const isiPaket = (pk: Paket) => {
    const isian = fromFormValueRows(pk.formValues);
    const nilai = (key: string) => (key === "paketKategori" ? pk.kategori?.kode : isian[key]?.value);
    const teks = (item: FormItemNode): string | undefined => {
      if (item.key === "paketSatker") return pk.satker?.name;
      if (item.key === "paketKategori") return pk.kategori ? `${kodeKategori(pk.kategori)} · ${pk.kategori.name}` : "";
      if (item.key === "paketLokasi") return [teksLokasi(pk), teksWilayah(pk)].filter(Boolean).join(" · ");
      if (item.key === "paketLokasiRo")
        return (pk.lokasiRo ?? []).map((id) => sumber.provinsi?.find((x) => x.id === id)?.name ?? id).join(", ");
      if (KEY_TAGGING.includes(item.key)) {
        const kode = isian[item.key]?.value;
        return (tagging[item.key]?.pilihan ?? [])
          .filter((o) => Array.isArray(kode) && (kode as unknown[]).includes(o.kode))
          .map(item.key === "paketTagMasalah" ? (o) => o.label : teksTagging)
          .join("; ");
      }
      return teksIsian(item, isian[item.key], rowsForItem(item, sumber, nilai, kegiatanId, isian[item.key]?.value));
    };
    return (isianPaket.length ? isianPaket : ISIAN_POKOK)
      .filter((i) => i.key !== "paketName" && !KEY_PER_TAHUN.has(i.key))
      .map((i) => ({ key: i.key, label: i.label, isi: teks(i) || "" }));
  };
  const indikator = itemIndikator(tabs);
  const isiIndikator = (pk: Paket) =>
    indikatorPaket(indikator, { name: pk.name, kode: pk.kategori?.kode, formValues: fromFormValueRows(pk.formValues) });

  /** Baru boleh dipanggil setelah `siap`. */
  const unduh = async (jenis: JenisUnduh) => {
    try {
      // Ada nama yang tidak terbaca: lebih baik gagal daripada filenya salah.
      if (gagal) throw new Error("data master gagal dimuat");
      const { unduhDetailExcel, unduhDetailPdf } = await import("@/lib/export-detail");
      const teksPaket = {
        isian: (pk: Paket) =>
          isiPaket(pk)
            .filter((x) => x.isi && !ISIAN_POKOK.some((i) => i.key === x.key))
            .map((x) => `${x.label}: ${x.isi}`)
            .join("\n"),
        indikator: (pk: Paket) => isiIndikator(pk).map((i) => `${i.label}: ${i.teks}`).join("\n"),
      };
      (jenis === "excel" ? unduhDetailExcel : unduhDetailPdf)(proyek, usulan.keFile(), teksPaket, user?.name ?? "-");
    } catch (err) {
      console.error("[unduh proyek]", err);
      toast.error("File belum berhasil dibuat. Muat ulang halaman, lalu coba lagi.");
    }
  };
  return { usulan, kegiatanId, tabs, tagging, isianPaket, isiPaket, isiIndikator, siap, unduh };
}

const UNDUHAN = [
  ["excel", "Unduh Excel", FileSpreadsheet],
  ["pdf", "Unduh PDF", FileDown],
] as const;

/** Unduhan detail proyek dari dalam form, isinya yang sudah tersimpan di server. */
export function TombolUnduh({ proyekId }: { proyekId?: string }) {
  const [jenis, setJenis] = useState<JenisUnduh | null>(null);
  const [proyek, setProyek] = useState<Proyek | null>(null);
  const mulai = async (j: JenisUnduh) => {
    setJenis(j);
    try {
      setProyek((await api.get<Proyek>(`/proyek/${proyekId}`)).data);
    } catch {
      toast.error("Data proyek gagal diambil. Coba lagi.");
      setJenis(null);
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {UNDUHAN.map(([j, teks, Ikon]) => (
        <Button key={j} type="button" variant="outline" disabled={!proyekId || !!jenis} onClick={() => mulai(j)}>
          {jenis === j ? <Loader2 className="animate-spin" aria-hidden /> : <Ikon aria-hidden />} {teks}
        </Button>
      ))}
      {jenis && proyek && (
        <Penyusun
          proyek={proyek}
          jenis={jenis}
          onSelesai={() => {
            setJenis(null);
            setProyek(null);
          }}
        />
      )}
    </div>
  );
}

/** Menunggu data master yang dipakai isinya, lalu menyusun filenya sekali. */
function Penyusun({ proyek, jenis, onSelesai }: { proyek: Proyek; jenis: JenisUnduh; onSelesai: () => void }) {
  const { siap, unduh } = useIsiProyek(proyek);
  useEffect(() => {
    if (siap) unduh(jenis).finally(onSelesai);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siap]);
  return null;
}

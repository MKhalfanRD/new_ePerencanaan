"use client";

import { useRef, useState } from "react";
import { AngkaInput } from "@/components/ui/angka-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  idBaru,
  KOLOM_NAMA,
  kolomTampil,
  kosong,
  salahBaris,
  teksSel,
  type KolomDaftar,
} from "@/lib/daftar-isian";
import { subLabel } from "@/lib/option-sources";
import { cn } from "@/lib/utils";
import type { RincianPilihan } from "@/types";
import type { FieldControlItem, FieldControlValue } from "./field-control";
import { KotakDokumen, LihatDokumen, TAUTAN, type DokumenBaris } from "./kotak-dokumen";

const LEBAR_KOLOM: Record<KolomDaftar["jenis"], string> = {
  TEKS: "min-w-28",
  TAHUN: "w-20 min-w-20",
  RUPIAH: "min-w-32 text-right",
  ANGKA: "min-w-24 text-right",
};

/**
 * Isian DAFTAR: tabel yang barisnya ditambah dan diubah di tempat. Kolomnya
 * diatur admin (item.konfig). Isinya langsung masuk ke form selagi diketik,
 * jadi "Selesai" yang terlewat tidak menghilangkan apa pun. Tanpa `onChange`
 * tabelnya hanya untuk dibaca (detail proyek).
 */
export function DaftarIsian({
  item,
  judul,
  value,
  onChange,
  dokumenBaris,
  onUpload,
  onRemoveUpload,
}: {
  item: FieldControlItem;
  judul?: React.ReactNode;
  value?: FieldControlValue;
  onChange?: (patch: FieldControlValue) => void;
  dokumenBaris?: (baris: string) => DokumenBaris | undefined;
  onUpload?: (files: File[], baris: string) => void;
  onRemoveUpload?: (baris: string) => void;
}) {
  const baca = !onChange;
  const kolom = kolomTampil(item.konfig);
  const ids = Array.isArray(value?.value) ? (value.value as string[]) : [];
  const rincian: RincianPilihan = value?.rincian ?? {};
  const salah = (id: string) => salahBaris(item.konfig, rincian[id], !!dokumenBaris?.(id));
  const tidakDipakai = (id: string) => kosong(rincian[id]) && !dokumenBaris?.(id);
  // Baris yang masih salah langsung terbuka saat tabnya dibuka lagi.
  const [diubah, setDiubah] = useState<string | null>(() => ids.find(salah) ?? null);
  // Selagi diketik belum ditegur; baru setelah barisnya mau ditutup.
  const [diperiksa, setDiperiksa] = useState(!!diubah);
  const tombolTambah = useRef<HTMLButtonElement>(null);

  const tanpa = (id: string) => {
    const { [id]: _, ...sisa } = rincian;
    return { value: ids.filter((x) => x !== id), rincian: sisa };
  };
  /** Tutup baris yang sedang diubah; false = masih ada yang salah. */
  const tutup = () => {
    if (diubah && salah(diubah)) {
      setDiperiksa(true);
      return false;
    }
    setDiperiksa(false);
    setDiubah(null);
    return true;
  };
  const buka = (id: string) => {
    if (!tutup()) return;
    if (diubah && tidakDipakai(diubah)) onChange?.(tanpa(diubah));
    setDiubah(id);
  };
  const selesai = () => {
    const id = diubah!;
    if (!tutup()) return;
    if (tidakDipakai(id)) onChange?.(tanpa(id));
    tombolTambah.current?.focus();
  };
  const tambah = () => {
    if (!tutup()) return;
    const id = idBaru();
    onChange?.({ value: [...ids.filter((x) => !tidakDipakai(x)), id], rincian });
    setDiubah(id);
  };
  const hapus = (id: string) => {
    const nama = rincian[id]?.nama;
    const dokumen = dokumenBaris?.(id);
    if (
      !tidakDipakai(id) &&
      !window.confirm(
        `Hapus ${nama ? `"${nama}"` : "baris ini"} dari proyek ini?${dokumen ? " Dokumennya ikut terhapus." : ""}`,
      )
    )
      return;
    onChange?.(tanpa(id));
    if (diubah === id) setDiubah(null);
    setDiperiksa(false);
  };
  const isi = (id: string, k: KolomDaftar, v: string | number | undefined) => {
    const lama = rincian[id] ?? {};
    onChange?.({
      value: ids,
      rincian: {
        ...rincian,
        [id]:
          k.key === KOLOM_NAMA
            ? { ...lama, nama: String(v ?? "") }
            : { ...lama, isi: { ...lama.isi, [k.key]: v ?? "" } },
      },
    });
  };

  const kotak = (id: string, k: KolomDaftar, merah: boolean) => {
    const b = rincian[id];
    const v = k.key === KOLOM_NAMA ? b?.nama : b?.isi?.[k.key];
    const umum = {
      "aria-invalid": merah || undefined,
      className: "h-9 w-full bg-background text-sm text-foreground",
    };
    if (k.jenis === "RUPIAH" || k.jenis === "ANGKA")
      return (
        <AngkaInput
          {...umum}
          desimal={k.jenis === "ANGKA"}
          placeholder={k.jenis === "RUPIAH" ? "Rp" : undefined}
          value={v == null || v === "" ? undefined : Number(v)}
          onChange={(n) => isi(id, k, n)}
        />
      );
    return (
      <Input
        {...umum}
        autoFocus={k.key === KOLOM_NAMA}
        maxLength={k.jenis === "TAHUN" ? 4 : 255}
        inputMode={k.jenis === "TAHUN" ? "numeric" : undefined}
        value={v ?? ""}
        onChange={(e) =>
          isi(id, k, k.jenis === "TAHUN" ? e.target.value.replace(/\D/g, "") : e.target.value)
        }
      />
    );
  };

  /** Baris yang sedang diubah: kotaknya berlabel dan selebar layar, jadi nama
   * panjang tetap terbaca dan di HP tidak perlu digeser. */
  const ubahBaris = (id: string) => {
    const tegur = diperiksa ? salah(id) : null;
    const nama = rincian[id]?.nama || "baris ini";
    return (
      <div
        className="sticky left-0 w-[100cqi] space-y-3 bg-muted/30 p-3"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || e.target.type === "file") return;
          e.preventDefault();
          selesai();
        }}
      >
        <div className="flex flex-wrap items-start gap-3">
          {kolom.map((k) => (
            <label
              key={k.key}
              className={cn(
                "block space-y-1 text-xs text-muted-foreground",
                k.key === KOLOM_NAMA ? "basis-full" : "min-w-32 flex-1",
              )}
            >
              <span className="block">{k.label}</span>
              {kotak(id, k, tegur?.key === k.key)}
              {tegur?.key === k.key && (
                <span role="alert" className="block text-destructive">
                  {tegur.pesan}
                </span>
              )}
            </label>
          ))}
          {item.lampiran && (
            <div className="min-w-48 flex-1 space-y-1">
              <p className="text-xs text-muted-foreground">{subLabel(item, "kolomDokumen")}</p>
              <KotakDokumen
                teks={subLabel(item, "dokumen")}
                untuk={nama}
                d={dokumenBaris?.(id)}
                onUpload={(files) => onUpload?.(files, id)}
                onHapus={() => onRemoveUpload?.(id)}
              />
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-4">
          <button type="button" className={TAUTAN} aria-label={`Hapus ${nama}`} onClick={() => hapus(id)}>
            Hapus
          </button>
          <Button type="button" variant="outline" size="sm" onClick={selesai}>
            Selesai
          </Button>
        </div>
      </div>
    );
  };
  const lebar = kolom.length + (item.lampiran ? 1 : 0) + (baca ? 0 : 1);

  return (
    <div className="space-y-2 pb-3">
      {!baca && (
        <div className="flex items-end justify-between gap-3">
          {judul}
          <Button ref={tombolTambah} type="button" variant="outline" onClick={tambah}>
            {subLabel(item, "tambah")}
          </Button>
        </div>
      )}
      <div className="@container overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm" aria-label={item.label}>
          {/* Yang sedang diubah sudah punya label sendiri. */}
          {(!ids.length || ids.some((id) => id !== diubah)) && (
            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {kolom.map((k) => (
                  <th
                    key={k.key}
                    scope="col"
                    className={cn(
                      "px-3 py-2 font-medium",
                      k.key === KOLOM_NAMA ? "w-2/5 min-w-44" : LEBAR_KOLOM[k.jenis],
                    )}
                  >
                    {k.label}
                  </th>
                ))}
                {item.lampiran && (
                  <th scope="col" className="min-w-24 px-3 py-2 font-medium">
                    {subLabel(item, "kolomDokumen")}
                  </th>
                )}
                {!baca && (
                  <th scope="col" className="w-px px-3 py-2">
                    <span className="sr-only">Tindakan</span>
                  </th>
                )}
              </tr>
            </thead>
          )}
          <tbody className="divide-y">
            {ids.length === 0 && (
              <tr>
                <td colSpan={lebar} className="px-3 py-3 text-muted-foreground">
                  Belum ada isinya.
                </td>
              </tr>
            )}
            {ids.map((id) => {
              if (diubah === id)
                return (
                  <tr key={id}>
                    <td colSpan={lebar} className="p-0">
                      {ubahBaris(id)}
                    </td>
                  </tr>
                );
              const b = rincian[id];
              const d = dokumenBaris?.(id);
              const nama = b?.nama || "baris tanpa nama";
              return (
                <tr key={id} className="align-top">
                  {kolom.map((k) => (
                    <td
                      key={k.key}
                      title={k.jenis === "RUPIAH" ? teksSel(k, b, true) || undefined : undefined}
                      className={cn(
                        "px-3 py-2.5",
                        k.jenis === "TEKS" ? "break-words" : "whitespace-nowrap tabular-nums",
                        (k.jenis === "RUPIAH" || k.jenis === "ANGKA") && "text-right",
                      )}
                    >
                      {teksSel(k, b) || <span className="text-muted-foreground">–</span>}
                    </td>
                  ))}
                  {item.lampiran && (
                    <td className="px-3 py-2.5">
                      {d?.filePath ? (
                        <LihatDokumen d={d} />
                      ) : d ? (
                        <span className="block max-w-32 truncate" title={d.fileName}>
                          {d.memuat ? "Mengunggah…" : d.fileName}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                  )}
                  {!baca && (
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="flex justify-end gap-2.5">
                        <button type="button" className={TAUTAN} aria-label={`Ubah ${nama}`} onClick={() => buka(id)}>
                          Ubah
                        </button>
                        <button type="button" className={TAUTAN} aria-label={`Hapus ${nama}`} onClick={() => hapus(id)}>
                          Hapus
                        </button>
                      </span>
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

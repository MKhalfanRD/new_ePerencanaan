"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { idBaru } from "@/lib/daftar-isian";
import { DAFTAR_PANJANG, subLabel } from "@/lib/option-sources";
import { cn } from "@/lib/utils";
import type { FieldControlItem, FieldControlValue } from "./field-control";
import { KotakDokumen, TAUTAN, type DokumenBaris } from "./kotak-dokumen";

/**
 * Centang ber-pilihan. Bisa ditambah sendiri oleh pengisi
 * (item.tambahSendiri) dan/atau punya keterangan + dokumen per pilihan
 * (item.lampiran). Nama & keterangan disimpan per nilai pilihan di `rincian`,
 * dokumennya di dokumen_pendukung.barisId.
 */
export function PilihanCentang({
  item,
  rows,
  value,
  onChange,
  dokumenBaris,
  onUpload,
  onRemoveUpload,
}: {
  item: FieldControlItem;
  rows: { value: string; label: string }[];
  value?: FieldControlValue;
  onChange?: (patch: FieldControlValue) => void;
  dokumenBaris?: (pilihan: string) => DokumenBaris | undefined;
  onUpload?: (files: File[], pilihan: string) => void;
  onRemoveUpload?: (pilihan: string) => void;
}) {
  const dipilih = Array.isArray(value?.value) ? (value.value as string[]) : [];
  const rincian = value?.rincian ?? {};
  const [baru, setBaru] = useState("");
  const [diubah, setDiubah] = useState<string | null>(null);
  const [cari, setCari] = useState("");

  const semua = [
    ...rows.map((r) => ({ ...r, sendiri: false })),
    ...Object.entries(rincian).flatMap(([id, r]) =>
      r.nama ? [{ value: id, label: r.nama, sendiri: true }] : [],
    ),
  ];
  const tercentang = (id: string) => dipilih.includes(id);
  const isiRincian = (id: string, patch: { nama?: string; ket?: string }) =>
    onChange?.({ rincian: { ...rincian, [id]: { ...rincian[id], ...patch } } });

  // Nama yang sudah ada di daftar cukup dicentang, tidak dibuat dua kali.
  const tambah = () => {
    const nama = baru.trim();
    if (!nama) return;
    const ada = semua.find((r) => r.label.toLowerCase() === nama.toLowerCase());
    const id = ada?.value ?? idBaru();
    onChange?.({
      value: dipilih.includes(id) ? dipilih : [...dipilih, id],
      ...(!ada && { rincian: { ...rincian, [id]: { nama } } }),
    });
    setBaru("");
    setCari("");
  };
  const hapus = (r: { value: string; label: string }) => {
    const ikut = item.lampiran ? " Keterangan dan dokumennya ikut terhapus." : "";
    if (!window.confirm(`Hapus "${r.label}" dari proyek ini?${ikut}`)) return;
    const { [r.value]: _, ...sisa } = rincian;
    onChange?.({ value: dipilih.filter((v) => v !== r.value), rincian: sisa });
  };

  const panjang = semua.length > DAFTAR_PANJANG;
  const kata = cari.trim().toLowerCase();
  const tampil = kata ? semua.filter((r) => r.label.toLowerCase().includes(kata)) : semua;
  const duaKolom = panjang && !item.lampiran && item.width === "FULL";

  return (
    <div className="space-y-2.5 rounded-md border p-3">
      {panjang && (
        <div className="flex h-9 items-center gap-3 rounded-md border bg-background px-3 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          <input
            type="search"
            className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:grayscale"
            placeholder={subLabel(item, "cari")}
            aria-label={`${subLabel(item, "cari")} ${item.label}`}
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          />
          <span className="shrink-0 text-muted-foreground" aria-live="polite">
            {dipilih.length} dari {semua.length} dipilih
          </span>
        </div>
      )}
      {tampil.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {kata ? `Tidak ada pilihan yang memuat “${cari.trim()}”.` : "Belum ada pilihan."}
        </p>
      )}
      <div
        className={cn(
          duaKolom ? "grid gap-x-6 gap-y-2.5 sm:grid-cols-2" : "space-y-2.5",
          // Daftar panjang bergulir di kotaknya sendiri.
          !item.lampiran && semua.length > (duaKolom ? 24 : 12) && "max-h-72 overflow-y-auto",
        )}
      >
        {tampil.map((r) => (
          <div key={r.value} className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {diubah === r.value ? (
                <>
                  <Input
                    autoFocus
                    className="h-9 min-w-0 flex-1 text-sm"
                    maxLength={255}
                    defaultValue={r.label}
                    aria-label={`Ubah ${r.label}`}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      e.currentTarget.blur();
                    }}
                    onBlur={(e) => {
                      const nama = e.target.value.trim();
                      if (nama) isiRincian(r.value, { nama });
                      setDiubah(null);
                    }}
                  />
                  {/* Klik di sini = keluar dari kotak di atas, jadi langsung tersimpan. */}
                  <button type="button" className={TAUTAN}>
                    Selesai
                  </button>
                </>
              ) : (
                <label className="flex min-w-0 cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                    checked={tercentang(r.value)}
                    onChange={(e) =>
                      onChange?.({
                        value: e.target.checked
                          ? [...dipilih, r.value]
                          : dipilih.filter((v) => v !== r.value),
                      })
                    }
                  />
                  <span className="min-w-0 break-words">{r.label}</span>
                </label>
              )}
              {r.sendiri && diubah !== r.value && (
                <>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    Tambahan sendiri
                  </span>
                  <button
                    type="button"
                    className={TAUTAN}
                    aria-label={`Ubah ${r.label}`}
                    onClick={() => setDiubah(r.value)}
                  >
                    Ubah
                  </button>
                  <button
                    type="button"
                    className={TAUTAN}
                    aria-label={`Hapus ${r.label}`}
                    onClick={() => hapus(r)}
                  >
                    Hapus
                  </button>
                </>
              )}
            </div>
            {item.lampiran && tercentang(r.value) && (
              <div className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Input
                  className="h-9 text-sm"
                  maxLength={1000}
                  placeholder={subLabel(item, "keterangan")}
                  aria-label={`${subLabel(item, "keterangan")} ${r.label}`}
                  value={rincian[r.value]?.ket ?? ""}
                  onChange={(e) => isiRincian(r.value, { ket: e.target.value })}
                />
                <KotakDokumen
                  teks={subLabel(item, "dokumen")}
                  untuk={r.label}
                  d={dokumenBaris?.(r.value)}
                  onUpload={(files) => onUpload?.(files, r.value)}
                  onHapus={() => onRemoveUpload?.(r.value)}
                />
              </div>
            )}
          </div>
        ))}
      </div>
      {item.tambahSendiri && (
        <div className="flex gap-2 pt-0.5">
          <Input
            className="h-9 min-w-0 flex-1 text-sm"
            maxLength={255}
            placeholder={subLabel(item, "tambah")}
            aria-label={subLabel(item, "tambah")}
            value={baru}
            onChange={(e) => setBaru(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              tambah();
            }}
            // Yang sudah diketik tidak hilang kalau tombol Tambah terlewat.
            onBlur={tambah}
          />
          <Button
            type="button"
            variant="outline"
            className="h-9 shrink-0"
            disabled={!baru.trim()}
            onClick={tambah}
          >
            Tambah
          </Button>
        </div>
      )}
    </div>
  );
}

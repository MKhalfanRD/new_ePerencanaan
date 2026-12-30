"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import api from "@/lib/api";
import { subLabel } from "@/lib/option-sources";
import type { FieldControlItem, FieldControlValue } from "./field-control";

/** Dokumen 1 pilihan: tersimpan (ada id), ditahan sampai proyek dibuat, atau sedang diunggah. */
export interface DokumenBaris {
  id?: string;
  fileName?: string;
  filePath?: string;
  memuat?: boolean;
}

const TAUTAN = "rounded-sm text-sm font-medium text-primary-ink hover:underline focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Centang ber-pilihan yang bisa ditambah sendiri oleh pengisi
 * (item.tambahSendiri) dan/atau punya keterangan + dokumen per pilihan
 * (item.lampiran). Nama & keterangan disimpan per nilai pilihan di `rincian`,
 * dokumennya di dokumen_pendukung.barisId.
 */
export function PilihanCentang({
  item,
  preview,
  rows,
  value,
  onChange,
  dokumenBaris,
  onUpload,
  onRemoveUpload,
}: {
  item: FieldControlItem;
  /** Kanvas admin: bentuknya saja, tidak bisa diisi. */
  preview: boolean;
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

  const semua = [
    ...rows.map((r) => ({ ...r, sendiri: false })),
    ...Object.entries(rincian).flatMap(([id, r]) =>
      r.nama ? [{ value: id, label: r.nama, sendiri: true }] : [],
    ),
  ];
  // Kanvas: pilihan pertama dicontohkan tercentang supaya kolomnya terlihat.
  const tercentang = (id: string) =>
    preview ? !!item.lampiran && id === rows[0]?.value : dipilih.includes(id);
  const isiRincian = (id: string, patch: { nama?: string; ket?: string }) =>
    onChange?.({ rincian: { ...rincian, [id]: { ...rincian[id], ...patch } } });

  // Nama yang sudah ada di daftar cukup dicentang, tidak dibuat dua kali.
  const tambah = () => {
    const nama = baru.trim();
    if (!nama) return;
    const ada = semua.find((r) => r.label.toLowerCase() === nama.toLowerCase());
    // crypto.randomUUID tidak tersedia di http biasa.
    const id = ada?.value ?? `x-${Math.random().toString(36).slice(2, 10)}`;
    onChange?.({
      value: dipilih.includes(id) ? dipilih : [...dipilih, id],
      ...(!ada && { rincian: { ...rincian, [id]: { nama } } }),
    });
    setBaru("");
  };
  const hapus = (r: { value: string; label: string }) => {
    const ikut = item.lampiran ? " Keterangan dan dokumennya ikut terhapus." : "";
    if (!window.confirm(`Hapus "${r.label}" dari proyek ini?${ikut}`)) return;
    const { [r.value]: _, ...sisa } = rincian;
    onChange?.({ value: dipilih.filter((v) => v !== r.value), rincian: sisa });
  };

  const kotakDokumen = (r: { value: string; label: string }) => {
    const d = dokumenBaris?.(r.value);
    if (d?.memuat)
      return (
        <p className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm text-muted-foreground">
          <Loader2 size={14} className="animate-spin" aria-hidden /> Mengunggah…
        </p>
      );
    if (d?.fileName)
      return (
        <div className="flex h-9 min-w-0 items-center gap-2.5 rounded-md border px-3">
          <span className="min-w-0 flex-1 truncate text-sm" title={d.fileName}>
            {d.fileName}
          </span>
          {d.filePath && (
            <a
              href={`${api.defaults.baseURL}/uploads/${d.filePath}`}
              target="_blank"
              rel="noreferrer"
              className={TAUTAN}
              aria-label={`Lihat ${d.fileName}`}
            >
              Lihat
            </a>
          )}
          <button
            type="button"
            className={TAUTAN}
            aria-label={`Hapus dokumen ${d.fileName}`}
            onClick={() =>
              window.confirm(`Hapus dokumen "${d.fileName}"?`) && onRemoveUpload?.(r.value)
            }
          >
            Hapus
          </button>
        </div>
      );
    return (
      <label className="relative flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium text-primary-ink hover:bg-muted/40 focus-within:outline-2 focus-within:outline-ring">
        <span className="min-w-0 truncate">{subLabel(item, "dokumen")}</span>
        <input
          type="file"
          className="sr-only"
          disabled={preview}
          aria-label={`${subLabel(item, "dokumen")} ${r.label}`}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) onUpload?.(files, r.value);
            e.target.value = "";
          }}
        />
      </label>
    );
  };

  return (
    <div className="space-y-2.5 rounded-md border p-3">
      {semua.length === 0 && <p className="text-sm text-muted-foreground">Belum ada pilihan.</p>}
      {semua.map((r) => (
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
                  disabled={preview}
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
                disabled={preview}
                placeholder={subLabel(item, "keterangan")}
                aria-label={`${subLabel(item, "keterangan")} ${r.label}`}
                value={rincian[r.value]?.ket ?? ""}
                onChange={(e) => isiRincian(r.value, { ket: e.target.value })}
              />
              {kotakDokumen(r)}
            </div>
          )}
        </div>
      ))}
      {item.tambahSendiri && (
        <div className="flex gap-2 pt-0.5">
          <Input
            className="h-9 min-w-0 flex-1 text-sm"
            maxLength={255}
            disabled={preview}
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
            disabled={preview || !baru.trim()}
            onClick={tambah}
          >
            Tambah
          </Button>
        </div>
      )}
    </div>
  );
}

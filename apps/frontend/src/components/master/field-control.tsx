"use client";

import type { RincianPilihan } from "@/types";
import { useEffect } from "react";
import { Paperclip, Upload } from "lucide-react";
import { OPTION_SOURCES } from "@/lib/option-sources";
import { petunjukDiBawah, petunjukPilih } from "@/lib/form-item-width";
import {
  SUMBER_RASIO,
  SIMBOL_OPERATOR,
  fmtSkor,
  kunciStandar,
  type RasioConfig,
} from "@/lib/form-score";
import { NamaIsian } from "./nama-isian";
import { PilihanCentang, type DokumenBaris } from "./pilihan-centang";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * SATU sumber kebenaran untuk bentuk sebuah isian Form Proyek: form proyek,
 * dialog paket, dan halaman Master Data › Form Proyek (di sana dibungkus
 * IsiMati supaya hanya namanya yang bisa diklik).
 */

const NONE = "__FIELD_CONTROL_NONE__";

function FieldLabel({ item }: { item: FieldControlItem }) {
  return (
    <Label>
      <NamaIsian item={item} />
      {item.required && <span className="text-destructive"> *</span>}
    </Label>
  );
}

/** Petunjuk isian yang tidak punya kotak teks (centang, tanggal, peta, tabel). */
export const PetunjukBawah = ({
  item,
}: {
  item: { key: string; fieldType: string; petunjuk?: string | null };
}) =>
  item.petunjuk && petunjukDiBawah(item) ? (
    <p className="text-xs text-muted-foreground">{item.petunjuk}</p>
  ) : null;

export interface FieldControlOption {
  id: string;
  value: string;
  label: string;
  isActive?: boolean;
  score?: number | null;
}
export interface FieldControlItem {
  id: string;
  key: string;
  label: string;
  fieldType: string;
  thresholdValue?: number | null;
  options: FieldControlOption[];
  // Teks di kotak yang masih kosong (lihat PetunjukBawah untuk yang lain).
  petunjuk?: string | null;
  required?: boolean;
  // Sumber pilihan dari tabel master (lihat lib/option-sources.tsx) — kalau
  // ada, pilihan diambil dari `sourceRows`, bukan item.options.
  optionSource?: string | null;
  // Field RASIO (lihat lib/form-score.ts teksRasio).
  rasio?: RasioConfig | null;
  // Centang ber-pilihan: pengisi boleh menambah pilihan sendiri / tiap
  // pilihan punya keterangan & dokumen (lihat pilihan-centang.tsx).
  tambahSendiri?: boolean;
  lampiran?: boolean;
  subLabels?: Record<string, string> | null;
}
export type FieldControlValue = {
  // string[] = checkbox multi-pilih; (number|null)[] = [eksisting, pengembangan] indikator.
  value?: string | boolean | number | string[] | (number | null)[];
  note?: string;
  // Per nilai pilihan centang: nama (pilihan tambahan sendiri) & keterangan.
  rincian?: RincianPilihan;
};

/** Centang berupa daftar pilihan (bukan satu kotak ya/tidak). */
export const centangBanyak = (
  item: Pick<FieldControlItem, "optionSource" | "tambahSendiri"> & { options: unknown[] },
) => !!item.optionSource || !!item.tambahSendiri || item.options.length > 0;

export function FieldControl({
  item,
  value,
  onChange,
  uploadedFileName,
  uploading,
  onUpload,
  onRemoveUpload,
  dokumenBaris,
  sourceRows,
  disabled,
}: {
  item: FieldControlItem;
  value?: FieldControlValue;
  onChange?: (patch: FieldControlValue) => void;
  // Khusus fieldType UPLOAD — parent (proyek-form-dialog.tsx) yang menyimpan
  // file itu sendiri (langsung atau ditahan dulu), bukan lewat value/onChange
  // seperti field lain, supaya tidak nyasar ke formValues/skor evaluasi
  // (lihat proyek.service.ts hitungEvaluasi — UPLOAD dicek dari
  // DokumenPendukung, bukan formValues).
  uploadedFileName?: string | null;
  uploading?: boolean;
  // `pilihan` terisi = dokumen milik satu pilihan centang (item.lampiran).
  onUpload?: (files: File[], pilihan?: string) => void;
  onRemoveUpload?: (pilihan?: string) => void;
  dokumenBaris?: (pilihan: string) => DokumenBaris | undefined;
  sourceRows?: { value: string; label: string }[];
  // Pilihan terkunci (mis. balai akun, kegiatan proyek yang sudah dibuat).
  disabled?: boolean;
}) {
  // Sumber bertingkat (Satuan RO ikut RO, dst.): nilai yang tidak ada lagi
  // di pilihan (induknya diganti) dikosongkan; satu-satunya pilihan sumber
  // autoPick langsung terisi. sourceRows undefined = data belum dimuat.
  const def = item.optionSource ? OPTION_SOURCES[item.optionSource] : undefined;
  const rowsKey = sourceRows?.map((r) => r.value).join("|");
  const nilaiKey = JSON.stringify(value?.value ?? null);
  useEffect(() => {
    if (!def?.rowsBy || !sourceRows || !onChange) return;
    const ada = new Set(sourceRows.map((r) => r.value));
    const v = value?.value;
    if (Array.isArray(v)) {
      const sisa = (v as string[]).filter((x) => ada.has(x) || value?.rincian?.[x]?.nama);
      if (sisa.length !== v.length) onChange({ value: sisa });
    } else if (v != null && v !== "" && !ada.has(String(v))) {
      onChange({ value: undefined });
    } else if ((v == null || v === "") && def.autoPick && sourceRows.length === 1) {
      onChange({ value: sourceRows[0].value });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsKey, nilaiKey]);

  // Rasio Valuasi dihitung otomatis per Kategori Paket (form pengisi:
  // ValuasiPerKategori). Di sini rumusnya, untuk halaman Form Proyek.
  if (item.fieldType === "RASIO") {
    const sumber = (h?: string) => (h && SUMBER_RASIO[h]) || "?";
    const kunci = kunciStandar(item.rasio);
    return (
      <div className="space-y-2">
        <FieldLabel item={item} />
        <div className="space-y-1 rounded-lg border border-input bg-background px-3 py-2 text-xs text-muted-foreground">
          <p className="text-foreground">
            {sumber(item.rasio?.pembilang)} : {sumber(item.rasio?.penyebut)}
          </p>
          <p>
            Terpenuhi kalau {SIMBOL_OPERATOR[item.rasio?.operator ?? "<"]}{" "}
            {kunci
              ? `standar ${kunci.toUpperCase()} di Kategori Paket`
              : fmtSkor(item.thresholdValue ?? 0)}
          </p>
        </div>
      </div>
    );
  }

  switch (item.fieldType) {
    case "DROPDOWN": {
      const activeOptions =
        sourceRows || item.optionSource
          ? (sourceRows ?? []).map((r) => ({ id: r.value, ...r }))
          : // Yang disembunyikan tetap terbaca kalau sudah telanjur dipilih.
            item.options.filter((o) => o.isActive !== false || o.value === value?.value);
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Select
            disabled={disabled}
            value={(value?.value as string) ?? ""}
            onValueChange={(v) =>
              onChange?.({ value: v === NONE ? undefined : v })
            }
          >
            <SelectTrigger className="h-10 w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1">
              <SelectValue placeholder={petunjukPilih(item)} />
            </SelectTrigger>
            <SelectContent>
              {!item.required && <SelectItem value={NONE}>— Tidak ada —</SelectItem>}
              {activeOptions.map((o) => (
                <SelectItem key={o.id} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      );
    }
    case "CHECKBOX":
      if (centangBanyak(item)) {
        // Centang multi-pilih: dari baris master atau pilihan ketik sendiri.
        const picked = Array.isArray(value?.value) ? (value.value as string[]) : [];
        const rows = item.optionSource
          ? (sourceRows ?? [])
          : item.options
              .filter((o) => o.isActive !== false || picked.includes(o.value))
              .map((o) => ({ value: o.value, label: o.label }));
        return (
          <div className="space-y-2">
            <FieldLabel item={item} />
            <PilihanCentang
              item={item}
              rows={rows}
              value={value}
              onChange={onChange}
              dokumenBaris={dokumenBaris}
              onUpload={onUpload}
              onRemoveUpload={onRemoveUpload}
            />
          </div>
        );
      }
      return (
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4 accent-primary"
            checked={!!value?.value}
            onChange={(e) => onChange?.({ value: e.target.checked })}
          />
          <span>
            <NamaIsian item={item} />
            {item.required && <span className="text-destructive"> *</span>}
          </span>
        </label>
      );
    case "FIELDBOX":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Textarea
            placeholder={item.petunjuk ?? undefined}
            value={(value?.value as string) ?? ""}
            onChange={(e) => onChange?.({ value: e.target.value })}
          />
        </div>
      );
    case "UPLOAD":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          {uploadedFileName ? (
            <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 truncate">
                <Paperclip size={13} className="shrink-0 text-muted-foreground" />
                {uploadedFileName}
              </span>
              {onRemoveUpload && (
                <button
                  type="button"
                  className="shrink-0 text-destructive text-[11px] hover:underline"
                  onClick={() => onRemoveUpload()}
                >
                  Hapus
                </button>
              )}
            </div>
          ) : (
            <label className="flex cursor-pointer items-center gap-2 rounded-md border-2 border-dashed px-3 py-3 text-[11px] text-muted-foreground hover:bg-muted/40">
              {uploading ? (
                "Mengunggah…"
              ) : (
                <>
                  <Upload size={14} className="shrink-0" />
                  {item.petunjuk ?? "Klik untuk unggah dokumen"}
                </>
              )}
              <input
                type="file"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length) onUpload?.(files);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      );
    case "DATE":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Input
            type="date"
            className="h-10"
            value={(value?.value as string) ?? ""}
            onChange={(e) => onChange?.({ value: e.target.value })}
          />
        </div>
      );
    case "NUMBER":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Input
            type="number"
            placeholder={item.petunjuk ?? "0"}
            className="h-10"
            value={(value?.value as number) ?? ""}
            onChange={(e) =>
              onChange?.({
                value: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </div>
      );
    default: // TEXT
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Input
            className="h-10"
            placeholder={item.petunjuk ?? undefined}
            value={(value?.value as string) ?? ""}
            onChange={(e) => onChange?.({ value: e.target.value })}
          />
        </div>
      );
  }
}

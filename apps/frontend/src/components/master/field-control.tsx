"use client";

import { pengembanganDiProyek, type KonfigIndikator } from "@/lib/indikator";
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
 * SATU sumber kebenaran untuk bentuk sebuah field Form Proyek — dipakai
 * DUA tempat:
 *  - Kanvas Master Data (`form-proyek-tab.tsx`), mode="preview": SAMA PERSIS
 *    markup-nya dengan mode="fill" (label, ukuran input, spacing) — cuma
 *    dikunci `disabled` & tidak terikat value sungguhan, supaya admin lihat
 *    bentuk asli field, bukan versi mini terpisah.
 *  - Form "Buat Proyek" (`proyek-form-dialog.tsx`), mode="fill": kontrol
 *    interaktif nyata, terikat ke formValuesMap.
 *
 * Kalau dua mode ini render markup BEDA per fieldType, kanvas admin akan
 * selalu terasa "beda" dari form asli — makanya tiap case di bawah cuma satu
 * definisi JSX, beda dikit lewat `disabled`/`value` sesuai mode.
 */

const NONE = "__FIELD_CONTROL_NONE__";

function FieldLabel({ item }: { item: FieldControlItem }) {
  return (
    <Label>
      {item.label}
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
  // Field INDIKATOR (lihat lib/indikator.ts).
  indikator?: KonfigIndikator | null;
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
  mode,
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
  mode: "preview" | "fill";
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
  const preview = mode === "preview";

  // Sumber bertingkat (Satuan RO ikut RO, dst.): nilai yang tidak ada lagi
  // di pilihan (induknya diganti) dikosongkan; satu-satunya pilihan sumber
  // autoPick langsung terisi. sourceRows undefined = data belum dimuat.
  const def = item.optionSource ? OPTION_SOURCES[item.optionSource] : undefined;
  const rowsKey = sourceRows?.map((r) => r.value).join("|");
  const nilaiKey = JSON.stringify(value?.value ?? null);
  useEffect(() => {
    if (preview || !def?.rowsBy || !sourceRows || !onChange) return;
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
  }, [rowsKey, nilaiKey, preview]);

  // Rasio Valuasi — dihitung otomatis per Kategori Paket (form user:
  // ValuasiPerKategori). Di sini cuma kartu rumus utk kanvas admin.
  if (item.fieldType === "RASIO") {
    const sumber = (h?: string) =>
      h ? `${h} · ${SUMBER_RASIO[h]?.split(" (")[0] ?? h}` : "?";
    const kunci = kunciStandar(item.rasio);
    return (
      <div className="space-y-2">
        <FieldLabel item={item} />
        <div className="space-y-1 rounded-md border border-dashed bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <p>
            Dihitung per kategori paket Utama: {sumber(item.rasio?.pembilang)} :{" "}
            {sumber(item.rasio?.penyebut)}
          </p>
          <p className="text-[11px]">
            Lolos kalau hasil {SIMBOL_OPERATOR[item.rasio?.operator ?? "<"]}{" "}
            {kunci
              ? `standar ${kunci.toUpperCase()} di Kategori Paket`
              : fmtSkor(item.thresholdValue ?? 0)}
          </p>
        </div>
      </div>
    );
  }

  // Indikator Aset dan Kinerja — form user: TabelIndikator. Di sini kartu
  // contoh utk kanvas admin.
  if (item.fieldType === "INDIKATOR") {
    const cfg = item.indikator;
    const s = cfg?.satuan || "satuan?";
    const kategori = cfg?.kategori ?? [];
    return (
      <div className="space-y-2">
        <FieldLabel item={item} />
        <div className="flex gap-2 text-xs text-muted-foreground">
          {[
            cfg?.tanpaEksisting ? null : `Eksisting (${s})`,
            `${pengembanganDiProyek(cfg) ? "Pengembangan" : "Dari paket"} (${s})`,
            `Total (${s})`,
          ]
            .filter(Boolean)
            .map((t) => (
              <div key={t} className="min-w-0 flex-1 truncate rounded-md border border-dashed bg-muted/40 px-3 py-2">
                {t}
              </div>
            ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {kategori.length ? `Diisi paket berkategori ${kategori.join(", ")}` : "Diisi di proyek saja"}
        </p>
      </div>
    );
  }

  switch (item.fieldType) {
    case "DROPDOWN": {
      const activeOptions =
        sourceRows || item.optionSource
          ? (sourceRows ?? []).map((r) => ({ id: r.value, ...r }))
          : item.options.filter((o) => o.isActive !== false);
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Select
            disabled={preview || disabled}
            value={preview ? "" : ((value?.value as string) ?? "")}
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
              .filter((o) => o.isActive !== false)
              .map((o) => ({ value: o.value, label: o.label }));
        if (
          item.tambahSendiri ||
          item.lampiran ||
          Object.values(value?.rincian ?? {}).some((r) => r.nama)
        )
          return (
            <div className="space-y-2">
              <FieldLabel item={item} />
              <PilihanCentang
                item={item}
                preview={preview}
                rows={rows}
                value={value}
                onChange={onChange}
                dokumenBaris={dokumenBaris}
                onUpload={onUpload}
                onRemoveUpload={onRemoveUpload}
              />
            </div>
          );
        return (
          <div className="space-y-2">
            <FieldLabel item={item} />
            <div className="max-h-56 overflow-y-auto rounded-md border p-2 space-y-1.5">
              {rows.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Belum ada pilihan.
                </p>
              )}
              {rows.map((r) => (
                <label
                  key={r.value}
                  className="flex items-center gap-2 text-xs"
                >
                  <input
                    type="checkbox"
                    disabled={preview}
                    className="h-4 w-4 accent-primary"
                    checked={!preview && picked.includes(r.value)}
                    onChange={(e) =>
                      onChange?.({
                        value: e.target.checked
                          ? [...picked, r.value]
                          : picked.filter((v) => v !== r.value),
                      })
                    }
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
          </div>
        );
      }
      return (
        <label className="flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            disabled={preview}
            className="h-4 w-4 accent-primary"
            checked={preview ? false : !!value?.value}
            onChange={
              preview
                ? undefined
                : (e) => onChange?.({ value: e.target.checked })
            }
          />
          {item.label}
        </label>
      );
    case "FIELDBOX":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Textarea
            disabled={preview}
            placeholder={item.petunjuk ?? undefined}
            value={preview ? "" : ((value?.value as string) ?? "")}
            onChange={(e) => onChange?.({ value: e.target.value })}
          />
        </div>
      );
    case "UPLOAD":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          {!preview && uploadedFileName ? (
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
            <label
              className={
                preview
                  ? "flex items-center gap-2 rounded-md border-2 border-dashed px-3 py-3 text-[11px] text-muted-foreground"
                  : "flex cursor-pointer items-center gap-2 rounded-md border-2 border-dashed px-3 py-3 text-[11px] text-muted-foreground hover:bg-muted/40"
              }
            >
              {uploading ? (
                "Mengunggah…"
              ) : (
                <>
                  <Upload size={14} className="shrink-0" />
                  {item.petunjuk ?? "Klik untuk unggah dokumen"}
                </>
              )}
              {!preview && (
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
              )}
            </label>
          )}
        </div>
      );
    case "DATE":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Input
            disabled={preview}
            type="date"
            className="h-10"
            value={preview ? "" : ((value?.value as string) ?? "")}
            onChange={(e) => onChange?.({ value: e.target.value })}
          />
        </div>
      );
    case "NUMBER":
      return (
        <div className="space-y-2">
          <FieldLabel item={item} />
          <Input
            disabled={preview}
            type="number"
            placeholder={item.petunjuk ?? "0"}
            className="h-10"
            value={preview ? "" : ((value?.value as number) ?? "")}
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
            disabled={preview}
            className="h-10"
            placeholder={item.petunjuk ?? undefined}
            value={preview ? "" : ((value?.value as string) ?? "")}
            onChange={(e) => onChange?.({ value: e.target.value })}
          />
        </div>
      );
  }
}

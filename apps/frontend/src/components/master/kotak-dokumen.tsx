"use client";

import { Loader2 } from "lucide-react";
import api from "@/lib/api";

/** Dokumen satu pilihan atau baris: tersimpan (ada id), ditahan sampai proyek
 * dibuat, atau sedang diunggah. */
export interface DokumenBaris {
  id?: string;
  fileName?: string;
  filePath?: string;
  memuat?: boolean;
}

export const TAUTAN =
  "rounded-sm text-sm font-medium text-primary-ink hover:underline focus-visible:outline-2 focus-visible:outline-ring";

export const LihatDokumen = ({ d }: { d: DokumenBaris }) =>
  d.filePath ? (
    <a
      href={`${api.defaults.baseURL}/uploads/${d.filePath}`}
      target="_blank"
      rel="noreferrer"
      className={TAUTAN}
      title={d.fileName}
      aria-label={`Lihat ${d.fileName}`}
    >
      Lihat
    </a>
  ) : null;

/** Unggah, lihat, atau hapus satu dokumen dalam satu kotak setinggi isian. */
export function KotakDokumen({
  teks,
  untuk,
  d,
  banyak,
  onUpload,
  onHapus,
}: {
  /** Teks kotaknya selama kosong, mis. "Unggah dokumen". */
  teks: string;
  /** Pilihan atau baris yang punya dokumen ini. */
  untuk: string;
  d?: DokumenBaris;
  /** Boleh memilih beberapa dokumen sekaligus. */
  banyak?: boolean;
  onUpload?: (files: File[]) => void;
  onHapus?: () => void;
}) {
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
        <LihatDokumen d={d} />
        <button
          type="button"
          className={TAUTAN}
          aria-label={`Hapus dokumen ${d.fileName}`}
          onClick={() => window.confirm(`Hapus dokumen "${d.fileName}"?`) && onHapus?.()}
        >
          Hapus
        </button>
      </div>
    );
  return (
    <label className="relative flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium text-primary-ink hover:bg-muted/40 focus-within:outline-2 focus-within:outline-ring">
      <span className="min-w-0 truncate">{teks}</span>
      <input
        type="file"
        multiple={banyak}
        className="sr-only"
        aria-label={`${teks} ${untuk}`}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onUpload?.(files);
          e.target.value = "";
        }}
      />
    </label>
  );
}

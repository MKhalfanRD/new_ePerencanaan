"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type BerNama = { id: string; label: string };

/** Hanya terisi di halaman Master Data › Form Proyek (form-proyek-kanvas.tsx). */
export const KonteksNama = createContext<((item: BerNama) => React.ReactNode) | null>(null);

/** Nama isian di form: teks biasa untuk pengisi, bisa diganti di tempatnya oleh admin. */
export function NamaIsian({ item }: { item: BerNama }) {
  const gambar = useContext(KonteksNama);
  return <>{gambar ? gambar(item) : item.label}</>;
}

/** Nama yang diganti langsung di tempatnya: klik, ketik, Enter. Esc membatalkan. */
export function NamaEdit({
  nama,
  onSimpan,
  onBatal,
  mulai = false,
  placeholder = "Tulis nama",
  maxLength = 255,
  potong = false,
  className,
}: {
  nama: string;
  onSimpan: (nama: string) => void;
  /** Ditinggalkan tanpa nama baru. */
  onBatal?: () => void;
  /** Langsung siap diketik (yang baru ditambah). */
  mulai?: boolean;
  placeholder?: string;
  maxLength?: number;
  /** Nama panjang dipotong satu baris selama tidak diganti. */
  potong?: boolean;
  className?: string;
}) {
  const [edit, setEdit] = useState(mulai);
  const kotak = useRef<HTMLTextAreaElement>(null);
  const tombol = useRef<HTMLButtonElement>(null);
  // Selesai lewat keyboard: fokus kembali ke namanya.
  const tuts = useRef<"" | "Enter" | "Escape">("");

  useEffect(() => {
    if (edit) {
      kotak.current?.focus();
      kotak.current?.select();
    } else if (tuts.current) {
      tombol.current?.focus();
      tuts.current = "";
    }
  }, [edit]);

  const selesai = (isi: string) => {
    setEdit(false);
    const baru = isi.replace(/\s+/g, " ").trim();
    if (tuts.current === "Escape" || !baru || baru === nama) onBatal?.();
    else onSimpan(baru);
  };

  return (
    <span data-nama="" className="inline-flex max-w-full min-w-0">
      {edit ? (
        <textarea
          ref={kotak}
          rows={1}
          defaultValue={nama}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={maxLength}
          className={cn(
            "-my-0.5 block field-sizing-content max-w-full min-w-28 resize-none overflow-hidden border-0 bg-primary-soft py-0.5 text-inherit shadow-[0_1px_0_0_var(--primary)] outline-none select-text [font:inherit] placeholder:font-normal placeholder:text-muted-foreground",
            className,
          )}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            tuts.current = e.key;
            e.currentTarget.blur();
          }}
          onBlur={(e) => selesai(e.target.value)}
        />
      ) : (
        <button
          ref={tombol}
          type="button"
          // Namanya sendiri, bukan teks <label> yang membungkusnya.
          aria-label={nama || placeholder}
          title={`Klik untuk mengganti nama “${nama || placeholder}”`}
          className={cn(
            "min-w-0 cursor-text rounded-xs text-left [font:inherit] hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            potong && "truncate",
            className,
          )}
          onClick={() => setEdit(true)}
        >
          {nama || placeholder}
        </button>
      )}
    </span>
  );
}

/**
 * Isian digambar persis seperti di form, tetapi tidak bisa diisi: semuanya
 * `inert` kecuali namanya ([data-nama]). Kliknya jatuh ke pembungkusnya.
 */
export function IsiMati({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const akar = ref.current!;
    const matikan = () => {
      const jalur = new Set<Element>();
      for (const nama of akar.querySelectorAll("[data-nama]"))
        for (let el: Element | null = nama; el && el !== akar; el = el.parentElement) jalur.add(el);
      const telusuri = (el: Element) => {
        for (const anak of el.children) {
          anak.toggleAttribute("inert", !jalur.has(anak));
          if (jalur.has(anak) && !anak.hasAttribute("data-nama")) telusuri(anak);
        }
      };
      telusuri(akar);
    };
    matikan();
    const pantau = new MutationObserver(matikan);
    pantau.observe(akar, { childList: true, subtree: true });
    return () => pantau.disconnect();
  }, []);
  return (
    // Klik di <label> tidak diteruskan ke kotak yang dilabelinya.
    <div ref={ref} className={className} onClick={(e) => e.preventDefault()}>
      {children}
    </div>
  );
}

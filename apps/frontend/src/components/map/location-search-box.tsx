"use client";

import { useEffect, useRef, useState } from "react";
import { Search, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { wilayahApi, LocationSearchResult } from "@/lib/wilayah-api";

interface Props {
  onSelect: (lat: number, lng: number, displayName: string) => void;
}

export function LocationSearchBox({ onSelect }: Props) {
  const [query, setQuery] = useState("");
  /** null = belum dicari. */
  const [results, setResults] = useState<LocationSearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  /** Nama yang baru dipilih masuk ke kotaknya, tapi tidak dicari lagi. */
  const dipilih = useRef("");

  // Debounce 500ms — Nominatim kebijakannya maks 1 req/detik, jangan
  // diturunkan jedanya (sama seperti aturan di scan-wilayah-gaps.js).
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length < 3 || query === dipilih.current) {
      setResults(null);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await wilayahApi.searchLocation(query.trim());
        setResults(data);
        setOpen(true);
      } catch {
        setResults(null);
        toast.error("Pencarian tempat gagal, coba lagi");
      } finally {
        setLoading(false);
      }
    }, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          className="h-9 pl-9 text-xs"
          placeholder="Cari nama tempat, jalan, atau kota..."
          aria-label="Cari tempat di peta"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
        />
        {loading && (
          <Loader2
            size={14}
            className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"
          />
        )}
      </div>
      {open && results && (
        <div className="absolute z-[2000] mt-1 w-full rounded-md border bg-popover shadow-md max-h-64 overflow-y-auto">
          {!results.length && <p className="px-3 py-2 text-xs text-muted-foreground">Tempat tidak ditemukan</p>}
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-muted transition-colors"
              onClick={() => {
                onSelect(r.lat, r.lng, r.displayName);
                dipilih.current = r.displayName;
                setQuery(r.displayName);
                setOpen(false);
              }}
            >
              <MapPin
                size={13}
                className="mt-0.5 shrink-0 text-muted-foreground"
              />
              <span>{r.displayName}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

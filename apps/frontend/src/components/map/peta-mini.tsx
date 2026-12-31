"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { Proyek } from "@/types";

/** Letak satu paket. */
export interface LokasiRingkas {
  id: string;
  name: string;
  /** Diisi di peta lintas proyek (Dashboard). */
  proyek?: Pick<Proyek, "id" | "projectName" | "status">;
  tipeKoordinat: "TITIK" | "GARIS" | "POLIGON";
  latitude: number | null;
  longitude: number | null;
  coordinates: number[][] | null;
}

// Hex token status (globals.css --color-st-*) — atribut SVG Leaflet tidak bisa var().
const WARNA: Record<Proyek["status"], string> = {
  DRAFT: "#8a847f",
  DIAJUKAN: "#5759a6",
  DIPERIKSA: "#b68b16",
  DIKEMBALIKAN: "#b63132",
  APPROVED: "#2e7c35",
};
const WARNA_UTAMA = "#b24b0a"; // --primary
const INDONESIA: [number, number] = [-2.5489, 118.0149];

/**
 * Letak paket di satu peta. Lintas proyek (Dashboard): warna = status
 * proyeknya, klik = buka detail proyek. Satu proyek: nama paketnya langsung
 * tertulis di peta.
 */
export function PetaMini({ lokasi, className }: { lokasi: LokasiRingkas[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    let batal = false;
    let peta: import("leaflet").Map | null = null;
    let amati: ResizeObserver | null = null;
    (async () => {
      const L = (await import("leaflet")).default;
      if (batal || !ref.current) return;
      const satuProyek = !lokasi.some((x) => x.proyek);
      peta = L.map(ref.current, { center: INDONESIA, zoom: 4, zoomControl: satuProyek, scrollWheelZoom: false, attributionControl: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(peta);

      // Paket yang letaknya sama persis digambar sekali, namanya ditulis bersama.
      const tempat = new Map<string, LokasiRingkas[]>();
      for (const x of lokasi) {
        const kunci = JSON.stringify([x.proyek?.id, x.tipeKoordinat, x.latitude, x.longitude, x.coordinates]);
        tempat.set(kunci, [...(tempat.get(kunci) ?? []), x]);
      }

      // Satu proyek: nama yang menimpa nama lain disembunyikan, dan muncul lagi
      // saat paketnya disorot atau diklik.
      const nama: import("leaflet").Tooltip[] = [];
      const rapikan = () => {
        const terpasang: DOMRect[] = [];
        for (const el of nama.map((n) => n.getElement())) {
          if (!el) continue;
          const r = el.getBoundingClientRect();
          const menimpa = terpasang.some(
            (x) => r.left < x.right && r.right > x.left && r.top < x.bottom && r.bottom > x.top,
          );
          el.classList.toggle("invisible", menimpa);
          el.style.zIndex = "";
          if (!menimpa) terpasang.push(r);
        }
      };
      peta.on("moveend", rapikan);

      const grup = L.featureGroup().addTo(peta);
      [...tempat.values()].forEach((isi, i) => {
        const [x] = isi;
        const { proyek } = x;
        const warna = proyek ? WARNA[proyek.status] : WARNA_UTAMA;
        // Elemen, bukan string: Leaflet memasang string sebagai HTML. Lebarnya
        // paling besar setengah peta supaya tidak terpotong di tepi.
        const teks = () => {
          const el = document.createElement("div");
          el.className = "w-max space-y-1 whitespace-normal *:line-clamp-2";
          el.style.maxWidth = `${Math.min(240, peta!.getSize().x / 2 - 32)}px`;
          const tulis = (tag: string, textContent: string) =>
            el.append(Object.assign(document.createElement(tag), { textContent }));
          isi.slice(0, 3).forEach((p) => tulis("strong", p.name));
          if (isi.length > 3) tulis("span", `dan ${isi.length - 3} paket lain`);
          if (proyek) tulis("span", proyek.projectName);
          return el;
        };
        // Muncul bergiliran (animasi CSS .peta-titik, lihat globals.css).
        const gaya = { color: warna, fillColor: warna, className: "peta-titik" };
        // Garis/area tetap digambar, plus titik di tengahnya: di peta yang luas
        // bentuknya bisa cuma beberapa piksel, jadi titiklah yang terlihat.
        const bentuk =
          x.coordinates?.length && x.tipeKoordinat !== "TITIK"
            ? x.tipeKoordinat === "GARIS"
              ? L.polyline(x.coordinates as [number, number][], { ...gaya, weight: 3 })
              : L.polygon(x.coordinates as [number, number][], { ...gaya, weight: 2, fillOpacity: 0.25 })
            : null;
        const pasang = (layer: import("leaflet").Path) => {
          if (proyek) layer.bindTooltip(teks).on("click", () => router.push(`/proyek?id=${proyek.id}`));
          else
            layer.on("mouseout", rapikan).on("mouseover click", () => {
              const el = nama[i].getElement();
              el?.classList.remove("invisible");
              if (el) el.style.zIndex = "1";
            });
          layer
            .on("add", (e) => {
              const el = (e.target as { getElement?: () => Element | undefined }).getElement?.();
              if (el instanceof SVGElement) el.style.animationDelay = `${i * 90}ms`;
            })
            .addTo(grup);
        };
        if (bentuk) pasang(bentuk);
        // Titiknya di garis atau areanya sendiri; baru bisa dihitung setelah bentuknya di peta.
        const pusat = bentuk ? bentuk.getCenter() : L.latLng(x.latitude!, x.longitude!);
        const titik = L.circleMarker(pusat, { ...gaya, radius: 7, weight: 2, fillOpacity: 0.85 });
        if (satuProyek) nama[i] = titik.bindTooltip(teks, { permanent: true, offset: [6, 0] }).getTooltip()!;
        pasang(titik);
      });
      // Ukuran kartu baru final setelah tata letak selesai → hitung ulang & paskan lagi.
      const paskan = () => {
        peta?.invalidateSize();
        if (lokasi.length) peta?.fitBounds(grup.getBounds(), satuProyek ? { padding: [40, 60], maxZoom: 14 } : { padding: [40, 40], maxZoom: 9 });
      };
      paskan();
      amati = new ResizeObserver(paskan);
      amati.observe(ref.current);
    })();
    return () => {
      batal = true;
      amati?.disconnect();
      peta?.remove();
    };
  }, [lokasi, router]);

  return (
    <div
      ref={ref}
      // isolate: lapisan peta tidak menimpa menu dan jendela di atasnya.
      className={cn("isolate h-full min-h-48 w-full overflow-hidden rounded-xl border", className)}
      // Peta satu proyek punya tombol perbesar, jadi isinya tetap terbaca.
      role={lokasi.some((x) => x.proyek) ? "img" : "group"}
      aria-label={`Peta ${lokasi.length} lokasi paket`}
    />
  );
}

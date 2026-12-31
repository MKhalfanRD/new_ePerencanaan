"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, Spline, Pentagon, Trash2, Locate } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type TipeKoordinat = "TITIK" | "GARIS" | "POLIGON";

interface MapPickerProps {
  tipeKoordinat: TipeKoordinat;
  onTipeChange: (tipe: TipeKoordinat) => void;
  latitude?: number;
  longitude?: number;
  coordinates?: number[][]; // untuk GARIS/POLIGON
  onPointChange?: (lat: number, lng: number) => void;
  onShapeChange?: (coords: number[][]) => void;
  /** Gambarnya dihapus. */
  onClear?: () => void;
  height?: string;
  readOnly?: boolean;
  flyToTrigger?: { lat: number; lng: number } | null;
}

/** Garis butuh 2 titik, area 3. */
const MIN_TITIK = { GARIS: 2, POLIGON: 3 };
const GAYA = {
  GARIS: { color: "#b24b0a", weight: 3 },
  POLIGON: { color: "#b24b0a", weight: 2, fillOpacity: 0.2 },
};

// Default center: Indonesia
const DEFAULT_CENTER: [number, number] = [-2.5489, 118.0149];
const DEFAULT_ZOOM = 5;

export function MapPicker({
  tipeKoordinat,
  onTipeChange,
  latitude,
  longitude,
  coordinates,
  onPointChange,
  onShapeChange,
  onClear,
  height = "320px",
  readOnly = false,
  flyToTrigger,
}: MapPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const drawnItemsRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  // Handler leaflet-draw yang sedang aktif (mode "sedang menggambar"). Perlu
  // dilacak supaya bisa di-disable() secara eksplisit — leaflet-draw taruh
  // vertex/garis bantu SELAMA menggambar langsung di peta, DI LUAR
  // drawnItemsRef, jadi drawnItems.clearLayers() tidak menyentuhnya. Tanpa
  // ini, pindah tab Garis->Poligon di tengah gambar menyisakan garis bantu
  // lama ikut nempel ke gambar baru.
  const drawHandlerRef = useRef<any>(null);
  const [isReady, setIsReady] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Init map sekali saja
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    let L: any;
    let cancelled = false;

    (async () => {
      L = (await import("leaflet")).default;
      // React Strict Mode (dev) menjalankan effect ini 2x secara berurutan;
      // cek ulang di setiap titik `await` supaya tidak membuat 2 instance peta
      // di container DOM yang sama ("Map container is already initialized").
      if (cancelled || mapRef.current) return;

      // leaflet-draw mengharapkan window.L tersedia secara global sebelum di-import
      (window as any).L = L;
      await import("leaflet-draw");
      if (cancelled || mapRef.current) return;
      const { polyline, polygon } = (L as any).drawLocal.draw.handlers;
      polyline.tooltip = {
        start: "Klik untuk mulai menggambar garis",
        cont: "Klik untuk melanjutkan",
        end: "Klik lagi titik terakhir untuk selesai",
      };
      polygon.tooltip = {
        start: "Klik untuk mulai menggambar area",
        cont: "Klik untuk melanjutkan",
        end: "Klik titik pertama untuk selesai",
      };

      // Fix icon path issue dengan Leaflet di Next.js
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl:
          "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl:
          "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      const map = L.map(mapContainerRef.current!, {
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        zoomControl: !readOnly,
        dragging: true,
        scrollWheelZoom: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);

      const drawnItems = new L.FeatureGroup();
      map.addLayer(drawnItems);
      drawnItemsRef.current = drawnItems;
      leafletRef.current = L;
      mapRef.current = map;

      setIsReady(true);
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  const pasangTitik = (lat: number, lng: number) => {
    const marker = leafletRef.current.marker([lat, lng], { draggable: !readOnly });
    marker.on("dragend", (e: any) => {
      const pos = e.target.getLatLng();
      onPointChange?.(pos.lat, pos.lng);
    });
    drawnItemsRef.current.clearLayers();
    marker.addTo(drawnItemsRef.current);
  };

  // Gambar isi yang ada lalu pasang cara menggambarnya, diulang tiap jenisnya
  // (titik/garis/area) berganti: cara yang lama dilepas dulu supaya tidak
  // saling menimpa.
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const drawnItems = drawnItemsRef.current;
    if (!isReady || !map || !L || !drawnItems) return;

    drawnItems.clearLayers();
    if (tipeKoordinat === "TITIK") {
      if (latitude != null && longitude != null) {
        pasangTitik(latitude, longitude);
        map.setView([latitude, longitude], 13);
      }
    } else if ((coordinates?.length ?? 0) >= MIN_TITIK[tipeKoordinat]) {
      const layer =
        tipeKoordinat === "GARIS"
          ? L.polyline(coordinates as any, GAYA.GARIS)
          : L.polygon(coordinates as any, GAYA.POLIGON);
      layer.addTo(drawnItems);
      map.fitBounds(layer.getBounds());
    }
    if (readOnly) return;

    if (tipeKoordinat === "TITIK") {
      map.on("click", (e: any) => {
        pasangTitik(e.latlng.lat, e.latlng.lng);
        onPointChange?.(e.latlng.lat, e.latlng.lng);
      });
    } else {
      const simpan = (titik: any[]) =>
        titik.length >= MIN_TITIK[tipeKoordinat] && onShapeChange?.(titik.map((p) => [p.lat, p.lng]));
      // Tersimpan tiap titik ditambah, jadi yang belum "diselesaikan" tidak hilang.
      map.on(L.Draw.Event.DRAWVERTEX, (e: any) =>
        simpan(e.layers.getLayers().map((m: any) => m.getLatLng())),
      );
      map.on(L.Draw.Event.CREATED, (e: any) => {
        drawnItems.clearLayers();
        e.layer.addTo(drawnItems);
        // Handler leaflet-draw mati sendiri begitu satu bentuk selesai.
        drawHandlerRef.current = null;
        simpan(tipeKoordinat === "POLIGON" ? e.layer.getLatLngs()[0] : e.layer.getLatLngs());
      });

      // Langsung siap menggambar, kecuali bentuknya sudah ada: klik di peta
      // tidak boleh menimpanya tanpa sengaja.
      if (drawnItems.getLayers().length === 0) armDrawing(tipeKoordinat);
    }

    return () => {
      map.off("click");
      map.off(L.Draw.Event.DRAWVERTEX);
      map.off(L.Draw.Event.CREATED);
      // Buang garis bantu gambar yang belum selesai.
      drawHandlerRef.current?.disable();
      drawHandlerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, tipeKoordinat, readOnly]);

  // Hasil pencarian tempat.
  useEffect(() => {
    if (!isReady || !flyToTrigger || readOnly) return;
    const { lat, lng } = flyToTrigger;
    mapRef.current?.setView([lat, lng], 15);
    if (tipeKoordinat === "TITIK") pasangTitik(lat, lng);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyToTrigger]);

  const handleLocateMe = () => {
    if (!mapRef.current) return;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        mapRef.current.setView([lat, lng], 15);
        setIsLocating(false);
      },
      () => setIsLocating(false),
      { timeout: 8000 },
    );
  };

  // Aktifkan mode gambar leaflet-draw untuk GARIS/POLIGON. Selalu disable()
  // handler lama dulu — kalau ada gambar setengah-jadi, ini yang membuang
  // vertex/garis bantunya sebelum handler baru mulai.
  const armDrawing = (type: "GARIS" | "POLIGON") => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    drawHandlerRef.current?.disable();
    const DrawHandler = new L.Draw[type === "GARIS" ? "Polyline" : "Polygon"](map, {
      shapeOptions: GAYA[type],
    });
    DrawHandler.enable();
    drawHandlerRef.current = DrawHandler;
  };

  const handleClearDrawing = () => {
    drawnItemsRef.current?.clearLayers();
    onClear?.();
    // Langsung siap menggambar lagi.
    if (tipeKoordinat !== "TITIK") armDrawing(tipeKoordinat);
  };

  return (
    <div className="space-y-3">
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5 p-1 bg-muted/60 rounded-lg w-fit">
            {[
              { value: "TITIK" as const, label: "Titik", icon: MapPin },
              { value: "GARIS" as const, label: "Garis", icon: Spline },
              { value: "POLIGON" as const, label: "Area", icon: Pentagon },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={tipeKoordinat === opt.value}
                onClick={() => onTipeChange(opt.value)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                  tipeKoordinat === opt.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <opt.icon size={13} /> {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={handleClearDrawing}
            >
              <Trash2 size={13} className="mr-1.5" /> Hapus
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={handleLocateMe}
              disabled={isLocating}
            >
              <Locate size={13} className="mr-1.5" />{" "}
              {isLocating ? "Mencari..." : "Lokasi saya"}
            </Button>
          </div>
        </div>
      )}

      <div
        ref={mapContainerRef}
        style={{ height }}
        className="w-full rounded-lg border overflow-hidden z-0"
      />

      {!readOnly && (
        <p className="text-xs text-muted-foreground">
          {tipeKoordinat === "TITIK"
            ? "Klik di peta untuk menaruh titik. Titiknya bisa digeser."
            : tipeKoordinat === "GARIS"
              ? "Klik titik demi titik di peta. Untuk selesai, klik lagi titik terakhir."
              : "Klik titik demi titik mengelilingi areanya. Untuk selesai, klik titik pertama."}
        </p>
      )}
    </div>
  );
}

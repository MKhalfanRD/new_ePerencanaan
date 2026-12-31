"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import type { Jenis } from "./use-form-proyek";

export interface Kegiatan {
  id: string;
  name: string;
  code: string;
}
const pesanGagal = (err: any, cadangan: string) =>
  toast.error(err.response?.data?.message || cadangan, { duration: 8000 });

export type Terapkan = { jenis: "tab" | "bagian" | "isian"; id: string; label: string };
type Rencana = {
  kegiatanId: string;
  disamakan: number;
  ditambah: number;
  /** Jenis isiannya berbeda di sana. */
  lewat: number;
  pilihanBeda: boolean;
};

/** "Terapkan ke kegiatan lain": pengaturan yang sama tidak perlu diulang di tiap kegiatan. */
export function DialogTerapkan({
  sasaran,
  kegiatan,
  daftar,
  tampilSkor,
  onTutup,
}: {
  sasaran: Terapkan;
  kegiatan: Kegiatan;
  daftar: Kegiatan[];
  tampilSkor: boolean;
  onTutup: () => void;
}) {
  const { jenis, id, label } = sasaran;
  const [rencana, setRencana] = useState<Rencana[] | null>(null);
  const [dipilih, setDipilih] = useState<string[]>([]);
  const [samakan, setSamakan] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);

  useEffect(() => {
    api
      .get(`/master/form-terapkan/${jenis}/${id}`)
      .then((r) => setRencana(r.data))
      .catch((err) => {
        pesanGagal(err, "Daftar kegiatan belum bisa dimuat. Coba lagi.");
        onTutup();
      });
  }, []);

  const catatan = (r: Rencana, pilih: boolean) => {
    if (!r.disamakan && !r.ditambah) return "Jenis isiannya berbeda di sana, jadi tidak bisa disamakan";
    if (jenis === "isian")
      return r.disamakan
        ? `Sudah punya isian ini${pilih ? ", akan disamakan" : ""}`
        : `Belum punya isian ini${pilih ? ", akan ditambahkan" : ""}`;
    return [
      r.disamakan && `${r.disamakan} isian disamakan`,
      r.ditambah && `${r.ditambah} isian ditambahkan`,
      r.lewat && `${r.lewat} dilewati karena jenisnya berbeda`,
    ]
      .filter(Boolean)
      .join(", ");
  };
  const pilihanBeda = rencana?.some((r) => r.pilihanBeda && dipilih.includes(r.kegiatanId));

  const terapkan = async () => {
    setMenyimpan(true);
    try {
      const res = await api.post("/master/form-terapkan", {
        jenis,
        id,
        kegiatanIds: dipilih,
        samakanPilihan: samakan && pilihanBeda,
      });
      toast.success(res.data.message);
      onTutup();
    } catch (err) {
      pesanGagal(err, "Belum diterapkan. Periksa koneksi, lalu coba lagi.");
      setMenyimpan(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onTutup()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug">Terapkan “{label}” ke kegiatan lain</DialogTitle>
          <DialogDescription>
            Pengaturan {jenis} ini disamakan dengan {kegiatan.code}. Jawaban proyek tidak berubah.
            {tampilSkor && " Bobot tidak ikut disalin."}
          </DialogDescription>
        </DialogHeader>
        {!rencana ? (
          <Loader2 className="mx-auto my-6 animate-spin text-muted-foreground" aria-label="Memuat" />
        ) : !rencana.length ? (
          <p className="py-4 text-sm text-muted-foreground">
            Belum ada kegiatan lain yang punya Form Proyek.
          </p>
        ) : (
          <ul className="max-h-[50vh] divide-y overflow-y-auto border-y">
            {rencana.map((r) => {
              const k = daftar.find((x) => x.id === r.kegiatanId);
              const pilih = dipilih.includes(r.kegiatanId);
              const buntu = !r.disamakan && !r.ditambah;
              return (
                <li key={r.kegiatanId}>
                  <label className="flex cursor-pointer items-start gap-3 py-3 text-sm has-disabled:cursor-not-allowed">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      disabled={buntu}
                      checked={pilih}
                      onChange={() =>
                        setDipilih((d) =>
                          pilih ? d.filter((x) => x !== r.kegiatanId) : [...d, r.kegiatanId],
                        )
                      }
                    />
                    <span className={buntu ? "text-muted-foreground" : undefined}>
                      <span className="mr-2 text-xs">{k?.code}</span>
                      {k?.name}
                      <span className="block text-xs text-muted-foreground">{catatan(r, pilih)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {pilihanBeda && (
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-primary"
              checked={samakan}
              onChange={(e) => setSamakan(e.target.checked)}
            />
            <span>
              Samakan juga daftar pilihannya
              <span className="block text-xs text-muted-foreground">
                Pilihan yang hanya ada di kegiatan itu akan disembunyikan
              </span>
            </span>
          </label>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onTutup}>
            Batal
          </Button>
          <Button disabled={!dipilih.length || menyimpan} onClick={terapkan}>
            {menyimpan && <Loader2 className="animate-spin" />}
            {dipilih.length ? `Terapkan ke ${dipilih.length} kegiatan` : "Terapkan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type Hapus = {
  jenis: Jenis;
  id: string;
  label: string;
  /** Isian di dalamnya yang ikut terhapus. */
  ikut: number;
  /** Proyek yang sudah menjawabnya. */
  proyek: number;
};

/** Yang sudah dijawab tidak bisa dihapus, ditawari disembunyikan. */
export function DialogHapus({
  sasaran: { jenis, label, ikut, proyek },
  onHapus,
  onSembunyikan,
  onTutup,
}: {
  sasaran: Hapus;
  onHapus: () => void;
  onSembunyikan: () => void;
  onTutup: () => void;
}) {
  const nama = jenis[0].toUpperCase() + jenis.slice(1);
  return (
    <AlertDialog open onOpenChange={(o) => !o && onTutup()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {proyek
              ? `“${label}” sudah ${jenis === "pilihan" ? "dipilih" : "dijawab"} di ${proyek} proyek`
              : `Hapus “${label}”?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {proyek
              ? `${nama} ini tidak bisa dihapus karena jawabannya akan ikut hilang. Kalau disembunyikan, ${jenis} ini tidak tampil lagi di form dan jawabannya tetap tersimpan.`
              : `${
                  ikut
                    ? `${ikut} ${jenis === "bagian" ? "isian" : "isian lanjutan"} di dalamnya ikut terhapus. `
                    : ""
                }Yang sudah dihapus tidak bisa diurungkan.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Batal</AlertDialogCancel>
          {proyek ? (
            <AlertDialogAction onClick={onSembunyikan}>Sembunyikan</AlertDialogAction>
          ) : (
            <AlertDialogAction
              onClick={onHapus}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Hapus
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DialogSalin({
  kegiatanId,
  daftar,
  kosong,
  onSelesai,
  onTutup,
}: {
  kegiatanId: string;
  daftar: Kegiatan[];
  /** Kegiatan ini belum punya form, jadi tidak ada yang diganti. */
  kosong: boolean;
  onSelesai: () => Promise<void>;
  onTutup: () => void;
}) {
  const [asal, setAsal] = useState("");
  const [menyalin, setMenyalin] = useState(false);
  const salin = async () => {
    setMenyalin(true);
    try {
      await api.post(`/master/form-template/${kegiatanId}/clone-from/${asal}`);
      await onSelesai();
      toast.success("Form sudah disalin");
      onTutup();
    } catch (err) {
      pesanGagal(err, "Form belum tersalin. Periksa koneksi, lalu coba lagi.");
      setMenyalin(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onTutup()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Salin form dari kegiatan lain</DialogTitle>
          <DialogDescription>
            {kosong
              ? "Semua tab, bagian, isian, dan pilihannya disalin ke kegiatan ini, lalu bisa disesuaikan."
              : "Form kegiatan ini diganti seluruhnya dengan form kegiatan yang dipilih. Form yang sekarang tidak bisa dikembalikan."}{" "}
            Kategori paketnya dipilih lagi sesudah disalin, karena daftarnya berbeda di tiap kegiatan.
          </DialogDescription>
        </DialogHeader>
        <Select value={asal} onValueChange={setAsal}>
          <SelectTrigger
            aria-label="Salin dari kegiatan"
            className="h-10 w-full min-w-0 *:data-[slot=select-value]:truncate"
          >
            <SelectValue placeholder="Pilih kegiatan yang disalin" />
          </SelectTrigger>
          <SelectContent>
            {daftar
              .filter((k) => k.id !== kegiatanId)
              .map((k) => (
                <SelectItem key={k.id} value={k.id}>
                  {k.code} · {k.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={onTutup}>
            Batal
          </Button>
          <Button disabled={!asal || menyalin} onClick={salin}>
            {menyalin && <Loader2 className="animate-spin" />}
            {kosong ? "Salin form" : "Ganti dengan salinan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

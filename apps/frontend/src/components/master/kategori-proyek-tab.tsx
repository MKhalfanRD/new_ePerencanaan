"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MasterTable } from "./master-table";
import { JenisKategori } from "@/components/proyek/kategori-paket";
import api from "@/lib/api";
import type { KategoriPaket } from "@/lib/form-score";

/**
 * Master Kategori Paket per kegiatan (mis. 7691.K.1 Pembangunan Jaringan).
 * Dipilih per paket; status & standarnya menentukan hitungan tab Valuasi.
 */
interface Kategori extends KategoriPaket {
  kegiatan: { id: string; code: string; name: string };
}
interface Kegiatan {
  id: string;
  code: string;
  name: string;
}
const SEMUA = "__semua__";

const STANDAR = [
  ["raro", "RARO", "Anggaran ÷ volume RO"],
  ["rairo", "RAIRO", "Anggaran ÷ volume indikator RO"],
  ["rroiro", "RROIRO", "Volume indikator RO ÷ volume RO"],
] as const;
type Standar = Record<(typeof STANDAR)[number][0], string>;
type Form = { id?: string; kegiatanId: string; name: string; jenis: string } & Standar;
const teksStandar = (v: number | null) =>
  v == null ? "" : v.toLocaleString("id-ID", { maximumFractionDigits: 6 });
/** "4,5" -> 4.5; kosong -> null; bukan angka -> NaN (ditolak). */
const bacaStandar = (t: string | undefined) => {
  const x = (t ?? "").trim();
  return x ? Number(x.includes(",") ? x.replace(/\./g, "").replace(",", ".") : x) : null;
};
const bacaJenis = (t: string | undefined) => {
  const x = (t ?? "").trim().toUpperCase();
  return x === "UTAMA" || x === "PENDUKUNG" ? x : undefined;
};

export function KategoriProyekTab() {
  const [data, setData] = useState<Kategori[]>([]);
  const [kegiatan, setKegiatan] = useState<Kegiatan[]>([]);
  const [filter, setFilter] = useState(SEMUA);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const fetchAll = async () => {
    setLoading(true);
    try {
      setData((await api.get("/master/kategori-proyek")).data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Gagal memuat kategori");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchAll();
    api.get("/master/kegiatan").then((r) => setKegiatan(r.data)).catch(() => {});
  }, []);

  const simpan = async () => {
    if (!form) return;
    if (!form.kegiatanId) return setError("Pilih kegiatan");
    if (!form.name.trim()) return setError("Isi nama kategori");
    const standar = Object.fromEntries(STANDAR.map(([k]) => [k, bacaStandar(form[k])]));
    const salah = STANDAR.find(([k]) => standar[k] != null && !((standar[k] as number) > 0));
    if (salah) return setError(`Standar ${salah[1]} harus angka lebih dari 0, atau dikosongkan`);
    const isi = { name: form.name.trim(), jenis: form.jenis, ...standar };
    setSaving(true);
    try {
      if (form.id) await api.patch(`/master/kategori-proyek/${form.id}`, isi);
      else await api.post("/master/kategori-proyek", { kegiatanId: form.kegiatanId, ...isi });
      toast.success(form.id ? "Kategori diperbarui" : "Kategori ditambahkan");
      setForm(null);
      fetchAll();
    } catch (err: any) {
      setError(err.response?.data?.message || "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const onImport = async (rows: Record<string, string>[]) => {
    let created = 0;
    let updated = 0;
    let dilewati = 0;
    for (const row of rows) {
      const kunci = row.kegiatanKode?.trim();
      const k = kegiatan.find((x) => x.code === kunci || x.id === kunci);
      const name = row.name?.trim();
      if (!k || !name) {
        dilewati++;
        continue;
      }
      // Kategori yang sudah ada diperbarui (mis. mengisi standar sekaligus);
      // sel kosong tidak menghapus isian lama.
      const isi = {
        jenis: bacaJenis(row.jenis),
        ...Object.fromEntries(STANDAR.map(([x]) => [x, bacaStandar(row[x]) ?? undefined])),
      };
      const ada = data.find((d) => d.kegiatanId === k.id && d.name.toLowerCase() === name.toLowerCase());
      try {
        if (ada) {
          await api.patch(`/master/kategori-proyek/${ada.id}`, isi);
          updated++;
        } else {
          await api.post("/master/kategori-proyek", { kegiatanId: k.id, name, ...isi });
          created++;
        }
      } catch {
        dilewati++;
      }
    }
    toast.success(`Import selesai: ${created} ditambah, ${updated} diperbarui` + (dilewati ? `, ${dilewati} dilewati` : ""));
    fetchAll();
  };

  const tampil = filter === SEMUA ? data : data.filter((d) => d.kegiatanId === filter);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Kegiatan</span>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="h-9 w-[360px] bg-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua kegiatan</SelectItem>
            {kegiatan.map((k) => (
              <SelectItem key={k.id} value={k.id}>
                {k.code} · {k.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <MasterTable
        title="Kategori Paket"
        data={tampil}
        loading={loading}
        columns={[
          {
            key: "kegiatanKode",
            label: "Kegiatan",
            render: (k) => `${k.kegiatan.code} · ${k.kegiatan.name}`,
            exportValue: (k) => k.kegiatan.code,
            importInfo: { wajib: true, contoh: 7691, keterangan: "Kode kegiatan" },
          },
          {
            key: "kode",
            label: "Kode",
            skipImport: true,
            render: (k) => <span className="whitespace-nowrap font-mono text-xs">{k.kode}</span>,
          },
          {
            key: "name",
            label: "Nama Kategori",
            importInfo: { wajib: true, keterangan: "Kategori yang sudah ada di kegiatan itu diperbarui." },
          },
          {
            key: "jenis",
            label: "Status",
            render: (k) => <JenisKategori jenis={k.jenis} />,
            exportValue: (k) => (k.jenis === "UTAMA" ? "Utama" : "Pendukung"),
            importInfo: { contoh: "Utama", keterangan: "Utama (dihitung di Valuasi) atau Pendukung" },
          },
          ...STANDAR.map(([key, label, rumus]) => ({
            key,
            label,
            render: (k: Kategori) =>
              k[key] != null ? (
                <span className="tabular-nums">{teksStandar(k[key])}</span>
              ) : k.jenis === "UTAMA" ? (
                <span className="whitespace-nowrap text-warn-ink">Belum diisi</span>
              ) : (
                <span className="text-muted-foreground">–</span>
              ),
            exportValue: (k: Kategori) => k[key] ?? undefined,
            importInfo: { contoh: 20, keterangan: `Standar ${rumus}; anggaran dalam miliar rupiah` },
          })),
        ]}
        onAdd={() => {
          setError("");
          setForm({
            kegiatanId: filter === SEMUA ? "" : filter,
            name: "",
            jenis: "UTAMA",
            raro: "",
            rairo: "",
            rroiro: "",
          });
        }}
        onEdit={(k) => {
          setError("");
          setForm({
            id: k.id,
            kegiatanId: k.kegiatanId,
            name: k.name,
            jenis: k.jenis,
            raro: teksStandar(k.raro),
            rairo: teksStandar(k.rairo),
            rroiro: teksStandar(k.rroiro),
          });
        }}
        onDelete={async (id) => {
          try {
            await api.delete(`/master/kategori-proyek/${id}`);
            toast.success("Kategori dihapus");
            fetchAll();
          } catch (err: any) {
            toast.error(err.response?.data?.message || "Gagal menghapus");
          }
        }}
        onImport={onImport}
        exportable
        searchKeys={["kode", "name"]}
      />

      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit Kategori" : "Tambah Kategori"}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label htmlFor="kategori-kegiatan">
                  Kegiatan <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={form.kegiatanId}
                  disabled={!!form.id}
                  onValueChange={(v) => {
                    setError("");
                    setForm({ ...form, kegiatanId: v });
                  }}
                >
                  <SelectTrigger id="kategori-kegiatan" className="h-10 w-full">
                    <SelectValue placeholder="Pilih kegiatan" />
                  </SelectTrigger>
                  <SelectContent>
                    {kegiatan.map((k) => (
                      <SelectItem key={k.id} value={k.id}>
                        {k.code} · {k.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="kategori-nama">
                  Nama kategori <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="kategori-nama"
                  className="h-10"
                  placeholder="Pembangunan bendung"
                  value={form.name}
                  onChange={(e) => {
                    setError("");
                    setForm({ ...form, name: e.target.value });
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="kategori-jenis">Status</Label>
                <Select value={form.jenis} onValueChange={(v) => setForm({ ...form, jenis: v })}>
                  <SelectTrigger id="kategori-jenis" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UTAMA">Utama (dihitung di Valuasi)</SelectItem>
                    <SelectItem value="PENDUKUNG">Pendukung (tidak dihitung)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {form.jenis === "UTAMA" && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Standar rasio</legend>
                  <div className="grid grid-cols-3 gap-3">
                    {STANDAR.map(([k, label, rumus]) => (
                      <div key={k} className="space-y-1">
                        <Label htmlFor={`kategori-${k}`} className="text-xs">
                          {label}
                        </Label>
                        <Input
                          id={`kategori-${k}`}
                          inputMode="decimal"
                          className="h-10 text-right tabular-nums"
                          value={form[k]}
                          onChange={(e) => {
                            setError("");
                            setForm({ ...form, [k]: e.target.value });
                          }}
                        />
                        <p className="text-[11px] text-muted-foreground">{rumus}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Anggaran dalam miliar rupiah. Kosongkan kalau standarnya belum ditetapkan.
                  </p>
                </fieldset>
              )}
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>
              Batal
            </Button>
            <Button onClick={simpan} disabled={saving}>
              {saving && <Loader2 size={14} className="mr-2 animate-spin" />}
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

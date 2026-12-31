"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AngkaInput } from "@/components/ui/angka-input";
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
import { SatuanCombobox } from "./satuan-combobox";
import { JenisKategori } from "@/components/proyek/kategori-paket";
import api from "@/lib/api";
import {
  fmtStandar,
  pecahSatuan,
  SATUAN_RP,
  teksSatuanStandar,
  type KategoriPaket,
} from "@/lib/form-score";

/**
 * Master Kategori Paket per kegiatan (mis. 7691.K.1 Pembangunan Jaringan).
 * Dipilih per paket; status & standarnya menentukan hitungan tab Valuasi.
 */
interface Kategori extends KategoriPaket {
  kegiatan: { id: string; code: string; name: string };
  /** Paketnya jadi pilihan Dokumen Teknis di paket lain. */
  dokumenTeknis: boolean;
}
interface Kegiatan {
  id: string;
  code: string;
  name: string;
}
const SEMUA = "__semua__";

/** `anggaran`: satuannya diawali skala rupiah, mis. "miliar/Km". */
const STANDAR = [
  { k: "raro", label: "RARO", rumus: "Anggaran ÷ volume RO", anggaran: true, contoh: "miliar/Km" },
  { k: "rairo", label: "RAIRO", rumus: "Anggaran ÷ volume indikator RO", anggaran: true, contoh: "juta/Ha" },
  { k: "rroiro", label: "RROIRO", rumus: "Volume indikator RO ÷ volume RO", anggaran: false, contoh: "Ha/Km" },
] as const;
type Kunci = (typeof STANDAR)[number]["k"];
interface Standar {
  nilai?: number;
  /** Satuan "atas per bawah", mis. miliar per Km. */
  atas?: string;
  bawah?: string;
}
interface Form {
  id?: string;
  kegiatanId: string;
  name: string;
  jenis: string;
  dokumenTeknis: boolean;
  standar: Record<Kunci, Standar>;
}
const standarDari = (kategori?: Kategori) =>
  Object.fromEntries(
    STANDAR.map(({ k, anggaran }) => {
      const [atas, bawah] = pecahSatuan(kategori?.[`${k}Satuan`], anggaran) ?? [];
      return [k, { nilai: kategori?.[k] ?? undefined, atas: atas ?? (anggaran ? "miliar" : undefined), bawah }];
    }),
  ) as Record<Kunci, Standar>;
/** "4,5" -> 4.5; kosong -> null; bukan angka -> NaN (ditolak). */
const bacaStandar = (t: string | undefined) => {
  const x = (t ?? "").trim();
  return x ? Number(x.includes(",") ? x.replace(/\./g, "").replace(",", ".") : x) : null;
};
/** Sel "Ya"/"Tidak"; kosong = tidak diubah. */
const bacaYa = (t: string | undefined) => {
  const x = (t ?? "").trim().toLowerCase();
  return x === "ya" ? true : x === "tidak" ? false : undefined;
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
    for (const { k, label } of STANDAR) {
      const { nilai, atas, bawah } = form.standar[k];
      if (nilai === 0) return setError(`Standar ${label} harus lebih dari 0, atau dikosongkan`);
      if (nilai != null && !(atas && bawah)) return setError(`Pilih satuan ${label}`);
    }
    const isi = {
      name: form.name.trim(),
      jenis: form.jenis,
      dokumenTeknis: form.dokumenTeknis,
      ...Object.fromEntries(
        STANDAR.flatMap(({ k }) => {
          const { nilai, atas, bawah } = form.standar[k];
          return [
            [k, nilai ?? null],
            [`${k}Satuan`, nilai == null ? null : `${atas}/${bawah}`],
          ];
        }),
      ),
    };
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
    let alasan = "";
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
        dokumenTeknis: bacaYa(row.dokumenTeknis),
        ...Object.fromEntries(
          STANDAR.flatMap(({ k: x }) => [
            [x, bacaStandar(row[x]) ?? undefined],
            [`${x}Satuan`, row[`${x}Satuan`]?.trim() || undefined],
          ]),
        ),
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
      } catch (err: any) {
        dilewati++;
        alasan ||= `${name}: ${err.response?.data?.message ?? "gagal disimpan"}`;
      }
    }
    toast.success(
      `Import selesai: ${created} ditambah, ${updated} diperbarui` + (dilewati ? `, ${dilewati} dilewati` : ""),
      { description: alasan || undefined },
    );
    fetchAll();
  };

  const tampil = filter === SEMUA ? data : data.filter((d) => d.kegiatanId === filter);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Kegiatan</span>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="h-9 w-[360px] min-w-0 bg-card">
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
          {
            key: "dokumenTeknis",
            label: "Dokumen teknis",
            render: (k) => (k.dokumenTeknis ? "Ya" : <span className="text-muted-foreground">–</span>),
            exportValue: (k) => (k.dokumenTeknis ? "Ya" : "Tidak"),
            importInfo: { contoh: "Tidak", keterangan: "Ya kalau hasil paketnya dokumen teknis, mis. DED" },
          },
          ...STANDAR.flatMap(({ k: key, label, rumus, anggaran, contoh }) => [
            {
              key,
              label,
              render: (k: Kategori) =>
                k[key] != null ? (
                  <span className="whitespace-nowrap tabular-nums">
                    {fmtStandar(k[key])} {teksSatuanStandar(pecahSatuan(k[`${key}Satuan`], anggaran))}
                  </span>
                ) : k.jenis === "UTAMA" ? (
                  <span className="whitespace-nowrap text-warn-ink">Belum diisi</span>
                ) : (
                  <span className="text-muted-foreground">–</span>
                ),
              exportValue: (k: Kategori) => k[key] ?? undefined,
              importInfo: { contoh: 20, keterangan: `Nilai standar ${label} (${rumus})` },
            },
            {
              key: `${key}Satuan`,
              label: `Satuan ${label}`,
              hanyaFile: true,
              importInfo: {
                contoh,
                keterangan: anggaran
                  ? "Wajib kalau nilainya diisi. Diawali rp, ribu, juta, atau miliar"
                  : "Wajib kalau nilainya diisi",
              },
            },
          ]),
        ]}
        onAdd={() => {
          setError("");
          setForm({
            kegiatanId: filter === SEMUA ? "" : filter,
            name: "",
            jenis: "UTAMA",
            dokumenTeknis: false,
            standar: standarDari(),
          });
        }}
        onEdit={(k) => {
          setError("");
          setForm({
            id: k.id,
            kegiatanId: k.kegiatanId,
            name: k.name,
            jenis: k.jenis,
            dokumenTeknis: k.dokumenTeknis,
            standar: standarDari(k),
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
        <DialogContent className="sm:max-w-2xl" onInteractOutside={(e) => e.preventDefault()}>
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
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                  checked={form.dokumenTeknis}
                  onChange={(e) => setForm({ ...form, dokumenTeknis: e.target.checked })}
                />
                <span>
                  Hasil paketnya dokumen teknis
                  <span className="block text-xs text-muted-foreground">
                    Paket kategori ini jadi pilihan Dokumen Teknis di paket lain.
                  </span>
                </span>
              </label>
              {form.jenis === "UTAMA" && (
                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium">Standar rasio</legend>
                  {STANDAR.map(({ k, label, rumus, anggaran }) => {
                    const s = form.standar[k];
                    const ubah = (patch: Standar) => {
                      setError("");
                      setForm({ ...form, standar: { ...form.standar, [k]: { ...s, ...patch } } });
                    };
                    return (
                      <div key={k} className="space-y-1.5">
                        <Label htmlFor={`kategori-${k}`} className="text-xs">
                          {label} <span className="font-normal text-muted-foreground">{rumus}</span>
                        </Label>
                        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[6rem_minmax(0,1fr)_auto_minmax(0,1fr)]">
                          <AngkaInput
                            id={`kategori-${k}`}
                            desimal
                            placeholder="Nilai"
                            className="h-10 max-sm:col-span-3"
                            value={s.nilai}
                            onChange={(nilai) => ubah({ nilai })}
                          />
                          {anggaran ? (
                            <Select value={s.atas} onValueChange={(atas) => ubah({ atas })}>
                              <SelectTrigger aria-label={`Satuan anggaran ${label}`} className="h-10 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {Object.entries(SATUAN_RP).map(([v, r]) => (
                                  <SelectItem key={v} value={v}>
                                    {r.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <SatuanCombobox
                              aria-label={`Satuan indikator RO ${label}`}
                              nama={s.atas}
                              placeholder="Satuan"
                              className="h-10 min-w-0"
                              onChange={(_, atas) => ubah({ atas })}
                            />
                          )}
                          <span className="text-xs text-muted-foreground">per</span>
                          <SatuanCombobox
                            aria-label={`Satuan ${label}`}
                            nama={s.bawah}
                            placeholder="Satuan"
                            className="h-10 min-w-0"
                            onChange={(_, bawah) => ubah({ bawah })}
                          />
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-[11px] text-muted-foreground">
                    Kosongkan nilainya kalau standarnya belum ditetapkan.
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

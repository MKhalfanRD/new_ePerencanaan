"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";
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
import { AngkaInput } from "@/components/ui/angka-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { LABEL_SD } from "@/components/anggaran/saldo-kegiatan";
import { CascadingWilayah, wilayahPenuh } from "@/components/map/cascading-wilayah";
import { LokasiPeta } from "@/components/map/lokasi-peta";
import { FieldControl, PetunjukBawah } from "@/components/master/field-control";
import api from "@/lib/api";
import { kondisiTerpenuhi, urutPohon } from "@/lib/form-condition";
import { GRID_FORM, KELAS_LANJUTAN, kelasLebar, petunjukPilih } from "@/lib/form-item-width";
import { kodeKategori, type KategoriPaket } from "@/lib/form-score";
import { formatRupiah, formatRupiahShort } from "@/lib/format-rupiah";
import { cocokKategori, itemIndikator, nilaiAkhir } from "@/lib/indikator";
import { labelWilayah, rowsForItem, subLabel, useSourceData } from "@/lib/option-sources";
import { KEY_TAGGING, kodePaket, type TaggingProyek } from "@/lib/tagging-paket";
import { cn } from "@/lib/utils";
import type { Komponen, Periode, RO } from "@/types";
import { JenisKategori } from "./kategori-paket";
import {
  ANGKA_TAHUN,
  PAKET_BAKU_KEYS,
  PaketLabel,
  SUMBER_DANA,
  bagianPerTahun,
  isRequiredPaketItem,
  lokasiDari,
  paketKosong,
  paketSections,
  teksLokasi,
  teksWilayah,
  totalAlokasi,
  totalPaket,
  type BarisTahun,
  type LokasiIsian,
  type PaketIsian,
} from "./paket-template";
import type { FormItemNode, FormTabNode } from "./proyek-form-dialog";
import { InputSatuan } from "./tabel-indikator";

const NONE = "__NONE__";
const KOTAK = "h-10 w-full min-w-0 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1";
const INDIKATOR = "indikator";

const kosong = (v: unknown) =>
  v == null || v === "" || v === false || (Array.isArray(v) && !v.length);
/** Isian paket (bukan yang per tahun) sudah terisi? */
function terisi(p: PaketIsian, key: string): boolean {
  switch (key) {
    case "paketSatker": return !!p.satkerId;
    case "paketName": return !!p.name.trim();
    case "paketKategori": return !!p.kategoriId;
    case "paketLokasiRo": return p.lokasiRo.length > 0;
    case "paketLokasi": return !!(teksLokasi(p) || p.provinceId);
    default: return !kosong(p.formValues[key]?.value);
  }
}

const tanpaIsian = (map: PaketIsian["formValues"], buang: FormItemNode[]) => {
  const keys = new Set(buang.map((i) => i.key));
  return Object.fromEntries(Object.entries(map).filter(([k]) => !keys.has(k)));
};

/** Kotak pilihan di jendela paket. `teks` = tulisan pilihan yang terpilih. */
function Pilih({
  id,
  value,
  teks,
  placeholder,
  disabled,
  onChange,
  children,
}: {
  id: string;
  value: string | undefined;
  teks: React.ReactNode;
  placeholder: string;
  disabled?: boolean;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <Select value={value ?? ""} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger id={id} className={KOTAK}>
        <SelectValue placeholder={placeholder}>{value ? teks : undefined}</SelectValue>
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  );
}

/** Satu tahun pelaksanaan: RO, indikator, komponen, volume, dan dananya. */
function KotakTahun({
  a,
  nomor,
  items,
  roList,
  komponenList,
  kegiatanId,
  tahunList,
  onUbah,
  onHapus,
}: {
  a: BarisTahun;
  nomor: number;
  items: FormItemNode[];
  roList: RO[];
  komponenList: Komponen[];
  kegiatanId?: string | null;
  /** Tahun yang belum dipakai kotak lain. */
  tahunList: number[];
  onUbah: (patch: Partial<BarisTahun>) => void;
  onHapus?: () => void;
}) {
  const ro = roList.find((r) => r.id === a.roId);
  const kroId = ro?.kro.id ?? a.kroId;
  // RO yang telanjur dipakai tetap terbaca walau milik kegiatan lain.
  const pilihan = roList.filter(
    (r) => r.id === a.roId || (!!kegiatanId && r.kro.kegiatan.id === kegiatanId),
  );
  const kro = [...new Map(pilihan.map((r) => [r.kro.id, r.kro])).values()].sort((x, y) =>
    x.code.localeCompare(y.code),
  );
  const komponen = komponenList
    .filter((k) => k.roId === a.roId)
    .sort((x, y) => x.code.localeCompare(y.code, undefined, { numeric: true }));
  const indikator = ro?.indikatorRO ?? [];
  const satuanIro = indikator.find((i) => i.id === a.indikatorRoId)?.satuanList ?? [];
  const total = totalAlokasi(a);
  const id = (key: string) => `${key}-${nomor}`;

  const gantiIndikator = (i: (typeof indikator)[number] | undefined) => ({
    indikatorRoId: i?.id,
    satuanIro: i?.satuanList?.[0]?.satuan.name,
  });
  // RO baru: indikator dan komponennya ikut dipilih kalau memang cuma satu.
  const gantiRo = (r: RO | undefined, idKro = kroId) => {
    const komp = komponenList.filter((k) => k.roId === r?.id);
    const iro = r?.indikatorRO ?? [];
    onUbah({
      kroId: idKro,
      roId: r?.id,
      ...gantiIndikator(iro.length === 1 ? iro[0] : undefined),
      komponenId: komp.length === 1 ? komp[0].id : undefined,
    });
  };
  const gantiKro = (idKro: string) => {
    const milik = pilihan.filter((r) => r.kro.id === idKro);
    gantiRo(milik.length === 1 ? milik[0] : undefined, idKro);
  };
  const teksKomponen = (k: Komponen) => (
    <>
      <span className="truncate">
        {k.code} {k.name}
      </span>
      {k.jenis === "PENDUKUNG" && <span className="shrink-0 text-muted-foreground">pendukung</span>}
    </>
  );

  const isi = (item: FormItemNode) => {
    const nama = <PaketLabel item={item} htmlFor={id(item.key)} />;
    if (item.key === "paketRo")
      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor={id("kro")}>{subLabel(item, "kro")}</Label>
            <Pilih
              id={id("kro")}
              value={kroId}
              teks={kro.filter((k) => k.id === kroId).map((k) => (
                <span key={k.id} className="truncate">{k.code} {k.name}</span>
              ))}
              placeholder={`Pilih ${subLabel(item, "kro")}`}
              onChange={gantiKro}
            >
              {kro.map((k) => (
                <SelectItem key={k.id} value={k.id}>
                  {k.code} {k.name}
                </SelectItem>
              ))}
            </Pilih>
          </div>
          <div className="min-w-0 space-y-2">
            {nama}
            <Pilih
              id={id(item.key)}
              value={a.roId}
              teks={ro && <span className="truncate">{ro.code} {ro.name}</span>}
              placeholder={kroId ? petunjukPilih(item) : `Pilih ${subLabel(item, "kro")} dulu`}
              disabled={!kroId}
              onChange={(v) => gantiRo(roList.find((r) => r.id === v))}
            >
              {pilihan
                .filter((r) => r.kro.id === kroId)
                .map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.code} {r.name}
                  </SelectItem>
                ))}
            </Pilih>
          </div>
        </div>
      );
    if (item.key === "paketIndikatorRo")
      return (
        <>
          {nama}
          <Pilih
            id={id(item.key)}
            value={a.indikatorRoId}
            teks={indikator.filter((i) => i.id === a.indikatorRoId).map((i) => (
              <span key={i.id} className="truncate">{i.nama}</span>
            ))}
            placeholder={
              !ro ? "Pilih RO dulu" : indikator.length ? petunjukPilih(item) : "RO ini belum punya indikator"
            }
            disabled={!indikator.length}
            onChange={(v) => onUbah(gantiIndikator(indikator.find((i) => i.id === v)))}
          >
            {!isRequiredPaketItem(item) && <SelectItem value={NONE}>Belum dipilih</SelectItem>}
            {indikator.map((i) => (
              <SelectItem key={i.id} value={i.id}>
                {i.nama}
              </SelectItem>
            ))}
          </Pilih>
        </>
      );
    if (item.key === "paketKomponen")
      return (
        <>
          {nama}
          <Pilih
            id={id(item.key)}
            value={a.komponenId}
            teks={komponen.filter((k) => k.id === a.komponenId).map((k) => (
              <React.Fragment key={k.id}>{teksKomponen(k)}</React.Fragment>
            ))}
            placeholder={
              !ro ? "Pilih RO dulu" : komponen.length ? petunjukPilih(item) : "RO ini belum punya komponen"
            }
            disabled={!komponen.length}
            onChange={(v) => onUbah({ komponenId: v === NONE ? undefined : v })}
          >
            {!isRequiredPaketItem(item) && <SelectItem value={NONE}>Belum dipilih</SelectItem>}
            {komponen.map((k) => (
              <SelectItem key={k.id} value={k.id}>
                {teksKomponen(k)}
              </SelectItem>
            ))}
          </Pilih>
        </>
      );
    const kolom = ANGKA_TAHUN[item.key];
    const volume = kolom === "volumeRo" || kolom === "volumeIro";
    return (
      <>
        {nama}
        {volume ? (
          <InputSatuan
            id={id(item.key)}
            besar
            placeholder={item.petunjuk ?? "0"}
            value={a[kolom]}
            onChange={(v) => onUbah({ [kolom]: v })}
            satuan={
              kolom === "volumeRo" ? (
                ro?.satuan?.name
              ) : satuanIro.length > 1 ? (
                <select
                  aria-label={`Satuan ${item.label}`}
                  className="max-w-full cursor-pointer bg-transparent outline-none focus-visible:underline"
                  value={a.satuanIro ?? ""}
                  onChange={(e) => onUbah({ satuanIro: e.target.value })}
                >
                  {satuanIro.map((s) => (
                    <option key={s.id}>{s.satuan.name}</option>
                  ))}
                </select>
              ) : (
                a.satuanIro
              )
            }
          />
        ) : (
          <AngkaInput
            id={id(item.key)}
            className="h-10"
            placeholder={item.petunjuk ?? "0"}
            value={a[kolom] || undefined}
            onChange={(v) => onUbah({ [kolom]: v })}
          />
        )}
      </>
    );
  };

  return (
    <div role="group" aria-label={a.tahun ? `Tahun ${a.tahun}` : "Tahun belum dipilih"} className="rounded-lg border p-3">
      <div className="mb-2 flex items-center gap-2">
        <Select value={a.tahun ? String(a.tahun) : ""} onValueChange={(v) => onUbah({ tahun: Number(v) })}>
          <SelectTrigger
            id={id("tahun")}
            aria-label="Tahun pelaksanaan"
            className="-ml-1.5 border-transparent pl-1.5 font-semibold hover:bg-muted data-placeholder:text-primary"
          >
            <SelectValue placeholder="Pilih tahun">{a.tahun || undefined}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {tahunList.map((t) => (
              <SelectItem key={t} value={String(t)}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="ml-auto text-muted-foreground tabular-nums" title={formatRupiah(total)}>
          {total ? formatRupiahShort(total) : "Rp 0"}
        </span>
        {onHapus && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={a.tahun ? `Hapus tahun ${a.tahun}` : "Hapus tahun ini"}
            onClick={onHapus}
          >
            <Trash2 aria-hidden />
          </Button>
        )}
      </div>
      <div className={GRID_FORM}>
        {items.map((item) => (
          <div key={item.key} className={cn("min-w-0 space-y-2", kelasLebar(item))}>
            {isi(item)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Letak paket: gambar di peta dan wilayahnya. */
function DialogLokasi({
  item,
  awal,
  onSimpan,
  onClose,
}: {
  item: FormItemNode;
  awal: LokasiIsian;
  onSimpan: (l: LokasiIsian) => void;
  onClose: () => void;
}) {
  const [l, setL] = useState(awal);
  const ubah = (patch: LokasiIsian) => setL((cur) => ({ ...cur, ...patch }));
  return (
    <Sheet open onOpenChange={(v) => !v && onClose()}>
      <SheetContent
        layer="2"
        className="sm:w-[min(92vw,48rem)]"
        aria-describedby={undefined}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <SheetHeader>
          <SheetTitle>{item.label}</SheetTitle>
        </SheetHeader>
        <SheetBody className="space-y-5 px-5 py-5">
          <LokasiPeta
            value={{ ...l, tipeKoordinat: l.tipeKoordinat ?? "TITIK", coordinates: l.coordinates ?? [] }}
            onChange={ubah}
            onWilayahDetected={(w) => ubah(wilayahPenuh(w))}
            height="min(320px, 45vh)"
          />
          <CascadingWilayah value={l} onChange={(w) => ubah(wilayahPenuh(w))} labels={labelWilayah(item)} />
        </SheetBody>
        <SheetFooter>
          {(teksLokasi(awal) || awal.provinceId) && (
            <Button type="button" variant="destructive" className="sm:mr-auto" onClick={() => onSimpan(lokasiDari({}))}>
              Hapus lokasi
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="button"
            onClick={() => onSimpan({ ...l, tipeKoordinat: teksLokasi(l) ? (l.tipeKoordinat ?? "TITIK") : undefined })}
          >
            Simpan lokasi
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** Jendela Tambah/Edit paket. Bagian dan isiannya dari tab Pemaketan di Form
 * Proyek; satu bagian diulang untuk tiap tahun pelaksanaan. */
export function PaketDialog({
  open,
  onClose,
  onSave,
  tabs,
  value,
  namaProyek,
  kegiatanId,
  balaiId,
  satkerTerkunci,
  tagging,
  proyekTersimpan = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Lempar error = dialog tetap terbuka (mis. ditolak server). */
  onSave: (p: PaketIsian) => Promise<void> | void;
  /** Form kegiatan proyek. */
  tabs: FormTabNode[] | undefined;
  value: PaketIsian | null;
  namaProyek?: string;
  kegiatanId?: string | null;
  balaiId?: number | null;
  /** Akun Satker: satker paket otomatis & terkunci. */
  satkerTerkunci?: string | null;
  /** Pilihan tagging dari isian proyek dan paket lain. */
  tagging: TaggingProyek;
  /** Pilihan tagging dibaca dari proyek tersimpan (bukan isian yang belum disimpan). */
  proyekTersimpan?: boolean;
}) {
  const [p, setP] = useState<PaketIsian>(paketKosong(satkerTerkunci));
  const [saving, setSaving] = useState(false);
  const [roList, setRoList] = useState<RO[]>([]);
  const [komponenList, setKomponenList] = useState<Komponen[]>([]);
  const [satkerList, setSatkerList] = useState<{ id: string; name: string }[]>([]);
  const [periodeList, setPeriodeList] = useState<Periode[]>([]);
  const [petaBuka, setPetaBuka] = useState<FormItemNode | null>(null);
  const [tanya, setTanya] = useState<{ judul: string; isi: string; tombol: string; ya: () => void } | null>(null);
  const [aktif, setAktif] = useState("");
  const bagianRef = useRef<Record<string, HTMLElement | null>>({});
  // Selama layar bergulir ke bagian yang diklik, sorotannya jangan ikut lewat.
  const tahanSorot = useRef(0);

  useEffect(() => {
    if (!open) return;
    Promise.all([api.get("/master/ro"), api.get("/master/komponen"), api.get("/master/periodes")])
      .then(([r, k, pr]) => {
        setRoList(r.data);
        setKomponenList(k.data);
        setPeriodeList(pr.data);
      })
      .catch(() => toast.error("Gagal memuat data master paket"));
  }, [open]);
  useEffect(() => {
    if (!open || !balaiId) return setSatkerList([]);
    api
      .get(`/master/satker?balaiId=${balaiId}`)
      .then((r) => setSatkerList(r.data))
      .catch(() => setSatkerList([]));
  }, [open, balaiId]);

  useEffect(() => {
    if (!open) return;
    const awal = value ?? paketKosong();
    setP({
      ...awal,
      satkerId: satkerTerkunci || awal.satkerId,
      // Selalu ada satu tahun yang siap diisi.
      alokasi: awal.alokasi.length ? awal.alokasi : [{ tahun: 0, ...awal.roLama }],
    });
    setAktif("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value]);

  const set = (patch: Partial<PaketIsian>) => setP((cur) => ({ ...cur, ...patch }));
  const setIsian = (key: string, patch: PaketIsian["formValues"][string]) =>
    setP((cur) => ({
      ...cur,
      formValues: { ...cur.formValues, [key]: { ...cur.formValues[key], ...patch } },
    }));
  const setTahun = (nomor: number, patch: Partial<BarisTahun>) =>
    setP((cur) => ({ ...cur, alokasi: cur.alokasi.map((a, i) => (i === nomor ? { ...a, ...patch } : a)) }));

  // Tahun semua periode, karena periode proyek yang mengikuti tahun paketnya.
  // Lima tahun sesudahnya untuk paket yang melewati akhir periode terakhir.
  const tahunBebas = useMemo(() => {
    const awal = Math.min(...periodeList.map((x) => x.startYear));
    const akhir = Math.max(...periodeList.map((x) => x.endYear)) + 5;
    const dipakai = new Set(p.alokasi.map((a) => a.tahun));
    return Array.from({ length: periodeList.length ? akhir - awal + 1 : 0 }, (_, i) => awal + i).filter(
      (t) => !dipakai.has(t),
    );
  }, [periodeList, p.alokasi]);
  // Tahun baru meneruskan pilihan tahun sebelumnya; volume dan dananya diisi sendiri.
  const tambahTahun = () => {
    const { kroId, roId, indikatorRoId, satuanIro, komponenId } = p.alokasi[p.alokasi.length - 1];
    const terakhir = Math.max(...p.alokasi.map((a) => a.tahun));
    const tahun = (terakhir && tahunBebas.find((t) => t > terakhir)) || 0;
    set({ alokasi: [...p.alokasi, { tahun, kroId, roId, indikatorRoId, satuanIro, komponenId }] });
  };
  const hapusTahun = (nomor: number) => {
    const a = p.alokasi[nomor];
    const ya = () => set({ alokasi: p.alokasi.filter((_, i) => i !== nomor) });
    if (!totalAlokasi(a) && !a.volumeRo && !a.volumeIro) return ya();
    setTanya({
      judul: `Hapus tahun ${a.tahun || "ini"}?`,
      isi: "Volume dan anggaran tahun ini ikut terhapus dari paket.",
      tombol: "Hapus tahun",
      ya,
    });
  };

  const semuaBagian = useMemo(() => paketSections(tabs), [tabs]);
  const indikator = useMemo(() => itemIndikator(tabs), [tabs]);
  const sourceData = useSourceData(
    semuaBagian.flatMap((s) =>
      s.items
        .filter((i) => i.key === "paketKategori" || i.key === "paketLokasiRo" || !PAKET_BAKU_KEYS.includes(i.key))
        .map((i) => (i.key === "paketLokasiRo" ? "provinsi" : i.optionSource)),
    ),
  );
  const kategoriList = ((sourceData.kategoriProyek ?? []) as KategoriPaket[]).filter(
    (k) => k.kegiatanId === kegiatanId,
  );
  const kategori = kategoriList.find((k) => k.id === p.kategoriId);
  const indikatorCocok = indikator.filter((i) => cocokKategori(i, kategori?.kode));
  const isiIndikator = (key: string) => {
    const v = p.formValues[key]?.value;
    return typeof v === "number" ? v : undefined;
  };
  // Ganti kategori: isian indikator yang tidak cocok lagi dikosongkan.
  const gantiKategori = (id?: string) => {
    const kode = kategoriList.find((k) => k.id === id)?.kode;
    const hilang = indikator.filter((i) => isiIndikator(i.key) != null && !cocokKategori(i, kode));
    const ya = () =>
      setP((cur) => ({ ...cur, kategoriId: id, formValues: tanpaIsian(cur.formValues, hilang) }));
    if (!hilang.length) return ya();
    setTanya({
      judul: "Ganti kategori paket?",
      isi: `Isian ini tidak dipakai di kategori baru dan akan dikosongkan: ${hilang.map((i) => i.label).join(", ")}.`,
      tombol: "Ganti kategori",
      ya,
    });
  };

  // Isian lain yang mengikuti RO/komponen memakai pilihan tahun pertama.
  const nilaiDiPaket = (key: string) =>
    key === "paketRo" ? p.alokasi[0]?.roId
    : key === "paketKomponen" ? p.alokasi[0]?.komponenId
    : key === "paketIndikatorRo" ? p.alokasi[0]?.indikatorRoId
    : key === "paketKategori" ? kategori?.kode
    : p.formValues[key]?.value;
  // Sumber dana yang isiannya disembunyikan tetap tampil kalau sudah ada isinya.
  const danaLama = SUMBER_DANA.filter((k) => value?.alokasi.some((a) => (a[k] ?? 0) > 0));
  // Isian lanjutan ada di bawah induknya, hanya kalau pilihannya cocok.
  const sections = semuaBagian.map((s) => {
    const items = urutPohon(
      s.items,
      (i) => !i.conditionItemId || kondisiTerpenuhi(i.conditionValue, nilaiDiPaket(i.conditionItemId)),
    );
    const dana = bagianPerTahun(s)
      ? danaLama.filter((k) => !items.some((i) => ANGKA_TAHUN[i.key] === k))
      : [];
    return {
      ...s,
      items: [
        ...items,
        ...dana.map((k): FormItemNode => {
          const key = Object.keys(ANGKA_TAHUN).find((x) => ANGKA_TAHUN[x] === k)!;
          return { id: key, key, label: LABEL_SD[k], fieldType: "NUMBER", width: "SIXTH", options: [] };
        }),
      ],
    };
  });
  const kelasIsian = (item: FormItemNode) =>
    sections.some((s) => s.items.some((i) => i.key === item.conditionItemId)) ? KELAS_LANJUTAN : kelasLebar(item);

  /** Isian wajib yang masih kosong di satu bagian; `tahun` untuk yang per tahun. */
  const kurangDi = (s: (typeof sections)[number]): { item?: FormItemNode; tahun?: number } | undefined => {
    const wajib = s.items.filter(isRequiredPaketItem);
    if (!bagianPerTahun(s)) {
      const item = wajib.find(
        (i) =>
          i.fieldType !== "UPLOAD" &&
          !terisi(p, i.key) &&
          // Kegiatan tanpa daftar kategori tetap bisa menyimpan paket.
          !(i.key === "paketKategori" && !kategoriList.length) &&
          // Proyek belum mengisi sumber tagging: tidak ada yang bisa dicentang.
          !(KEY_TAGGING.includes(i.key) && !tagging[i.key]?.pilihan.length),
      );
      return item && { item };
    }
    for (const a of p.alokasi) {
      if (!a.tahun) return {};
      const ro = roList.find((r) => r.id === a.roId);
      const item = wajib.find((i) =>
        i.key === "paketRo" ? !a.roId
        : i.key === "paketIndikatorRo" ? !!ro?.indikatorRO?.length && !a.indikatorRoId
        : i.key === "paketKomponen" ? !a.komponenId && komponenList.some((k) => k.roId === a.roId)
        : ANGKA_TAHUN[i.key]?.startsWith("volume") ? a[ANGKA_TAHUN[i.key]] == null
        : !a[ANGKA_TAHUN[i.key]],
      );
      if (item) return { item, tahun: a.tahun };
    }
  };
  const namaIndikator = tabs?.find((t) => t.key === "kinerja")?.label ?? "Aset dan kinerja";
  const daftarBagian = [
    ...sections.map((s) => ({
      id: s.id,
      label: s.label,
      // Bagian yang semua isiannya boleh kosong baru dicentang setelah ada isinya.
      lengkap: !kurangDi(s) && (bagianPerTahun(s) || s.items.some((i) => terisi(p, i.key))),
    })),
    ...(indikatorCocok.length
      ? [
          {
            id: INDIKATOR,
            label: namaIndikator,
            lengkap: indikatorCocok.every((i) => isiIndikator(i.key) != null),
          },
        ]
      : []),
  ];
  const keBagian = (id: string) => {
    tahanSorot.current = Date.now() + 1000;
    setAktif(id);
    bagianRef.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const sorot = (layar: HTMLElement) => {
    if (Date.now() < tahanSorot.current) return;
    const atas = layar.getBoundingClientRect().top + 48;
    const diBawah = layar.scrollTop + layar.clientHeight >= layar.scrollHeight - 2;
    const lewat = daftarBagian.filter(
      (b) => diBawah || (bagianRef.current[b.id]?.getBoundingClientRect().top ?? Infinity) <= atas,
    );
    setAktif(lewat[lewat.length - 1]?.id ?? "");
  };

  const simpan = async () => {
    for (const s of sections) {
      const kurang = kurangDi(s);
      if (!kurang) continue;
      keBagian(s.id);
      return toast.error(
        !kurang.item
          ? "Pilih tahun pelaksanaannya"
          : `Lengkapi "${kurang.item.label}"${kurang.tahun ? ` tahun ${kurang.tahun}` : ""}`,
      );
    }
    const kurang = indikatorCocok.find((i) => i.required && isiIndikator(i.key) == null);
    if (kurang) {
      keBagian(INDIKATOR);
      return toast.error(`Lengkapi "${kurang.label}"`);
    }
    setSaving(true);
    try {
      await onSave({
        ...p,
        alokasi: [...p.alokasi].sort((a, b) => a.tahun - b.tahun),
        formValues: tanpaIsian(p.formValues, [
          // Pemetaan kategori bisa diubah admin: isian yang tidak cocok lagi tidak dikirim.
          ...(kategoriList.length ? indikator.filter((i) => !indikatorCocok.includes(i)) : []),
          // Begitu juga isian lanjutan yang sedang tersembunyi.
          ...semuaBagian
            .flatMap((s) => s.items)
            .filter((i) => !sections.some((s) => s.items.includes(i))),
        ]),
      });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Gagal menyimpan paket", { duration: 8000 });
    } finally {
      setSaving(false);
    }
  };

  const renderTagging = (item: FormItemNode) => {
    const { pilihan: semua = [], tab = [] } = tagging[item.key] ?? {};
    const pilihan = semua.filter((o) => o.kode !== kodePaket(p.id));
    const v = p.formValues[item.key]?.value;
    const isi = Array.isArray(v) ? (v as string[]) : [];
    const pil = "shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground";
    const namaTab = tab.map((t) => t.label).join(" atau ");
    return (
      <div role="group" aria-label={item.label} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <PaketLabel item={item} />
          {tab.length > 0 && (
            <span className={pil} title={namaTab}>
              dari tab {tab.map((t) => t.nomor).join(", ")}
            </span>
          )}
        </div>
        {pilihan.length ? (
          <div className="max-h-64 space-y-2.5 overflow-y-auto rounded-lg border p-3">
            {pilihan.map((o) => (
              <label key={o.kode} className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                  checked={isi.includes(o.kode)}
                  onChange={(e) =>
                    setIsian(item.key, {
                      value: e.target.checked ? [...isi, o.kode] : isi.filter((x) => x !== o.kode),
                    })
                  }
                />
                <span className="min-w-0">
                  {o.asal && <span className="text-muted-foreground">{o.asal} · </span>}
                  {o.label}
                  {o.paket && <span className={cn(pil, "ml-2 whitespace-nowrap")}>dari daftar paket</span>}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed p-3 text-muted-foreground">
            {namaTab
              ? `Belum ada pilihan. Isi tab ${namaTab} di proyek${proyekTersimpan ? ", lalu simpan proyeknya" : ""} dulu.`
              : "Belum ada isian proyek yang masuk ke sini."}
          </p>
        )}
      </div>
    );
  };

  const R: Record<string, (item: FormItemNode) => React.ReactNode> = {
    ...Object.fromEntries(KEY_TAGGING.map((k) => [k, renderTagging])),
    paketSatker: (item) => (
      <>
        <PaketLabel item={item} htmlFor={item.key} />
        <Pilih
          id={item.key}
          value={p.satkerId}
          teks={satkerList.filter((s) => s.id === p.satkerId).map((s) => (
            <span key={s.id} className="truncate">{s.name}</span>
          ))}
          placeholder={balaiId ? petunjukPilih(item) : "Pilih balai proyek dulu"}
          disabled={!!satkerTerkunci || !balaiId}
          onChange={(v) => set({ satkerId: v === NONE ? undefined : v })}
        >
          {!isRequiredPaketItem(item) && <SelectItem value={NONE}>Belum dipilih</SelectItem>}
          {satkerList.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </Pilih>
      </>
    ),
    paketName: (item) => (
      <>
        <PaketLabel item={item} htmlFor={item.key} />
        <Input
          id={item.key}
          className="h-10"
          placeholder={item.petunjuk ?? undefined}
          value={p.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </>
    ),
    paketKategori: (item) => (
      <>
        <PaketLabel item={item} htmlFor={item.key} />
        <Pilih
          id={item.key}
          value={p.kategoriId}
          teks={kategori && <span className="truncate">{kodeKategori(kategori)} {kategori.name}</span>}
          placeholder={petunjukPilih(item)}
          disabled={!kategoriList.length}
          onChange={(v) => gantiKategori(v === NONE ? undefined : v)}
        >
          {!isRequiredPaketItem(item) && <SelectItem value={NONE}>Belum dipilih</SelectItem>}
          {kategoriList.map((k) => (
            <SelectItem key={k.id} value={k.id}>
              {kodeKategori(k)} {k.name} <JenisKategori jenis={k.jenis} />
            </SelectItem>
          ))}
        </Pilih>
        <p className="text-xs text-muted-foreground">
          {sourceData.kategoriProyek && !kategoriList.length
            ? "Kegiatan ini belum punya kategori di Master Data › Kategori Paket."
            : !kategori
              ? "Menentukan apakah paket ini dihitung di Valuasi."
              : kategori.jenis === "UTAMA"
                ? "Utama: anggaran dan volume paket ini dihitung di Valuasi."
                : "Pendukung: paket ini tidak dihitung di Valuasi."}
        </p>
      </>
    ),
    paketLokasi: (item) => {
      const teks = [teksLokasi(p), teksWilayah(p)].filter(Boolean).join(" · ");
      return (
        <>
          <PaketLabel item={item} htmlFor={item.key} />
          <button
            type="button"
            id={item.key}
            title={teks || undefined}
            className="flex h-10 w-full items-center justify-between gap-3 rounded-lg border border-input bg-background px-2.5 text-left outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={() => setPetaBuka(item)}
          >
            <span className={cn("truncate", !teks && "text-muted-foreground")}>{teks || "Belum ada di peta"}</span>
            <span className="shrink-0 font-medium text-primary">Buka peta</span>
          </button>
        </>
      );
    },
    paketLokasiRo: (item) => (
      <FieldControl
        item={{ ...item, optionSource: "provinsi" }}
        value={{ value: p.lokasiRo }}
        onChange={(v) => set({ lokasiRo: (v.value as string[]) ?? [] })}
        sourceRows={(sourceData.provinsi ?? []).map((x) => ({ value: x.id, label: x.name }))}
      />
    ),
  };

  const isiBagian = (s: (typeof sections)[number]) =>
    bagianPerTahun(s) ? (
      <div className="space-y-3">
        {p.alokasi.map((a, i) => (
          <KotakTahun
            key={i}
            a={a}
            nomor={i}
            items={s.items}
            roList={roList}
            komponenList={komponenList}
            kegiatanId={kegiatanId}
            tahunList={[...tahunBebas, a.tahun].filter(Boolean).sort((x, y) => x - y)}
            onUbah={(patch) => setTahun(i, patch)}
            onHapus={p.alokasi.length > 1 ? () => hapusTahun(i) : undefined}
          />
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" onClick={tambahTahun} disabled={!tahunBebas.length}>
            <Plus aria-hidden />
            Tambah tahun
          </Button>
          {p.alokasi.length > 1 && (
            <p className="px-3 text-muted-foreground">
              Total {p.alokasi.length} tahun{" "}
              <b className="font-semibold text-foreground tabular-nums" title={formatRupiah(totalPaket(p))}>
                {totalPaket(p) ? formatRupiahShort(totalPaket(p)) : "Rp 0"}
              </b>
            </p>
          )}
        </div>
      </div>
    ) : (
      <div className={cn(GRID_FORM, "gap-4")}>
        {s.items
          .filter((item) => R[item.key] || item.fieldType !== "UPLOAD")
          .map((item) => (
            <div key={item.id} className={cn("min-w-0 space-y-2", kelasIsian(item))}>
              {R[item.key]?.(item) ?? (
                <FieldControl
                  item={item}
                  value={p.formValues[item.key]}
                  onChange={(patch) => setIsian(item.key, patch)}
                  sourceRows={rowsForItem(item, sourceData, nilaiDiPaket, kegiatanId)}
                />
              )}
              <PetunjukBawah item={item} />
            </div>
          ))}
      </div>
    );

  const bagian = (id: string, judul: string, isi: React.ReactNode) => (
    <section
      key={id}
      ref={(el) => {
        bagianRef.current[id] = el;
      }}
      aria-label={judul}
      className="scroll-mt-5 space-y-3"
    >
      <h3 className="font-semibold">{judul}</h3>
      {isi}
    </section>
  );

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent layer="2" onInteractOutside={(e) => e.preventDefault()}>
        <SheetHeader className="gap-3">
          <div className="flex items-baseline justify-between gap-4">
            <SheetTitle className="shrink-0">
              {value ? "Edit paket" : "Tambah paket"}
              {p.kodePaket && (
                <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{p.kodePaket}</span>
              )}
            </SheetTitle>
            <SheetDescription className="truncate" title={namaProyek}>
              {namaProyek}
            </SheetDescription>
          </div>
          {daftarBagian.length > 1 && (
            <nav aria-label="Bagian paket" className="flex flex-wrap gap-1.5">
              {daftarBagian.map((b) => {
                const ini = b.id === (aktif || daftarBagian[0].id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    aria-current={ini || undefined}
                    onClick={() => keBagian(b.id)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      ini ? "border-primary/40 bg-primary-soft text-primary-ink" : "hover:bg-muted",
                    )}
                  >
                    {b.lengkap && <Check size={13} className="text-ok" role="img" aria-label="Lengkap" />}
                    {b.label}
                  </button>
                );
              })}
            </nav>
          )}
        </SheetHeader>

        <SheetBody className="space-y-6 px-5 py-5" onScroll={(e) => sorot(e.currentTarget)}>
          {sections.map((s) => bagian(s.id, s.label, isiBagian(s)))}
          {indikatorCocok.length > 0 &&
            bagian(
              INDIKATOR,
              namaIndikator,
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full">
                  <thead className="bg-tier-2 text-left text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Indikator untuk kategori {kategori && kodeKategori(kategori)}
                      </th>
                      <th scope="col" className="w-28 px-3 py-2 font-medium sm:w-52">
                        Volume paket ini
                      </th>
                      <th scope="col" className="w-20 px-3 py-2 font-medium sm:w-32">
                        Satuan
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {indikatorCocok.map((i) => (
                      <tr key={i.id} className="border-t">
                        <td className="px-3 py-1.5">
                          <label htmlFor={i.key}>
                            {i.label}
                            {i.required && <span className="text-destructive"> *</span>}
                          </label>
                          {i.indikator?.gabung === "PROYEK" && (
                            <p className="text-xs text-muted-foreground">Acuan saja, tambahannya diisi di proyek</p>
                          )}
                          {nilaiAkhir(i.indikator) && (
                            <p className="text-xs text-muted-foreground">Isi nilai akhirnya, bukan tambahannya</p>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          <AngkaInput
                            id={i.key}
                            desimal
                            placeholder="0"
                            value={isiIndikator(i.key)}
                            onChange={(v) => setIsian(i.key, { value: v })}
                          />
                        </td>
                        <td className="px-3 py-1.5 text-muted-foreground">{i.indikator?.satuan || "menyusul"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>,
            )}
          {!sections.length && (
            <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
              Isian paket belum ada. Admin menambahkannya di Master Data › Form Proyek, tab Pemaketan.
            </p>
          )}
        </SheetBody>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="button" onClick={simpan} disabled={saving}>
            {saving && <Loader2 className="animate-spin" aria-hidden />}
            Simpan paket
          </Button>
        </SheetFooter>

        {petaBuka && (
          <DialogLokasi
            item={petaBuka}
            awal={lokasiDari(p)}
            onClose={() => setPetaBuka(null)}
            onSimpan={(l) => {
              set(l);
              setPetaBuka(null);
            }}
          />
        )}
        <AlertDialog open={!!tanya} onOpenChange={(v) => !v && setTanya(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{tanya?.judul}</AlertDialogTitle>
              <AlertDialogDescription>{tanya?.isi}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Batal</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => tanya?.ya()}>
                {tanya?.tombol}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlignLeft,
  Calculator,
  Calendar,
  CircleDot,
  Gauge,
  Hash,
  SquareCheck,
  Table2,
  Type,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { KOLOM_BAWAAN } from "@/lib/daftar-isian";
import { bagianPerTahun } from "@/components/proyek/paket-template";
import type {
  FormItemNode,
  FormItemOption,
  FormTabNode,
  FormTemplateTree,
} from "@/components/proyek/proyek-form-dialog";

/**
 * Isi & semua perubahan halaman Master Data › Form Proyek. Tiap perubahan
 * langsung terlihat, dikirim berurutan, dan bisa diurungkan (kecuali hapus).
 */

export type Bagian = FormTabNode["sections"][number];
export type Jenis = "tab" | "bagian" | "isian" | "pilihan";
/** Yang baru ditambah dan belum diberi nama. */
export type Draf =
  | { jenis: "tab"; label?: string }
  | { jenis: "bagian"; label?: string }
  | {
      jenis: "isian";
      sectionId: string;
      fieldType: string;
      /** Isian lanjutan: muncul kalau `induk` dijawab `nilai`. */
      induk?: { key: string; nilai: string };
      label?: string;
    };
export const ID_DRAF = "draf";

export const JENIS_ISIAN: Record<string, { nama: string; contoh?: string; ikon: LucideIcon }> = {
  TEXT: { nama: "Teks singkat", contoh: "Nama, nomor", ikon: Type },
  FIELDBOX: { nama: "Teks panjang", contoh: "Uraian", ikon: AlignLeft },
  NUMBER: { nama: "Angka", contoh: "Volume, jumlah", ikon: Hash },
  DATE: { nama: "Tanggal", ikon: Calendar },
  DROPDOWN: { nama: "Pilih satu", contoh: "Daftar pilihan", ikon: CircleDot },
  CHECKBOX: { nama: "Centang", contoh: "Bisa lebih dari satu", ikon: SquareCheck },
  DAFTAR: { nama: "Daftar", contoh: "Tabel beberapa baris", ikon: Table2 },
  UPLOAD: { nama: "Unggah dokumen", ikon: Upload },
  INDIKATOR: { nama: "Indikator", contoh: "Eksisting dan paket", ikon: Gauge },
  RASIO: { nama: "Rasio", contoh: "Dihitung otomatis", ikon: Calculator },
};
/** Jenis yang bisa ditambah di satu tab. */
export const jenisUntuk = (tabKey: string, lanjutan = false) =>
  Object.keys(JENIS_ISIAN).filter(
    (j) =>
      // Dokumen dan daftar menempel ke proyek, bukan ke paket.
      (!["UPLOAD", "DAFTAR"].includes(j) || tabKey !== "pemaketan") &&
      (j !== "INDIKATOR" || (tabKey === "kinerja" && !lanjutan)) &&
      (j !== "RASIO" || (tabKey === "valuasi" && !lanjutan)),
  );
/** Isi awal jenis yang tidak bisa kosong. */
export const BAWAAN: Record<string, Partial<FormItemNode>> = {
  DAFTAR: { width: "FULL", konfig: { kolom: KOLOM_BAWAAN } },
  INDIKATOR: { width: "FULL", indikator: { satuan: "", kategori: [], gabung: "JUMLAH" } },
  RASIO: {
    rasio: { pembilang: "A", penyebut: "B", operator: "<", satuan: "miliar" },
    thresholdValue: 0,
  },
};
/** Isian yang sedang diberi nama, untuk digambar di form. */
export const isianDraf = (d: Extract<Draf, { jenis: "isian" }>): FormItemNode => ({
  id: ID_DRAF,
  key: ID_DRAF,
  label: d.label ?? "",
  fieldType: d.fieldType,
  options: [],
  ...BAWAAN[d.fieldType],
});

/** Isian biasa di satu bagian: bukan isian lanjutan milik isian lain di situ. */
export const akarDari = (b: Bagian) => {
  const keys = new Set(b.items.map((i) => i.key));
  return b.items.filter((i) => !i.conditionItemId || !keys.has(i.conditionItemId));
};
export const lanjutanDari = (b: Bagian, item: FormItemNode) =>
  b.items.filter((i) => i.conditionItemId === item.key);
export const turunanDari = (b: Bagian, item: FormItemNode): FormItemNode[] =>
  lanjutanDari(b, item).flatMap((i) => [i, ...turunanDari(b, i)]);

/** Tempat satu tab, bagian, isian, atau pilihan di dalam form. */
export function letak(
  tabs: FormTabNode[],
  id?: string,
): { tab: FormTabNode; bagian?: Bagian; isian?: FormItemNode; pilihan?: FormItemOption } | null {
  for (const tab of tabs) {
    if (tab.id === id) return { tab };
    for (const bagian of tab.sections) {
      if (bagian.id === id) return { tab, bagian };
      for (const isian of bagian.items) {
        if (isian.id === id) return { tab, bagian, isian };
        const pilihan = isian.options.find((o) => o.id === id);
        if (pilihan) return { tab, bagian, isian, pilihan };
      }
    }
  }
  return null;
}

const gantiNode = <T extends { id: string }>(x: T, id: string, data: object): T =>
  x.id === id ? { ...x, ...data } : x;
const terapkanUbah = (tabs: FormTabNode[], id: string, data: object): FormTabNode[] =>
  tabs.map((t) => ({
    ...gantiNode(t, id, data),
    sections: t.sections.map((s) => ({
      ...gantiNode(s, id, data),
      items: s.items.map((i) => ({
        ...gantiNode(i, id, data),
        options: i.options.map((o) => gantiNode(o, id, data)),
      })),
    })),
  }));

/** Yang satu daftar dengan sasaran `l`, menurut urutan tersimpannya. */
const sedaftar = (
  tabs: FormTabNode[],
  jenis: Jenis,
  l: NonNullable<ReturnType<typeof letak>>,
): { id: string; label: string; isActive?: boolean; perPaket?: boolean }[] =>
  jenis === "tab"
    ? tabs
    : jenis === "bagian"
      ? l.tab.sections
      : jenis === "isian"
        ? akarDari(l.bagian!)
        : l.isian!.options;

type Pindah = { id: string; sectionId: string };
const terapkanUrutan = (tabs: FormTabNode[], ids: string[], pindah?: Pindah): FormTabNode[] => {
  const asal = pindah && letak(tabs, pindah.id);
  const dibawa = asal?.isian ? [asal.isian, ...turunanDari(asal.bagian!, asal.isian)] : [];
  const nomor = new Map(ids.map((id, i) => [id, i]));
  const urut = <T extends { id: string }>(list: T[]) =>
    [...list].sort((a, b) => (nomor.get(a.id) ?? 1e6) - (nomor.get(b.id) ?? 1e6));
  return urut(tabs).map((t) => ({
    ...t,
    sections: urut(t.sections).map((s) => ({
      ...s,
      items: urut([
        ...s.items.filter((i) => !dibawa.includes(i)),
        ...(s.id === pindah?.sectionId ? dibawa : []),
      ]).map((i) => ({ ...i, options: urut(i.options) })),
    })),
  }));
};

const JALUR: Record<Jenis, string> = {
  tab: "form-tab",
  bagian: "form-section",
  isian: "form-item",
  pilihan: "form-item-option",
};
const kunciDari = (nama: string) =>
  nama.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "isian";

type Urung = { id: string; teks: string; balik: (tabs: FormTabNode[]) => unknown };
type FormKegiatan = FormTemplateTree & { kegiatanId: string };

export function useFormProyek(kegiatanId: string) {
  const [dimuat, setForm] = useState<FormKegiatan | null>(null);
  const form = dimuat?.kegiatanId === kegiatanId ? dimuat : null;
  const [tabKey, setTabKey] = useState("");
  // Tab Pemaketan: yang dilihat isian proyek atau isian tiap paket.
  const [perPaket, setPerPaket] = useState(false);
  // Isian atau bagian yang diklik; kosong = panel mengatur tabnya.
  const [terpilih, setTerpilih] = useState<string | null>(null);
  const [draf, setDraf] = useState<Draf | null>(null);
  const [status, setStatus] = useState<"" | "menyimpan" | "tersimpan" | "gagal">("");
  const [riwayat, setRiwayat] = useState<Urung[]>([]);
  // Dibacakan pembaca layar setelah urutan berubah.
  const [pesan, setPesan] = useState("");
  // [data-fokus] yang difokus setelah layar digambar ulang.
  const fokus = useRef("");

  const kegiatanKini = useRef(kegiatanId);
  const antrean = useRef<Promise<unknown>>(Promise.resolve());
  const nomor = useRef(0);

  const muat = async () => {
    const id = kegiatanKini.current;
    if (!id) return;
    const saat = nomor.current;
    const isi = await api
      .get(`/master/form-template/${id}`)
      .then((r): FormTemplateTree => r.data)
      .catch(() => null);
    // Ada perubahan baru selagi dimuat: tunggu yang itu tersimpan.
    if (kegiatanKini.current !== id || nomor.current !== saat) return;
    setForm((lama) =>
      isi
        ? { ...isi, kegiatanId: id }
        : lama?.kegiatanId === id
          ? lama
          : { kegiatanId: id, tabs: [], gagal: true },
    );
  };
  useEffect(() => {
    kegiatanKini.current = kegiatanId;
    setTerpilih(null);
    setDraf(null);
    setRiwayat([]);
    setStatus("");
    muat();
  }, [kegiatanId]);

  const tabs = form?.tabs ?? [];
  const tab = tabs.find((t) => t.key === tabKey) ?? tabs[0];

  /** Kirim satu perubahan setelah yang sebelumnya selesai. `lokal` langsung
   * terlihat; kalau gagal, form kembali seperti di server. null = gagal. */
  const kirim = <T,>(
    kerja: () => Promise<T>,
    lokal?: (tabs: FormTabNode[]) => FormTabNode[],
  ): Promise<T | null> => {
    const ini = ++nomor.current;
    setStatus("menyimpan");
    if (lokal) setForm((f) => f && { ...f, tabs: lokal(f.tabs) });
    const hasil = antrean.current.then(async () => {
      let isi: T | null = null;
      let gagal = false;
      try {
        isi = await kerja();
      } catch (err: any) {
        gagal = true;
        toast.error(
          err.response?.data?.message || "Belum tersimpan. Periksa koneksi, lalu coba lagi.",
          { duration: 8000 },
        );
      }
      if (ini === nomor.current) {
        await muat();
        setStatus(gagal ? "gagal" : "tersimpan");
      }
      return isi;
    });
    antrean.current = hasil;
    return hasil;
  };
  const catat = async (u: Urung, hasil: Promise<unknown>) => {
    setRiwayat((r) => [...r, u]);
    if ((await hasil) === null) setRiwayat((r) => r.filter((x) => x !== u));
  };

  const ubah = (jenis: Jenis, id: string, data: Record<string, unknown>) => {
    const l = letak(tabs, id);
    const node = l?.pilihan ?? l?.isian ?? l?.bagian ?? l?.tab;
    if (!node) return;
    const lama = Object.fromEntries(
      Object.keys(data).map((k) => [k, (node as unknown as Record<string, unknown>)[k] ?? null]),
    );
    if (JSON.stringify(lama) === JSON.stringify(data)) return;
    const simpan = (isi: Record<string, unknown>) =>
      kirim(
        () => api.patch(`/master/${JALUR[jenis]}/${id}`, isi),
        (t) => terapkanUbah(t, id, isi),
      );
    catat({ id, teks: `Perubahan “${node.label}”`, balik: () => simpan(lama) }, simpan(data));
  };

  /** Urutan baru; `keBagian` = isian sekalian pindah bagian. */
  const susun = (jenis: Jenis, id: string, ids: string[], keBagian?: string) => {
    const l = letak(tabs, id);
    if (!l) return;
    const lama = sedaftar(tabs, jenis, l).map((x) => x.id);
    const nama = (l.pilihan ?? l.isian ?? l.bagian ?? l.tab).label;
    const pindah = !!keBagian && keBagian !== l.bagian?.id;
    if (!pindah && lama.join() === ids.join()) return;
    const simpan = (urutan: string[], sectionId?: string) => {
      const p = sectionId ? { id, sectionId } : undefined;
      return kirim(
        () => api.patch("/master/form-urutan", { jenis, ids: urutan, pindah: p }),
        (t) => terapkanUrutan(t, urutan, p),
      );
    };
    catat(
      {
        id,
        teks: `Letak “${nama}”`,
        balik: (kini) =>
          simpan(lama.filter((x) => letak(kini, x)), pindah ? l.bagian!.id : undefined),
      },
      simpan(ids, pindah ? keBagian : undefined),
    );
    setPesan(`${nama} di urutan ${ids.indexOf(id) + 1} dari ${ids.length}`);
  };
  /** Taruh di sebelum/sesudah `dekat`; `akhir:<bagian>` = paling bawah bagian itu. */
  const lepas = (jenis: Jenis, id: string, dekat: string, sesudah: boolean) => {
    const akhir = dekat.startsWith("akhir:");
    const l = letak(tabs, akhir ? dekat.slice(6) : dekat);
    if (!l || dekat === id) return;
    const asal = letak(tabs, id);
    if (jenis === "isian" && bagianPerTahun(asal!.bagian!) !== bagianPerTahun(l.bagian!)) {
      const satu = bagianPerTahun(l.bagian!) ? l.bagian! : asal!.bagian!;
      toast.info(`“${satu.label}” diulang untuk tiap tahun paket, jadi isiannya tetap`);
      return;
    }
    const ids = sedaftar(tabs, jenis, l)
      .map((x) => x.id)
      .filter((x) => x !== id);
    ids.splice(akhir ? ids.length : ids.indexOf(dekat) + (sesudah ? 1 : 0), 0, id);
    susun(jenis, id, ids, jenis === "isian" ? l.bagian!.id : undefined);
    if (jenis !== "isian") return;
    setTabKey(l.tab.key);
    setPerPaket(!!l.bagian!.perPaket);
  };
  /** Satu langkah maju/mundur, melewati yang tidak terlihat. Isian di ujung
   * bagian lanjut ke bagian sebelahnya. */
  const geser = (jenis: Jenis, id: string, arah: -1 | 1) => {
    const l = letak(tabs, id);
    if (!l) return;
    const terlihat = (x: { id: string; isActive?: boolean; perPaket?: boolean }) =>
      x.id === id || x.isActive !== false || jenis === "tab" || jenis === "pilihan";
    const kelompok = l.tab.sections.filter(
      (b) =>
        !!b.perPaket === !!l.bagian?.perPaket &&
        (b.id === l.bagian?.id || terlihat(b)) &&
        (jenis !== "isian" || bagianPerTahun(b) === bagianPerTahun(l.bagian!)),
    );
    const list = (jenis === "bagian" ? kelompok : sedaftar(tabs, jenis, l)).filter(terlihat);
    const sebelah = list[list.findIndex((x) => x.id === id) + arah];
    if (sebelah) return lepas(jenis, id, sebelah.id, arah > 0);
    const bagian = jenis === "isian" && kelompok[kelompok.indexOf(l.bagian!) + arah];
    if (!bagian) return;
    const pertama = arah > 0 && akarDari(bagian).find(terlihat);
    lepas(jenis, id, pertama ? pertama.id : `akhir:${bagian.id}`, false);
  };

  /** Beri nama yang baru ditambah = baru disimpan. */
  const tambah = async (nama: string) => {
    if (!draf || !tab) return;
    const d = { ...draf, label: nama };
    setDraf(d);
    const [jalur, isi] =
      d.jenis === "tab"
        ? [JALUR.tab, { kegiatanId, label: nama }]
        : d.jenis === "bagian"
          ? [
              JALUR.bagian,
              { tabId: tab.id, key: kunciDari(nama), label: nama, perPaket: tab.key === "pemaketan" && perPaket },
            ]
          : [
              JALUR.isian,
              {
                ...BAWAAN[d.fieldType],
                sectionId: d.sectionId,
                key: kunciDari(nama),
                label: nama,
                fieldType: d.fieldType,
                conditionItemId: d.induk?.key,
                conditionValue: d.induk && JSON.stringify([d.induk.nilai]),
              },
            ];
    const res = await kirim(() => api.post(`/master/${jalur}`, isi));
    setDraf((kini) => (kini === d ? null : kini));
    if (!res) return;
    const { id, key } = res.data as { id: string; key: string };
    // Pilih satu/centang langsung menunggu pilihannya diketik, daftar kolomnya.
    fokus.current =
      d.jenis === "isian" && ["DROPDOWN", "CHECKBOX", "DAFTAR"].includes(d.fieldType)
        ? `pilihan-${id}`
        : `pegangan-${id}`;
    if (d.jenis === "tab") setTabKey(key);
    // Admin sudah mengklik yang lain selagi disimpan: biarkan di sana.
    setTerpilih((kini) => (kini !== terpilih ? kini : d.jenis === "tab" ? null : id));
    catat(
      {
        id,
        teks: `Tambahan “${nama}”`,
        balik: () => kirim(() => api.delete(`/master/${jalur}/${id}`)),
      },
      Promise.resolve(true),
    );
  };

  /** Pilihan baru, satu atau beberapa sekaligus (tempel). */
  const tambahPilihan = async (item: FormItemNode, baris: { value: string; label: string; score?: number }[]) => {
    const baru = await kirim(async () => {
      const ids: string[] = [];
      for (const b of baris)
        ids.push((await api.post(`/master/${JALUR.pilihan}`, { itemId: item.id, ...b })).data.id);
      return ids;
    });
    if (!baru?.length) return;
    catat(
      {
        id: baru[0],
        teks: baru.length > 1 ? `Tambahan ${baru.length} pilihan` : `Tambahan “${baris[0].label}”`,
        balik: () =>
          kirim(async () => {
            for (const id of baru) await api.delete(`/master/${JALUR.pilihan}/${id}`);
          }),
      },
      Promise.resolve(true),
    );
  };

  const ubahTampilSkor = (nilai: boolean) => {
    const simpan = (v: boolean) =>
      kirim(() => api.patch(`/master/form-template/${kegiatanId}`, { tampilSkor: v }));
    catat({ id: tab.id, teks: "Tampilan skor", balik: () => simpan(!nilai) }, simpan(nilai));
  };

  // Yang sudah diberi nama sedang disimpan, jadi tidak ikut dibatalkan.
  const batalTambah = () => setDraf((d) => (d?.label ? d : null));
  const pilih = (id: string | null) => {
    batalTambah();
    setTerpilih(id);
    const l = letak(tabs, id ?? undefined);
    if (l) setTabKey(l.tab.key);
    if (l?.bagian) setPerPaket(!!l.bagian.perPaket);
  };

  // Yang sasarannya sudah dihapus tidak bisa diurungkan lagi.
  const urung = riwayat.filter((u) => letak(tabs, u.id)).at(-1);
  const urungkan = () => {
    if (!urung) return;
    const l = letak(tabs, urung.id)!;
    pilih(l.isian?.id ?? l.bagian?.id ?? null);
    setTabKey(l.tab.key);
    setRiwayat((r) => r.slice(0, r.indexOf(urung)));
    urung.balik(tabs);
    toast.success(`${urung.teks} diurungkan`);
  };

  return {
    form,
    tabs,
    tab,
    tampilSkor: !!form?.tampilSkor,
    bukaTab: (key: string) => {
      setTabKey(key);
      setTerpilih(null);
      batalTambah();
    },
    perPaket,
    setPerPaket: (v: boolean) => {
      setPerPaket(v);
      setTerpilih(null);
      batalTambah();
    },
    lihatPerPaket: setPerPaket,
    terpilih,
    pilih,
    draf,
    mulaiTambah: setDraf,
    batalTambah,
    fokus,
    status,
    urung,
    urungkan,
    ubah,
    lepas,
    geser,
    pesan,
    tambah,
    tambahPilihan,
    ubahTampilSkor,
    hapus: (jenis: Jenis, id: string) => kirim(() => api.delete(`/master/${JALUR[jenis]}/${id}`)),
    /** Tunggu semua perubahan tersimpan. */
    tuntas: () => antrean.current,
    muatUlang: async () => {
      setRiwayat([]);
      setTerpilih(null);
      await muat();
    },
  };
}
export type FormProyek = ReturnType<typeof useFormProyek>;

import { Badge, type DotColor } from "@/components/ui/badge";
import { LABEL_AKSI, type AksiPemeriksaan, type JejakPemeriksaan } from "@/lib/alur-status";
import type { Proyek } from "@/types";

/**
 * Persetujuan di tab Evaluasi: Pembina memeriksa, lalu SSPSDA memutuskan.
 * Keduanya diberikan dari halaman Pemeriksaan; di form cuma ditampilkan.
 */
export const PERSETUJUAN = {
  catatanPembina: {
    aksi: ["SESUAI", "REVISI"],
    belum: "Belum diperiksa",
    petunjuk: "Catatan Pembina tampil di sini setelah proyek diperiksa.",
  },
  catatanSspsda: {
    aksi: ["SETUJU", "KEMBALIKAN"],
    belum: "Belum diputuskan",
    petunjuk: "Catatan SSPSDA tampil di sini setelah proyek diputuskan.",
  },
} satisfies Record<string, { aksi: AksiPemeriksaan[]; belum: string; petunjuk: string }>;
export type KunciPersetujuan = keyof typeof PERSETUJUAN;

type Isi = Partial<Pick<Proyek, "status" | "pemeriksaan" | KunciPersetujuan>> | null | undefined;

const oleh = (j: JejakPemeriksaan) =>
  `${j.user.name}${j.user.role?.name ? ` (${j.user.role.name})` : ""}, ${new Date(j.createdAt).toLocaleString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })}`;

/** Hasil untuk pengajuan terakhir, dan catatan yang pernah ditulis sebelumnya. */
function persetujuan(kunci: KunciPersetujuan, p: Isi, petunjuk?: string | null) {
  const { aksi, belum, petunjuk: bawaan } = PERSETUJUAN[kunci];
  const jejak = p?.pemeriksaan ?? [];
  const milik = (j: JejakPemeriksaan) => (aksi as AksiPemeriksaan[]).includes(j.aksi);
  const ajukan = jejak.findIndex((j) => j.aksi === "AJUKAN");
  const kini = ajukan < 0 ? jejak : jejak.slice(0, ajukan);
  const hasil = kini.find(milik);
  const lama = jejak.find((j) => milik(j) && j !== hasil && j.catatan);
  const disetujui = p?.status === "APPROVED";
  const tanpaPembina = kunci === "catatanPembina" && (disetujui || kini.some((j) => j.aksi === "KEMBALIKAN"));
  const [label, warna, isi]: [string, DotColor, string] = hasil
    ? [
        LABEL_AKSI[hasil.aksi],
        hasil.aksi === "SESUAI" || hasil.aksi === "SETUJU" ? "emerald" : "rose",
        hasil.catatan || "Tidak ada catatan.",
      ]
    : tanpaPembina
      ? ["Tanpa pemeriksaan", "slate", "Proyek ini diputuskan SSPSDA tanpa pemeriksaan Pembina."]
      : disetujui
        ? ["Disetujui", "emerald", "Tidak ada catatan."]
        : [belum, "slate", petunjuk || bawaan];
  return {
    label,
    warna,
    isi,
    adaCatatan: !!hasil?.catatan,
    oleh: hasil && oleh(hasil),
    sebelumnya: [
      lama && `${LABEL_AKSI[lama.aksi]}, ${oleh(lama)}: “${lama.catatan}”`,
      p?.[kunci] && `“${p[kunci]}”`,
    ].filter((x): x is string => !!x),
  };
}

export function KartuPersetujuan({
  kunci,
  nama,
  proyek,
  petunjuk,
}: {
  kunci: KunciPersetujuan;
  nama: React.ReactNode;
  proyek: Isi;
  petunjuk?: string | null;
}) {
  const x = persetujuan(kunci, proyek, petunjuk);
  return (
    <div className="space-y-2.5 rounded-lg border px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium">{nama}</p>
        <Badge variant="dot" dotColor={x.warna}>
          {x.label}
        </Badge>
      </div>
      <p
        className={
          x.adaCatatan
            ? "rounded-md bg-tier-1 px-3 py-2.5 text-sm whitespace-pre-wrap"
            : "rounded-md bg-tier-1 px-3 py-2.5 text-sm text-muted-foreground"
        }
      >
        {x.isi}
      </p>
      {x.oleh && <p className="text-xs text-muted-foreground">{x.oleh}</p>}
      {x.sebelumnya.map((s) => (
        <p key={s} className="text-xs whitespace-pre-wrap text-muted-foreground">
          Sebelumnya: {s}
        </p>
      ))}
    </div>
  );
}

/** Isi yang sama untuk detail proyek dan file export ("\n" = baris baru di file). */
export function isiPersetujuan(kunci: KunciPersetujuan, proyek: Isi) {
  const x = persetujuan(kunci, proyek);
  return (
    <>
      <p>
        <b>{x.label}</b>
        {x.oleh && ` · ${x.oleh}`}
        {"\n"}
      </p>
      {x.adaCatatan && (
        <p className="whitespace-pre-wrap">
          {x.isi}
          {"\n"}
        </p>
      )}
      {x.sebelumnya.map((s) => (
        <p key={s} className="mt-1 text-[13px] whitespace-pre-wrap text-muted-foreground">
          Sebelumnya: {s}
          {"\n"}
        </p>
      ))}
    </>
  );
}

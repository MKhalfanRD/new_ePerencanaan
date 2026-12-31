"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const fmt = (n: number, desimal: number) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: desimal });

/** Input angka dengan pemisah ribuan (1.250.000) — nilai keluar number. */
export function AngkaInput({
  value,
  onChange,
  desimal = false,
  className,
  ...rest
}: {
  value: number | undefined | null;
  onChange: (v: number | undefined) => void;
  desimal?: boolean;
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  const tampil = (v: number | undefined | null) =>
    v == null ? "" : fmt(v, desimal ? 4 : 0);
  const [teks, setTeks] = useState(tampil(value));
  const baca = (t: string) => {
    const [bulat, pecahan] = t.replace(/\./g, "").split(",");
    if (!bulat && !pecahan) return undefined;
    return Number(`${bulat || 0}${pecahan ? `.${pecahan}` : ""}`);
  };
  useEffect(() => {
    if (baca(teks) !== (value ?? undefined)) setTeks(tampil(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      {...rest}
      inputMode={desimal ? "decimal" : "numeric"}
      className={cn("text-right tabular-nums", className)}
      value={teks}
      onChange={(e) => {
        const [b, ...p] = e.target.value.replace(/\./g, "").split(",");
        const bulat = b.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
        const pecahan =
          desimal && p.length ? `,${p.join("").replace(/\D/g, "").slice(0, 4)}` : "";
        const t = (bulat ? Number(bulat).toLocaleString("id-ID") : "") + pecahan;
        setTeks(t);
        onChange(baca(t));
      }}
    />
  );
}

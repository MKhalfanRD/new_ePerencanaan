import { describe, expect, it } from "vitest";
import { kondisiTerpenuhi, urutPohon } from "../form-condition";

describe("form-condition", () => {
  it("isian lanjutan tepat di bawah induknya, urutan lainnya tetap", () => {
    const isian = (key: string, conditionItemId?: string) => ({ key, conditionItemId });
    const urut = urutPohon([
      isian("a"),
      isian("b"),
      isian("cucu", "anak"),
      isian("anak", "a"),
      // Induknya di bagian lain: tetap di tempatnya.
      isian("c", "di-bagian-lain"),
    ]);
    expect(urut.map((i) => i.key)).toEqual(["a", "anak", "cucu", "b", "c"]);
  });

  it("induk tersembunyi = isian lanjutannya ikut hilang", () => {
    const items = [
      { key: "a" },
      { key: "anak", conditionItemId: "a" },
      { key: "cucu", conditionItemId: "anak" },
    ];
    expect(urutPohon(items, (i) => i.key !== "anak").map((i) => i.key)).toEqual(["a"]);
  });

  it("muncul kalau salah satu pilihannya dijawab", () => {
    expect(kondisiTerpenuhi('["x","y"]', "y")).toBe(true);
    expect(kondisiTerpenuhi('["x","y"]', ["z", "x"])).toBe(true);
    expect(kondisiTerpenuhi('["true"]', true)).toBe(true);
    expect(kondisiTerpenuhi('["x"]', "")).toBe(false);
    expect(kondisiTerpenuhi(null, "x")).toBe(false);
  });
});

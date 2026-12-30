import type { PointerEvent as SentuhReact } from "react";

/**
 * Menyeret untuk mengubah urutan, dengan mouse, sentuhan, atau pena.
 * Yang diseret dan tujuannya sama-sama elemen [data-jatuh=<jenis>] dengan
 * data-id. Garis tempat jatuhnya digambar CSS dari data-garis (globals.css).
 */
export function mulaiSeret(
  e: SentuhReact<HTMLElement>,
  jenis: string,
  id: string,
  nama: string,
  lepas: (dekat: string, sesudah: boolean) => void,
) {
  if (e.button !== 0) return;
  const gagang = e.currentTarget;
  const { pointerId, clientX: x0, clientY: y0 } = e;
  const elemen = document.querySelector(`[data-jatuh="${jenis}"][data-id="${id}"]`);
  // Yang ikut bergulir saat diseret ke tepi: kotak bergulir terdekat, atau halaman.
  let kotak: Element | null = gagang.parentElement;
  while (kotak && !(/auto|scroll/.test(getComputedStyle(kotak).overflowY) && kotak.scrollHeight > kotak.clientHeight))
    kotak = kotak.parentElement;
  let bayangan: HTMLElement | null = null;
  let tujuan: HTMLElement | null = null;
  let sesudah = false;
  let y = y0;
  let bingkai = 0;

  const bidik = (x: number) => {
    const el = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>(`[data-jatuh="${jenis}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    // Bersebelahan dengan yang lain = garis tegak, selebar kotaknya = mendatar.
    const sebaris = r.width < el.parentElement!.clientWidth * 0.9;
    // "akhir:<bagian>": selalu paling bawah bagian itu.
    sesudah =
      !el.dataset.id!.startsWith("akhir:") &&
      (sebaris ? x > r.left + r.width / 2 : y > r.top + r.height / 2);
    if (tujuan !== el) tujuan?.removeAttribute("data-garis");
    tujuan = el;
    el.dataset.garis = sebaris ? (sesudah ? "kanan" : "kiri") : sesudah ? "bawah" : "atas";
  };
  const gulir = () => {
    const [atas, bawah] = kotak
      ? [kotak.getBoundingClientRect().top, kotak.getBoundingClientRect().bottom]
      : [0, window.innerHeight];
    const dy = y < atas + 56 ? -10 : y > bawah - 56 ? 10 : 0;
    if (dy) (kotak ?? window).scrollBy(0, dy);
    bingkai = requestAnimationFrame(gulir);
  };
  const gerak = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    y = ev.clientY;
    if (!bayangan) {
      if (Math.hypot(ev.clientX - x0, y - y0) < 5) return;
      gagang.setPointerCapture(pointerId);
      bayangan = document.createElement("div");
      bayangan.className = "bayangan-seret";
      bayangan.textContent = nama;
      document.body.append(bayangan);
      elemen?.setAttribute("data-diseret", "");
      bingkai = requestAnimationFrame(gulir);
    }
    bayangan.style.translate = `${ev.clientX + 14}px ${y + 10}px`;
    bidik(ev.clientX);
  };
  const selesai = (batal: boolean) => {
    cancelAnimationFrame(bingkai);
    bayangan?.remove();
    elemen?.removeAttribute("data-diseret");
    tujuan?.removeAttribute("data-garis");
    henti.abort();
    if (!batal && bayangan && tujuan) lepas(tujuan.dataset.id!, sesudah);
  };
  const henti = new AbortController();
  const opsi = { signal: henti.signal };
  window.addEventListener("pointermove", gerak, opsi);
  window.addEventListener("pointerup", () => selesai(false), opsi);
  window.addEventListener("pointercancel", () => selesai(true), opsi);
  window.addEventListener("keydown", (ev) => ev.key === "Escape" && selesai(true), opsi);
}

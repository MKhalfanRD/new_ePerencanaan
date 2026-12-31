import { Prisma } from '@prisma/client';
import { deepStrictEqual, strictEqual } from 'assert';
import { kolomDaftar, KolomDaftar } from '../common/daftar-isian';

/**
 * "Terapkan ke kegiatan lain": pengaturan satu isian, bagian, atau tab
 * disamakan di Form Proyek kegiatan lain. Tidak ada yang dihapus, jawaban
 * proyek tidak disentuh, dan bobot serta kategori paket tetap milik tiap
 * kegiatan.
 */
export type JenisTerapkan = 'isian' | 'bagian' | 'tab';
type Tab = Prisma.FormTabGetPayload<{
  include: { sections: { include: { items: { include: { options: true } } } } };
}>;
type Bagian = Tab['sections'][number];
type Isian = Bagian['items'][number];

const lanjutan = (s: Bagian, i: Isian): Isian[] =>
  s.items.filter((c) => c.conditionItemId === i.key).flatMap((c) => [c, ...lanjutan(s, c)]);
/** Isian satu bagian: tiap isian diikuti isian lanjutannya. */
const pohon = (s: Bagian) => {
  const kunci = new Set(s.items.map((i) => i.key));
  return s.items
    .filter((i) => !i.conditionItemId || !kunci.has(i.conditionItemId))
    .flatMap((i) => [i, ...lanjutan(s, i)]);
};

/** Yang diterapkan. null = tidak ada di form ini. */
export function asalTerapkan(tabs: Tab[], jenis: JenisTerapkan, id: string) {
  for (const tab of tabs) {
    if (jenis === 'tab' && tab.id === id)
      return { jenis, tab, bagian: tab.sections.map((s) => ({ bagian: s, isian: pohon(s) })) };
    for (const s of tab.sections) {
      if (jenis === 'bagian' && s.id === id)
        return { jenis, tab, bagian: [{ bagian: s, isian: pohon(s) }] };
      const i = jenis === 'isian' && s.items.find((x) => x.id === id);
      if (i) return { jenis, tab, bagian: [{ bagian: s, isian: [i, ...lanjutan(s, i)] }] };
    }
  }
  return null;
}
type Asal = NonNullable<ReturnType<typeof asalTerapkan>>;

const sama = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Key indikator (indikator01) dan bagiannya (indikator-0) dipakai ulang
 * dengan arti berbeda di tiap kegiatan, jadi dicocokkan lewat namanya. */
const lewatNama = (s: Bagian) =>
  /^indikator-\d+$/.test(s.key) || s.items.some((i) => i.fieldType === 'INDIKATOR');
const cariBagian = (tab: Tab | undefined, s: Bagian) =>
  tab?.sections.find((x) => (lewatNama(s) ? sama(x.label, s.label) : x.key === s.key));

/** Pasangan tiap isian di form tujuan; yang jenisnya berbeda dilewati. */
export function rencanaTerapkan(asal: Asal, tabs: Tab[]) {
  const tab = tabs.find((t) => t.key === asal.tab.key);
  const semuaBagian = tabs.flatMap((t) => t.sections);
  const semuaIsian = semuaBagian.flatMap((s) => s.items);
  return {
    tab,
    bagian: asal.bagian.map(({ bagian, isian }) => {
      let tujuan = cariBagian(tab, bagian);
      const cari = (i: Isian) =>
        i.fieldType === 'INDIKATOR'
          ? tujuan?.items.find((x) => x.fieldType === 'INDIKATOR' && sama(x.label, i.label))
          : semuaIsian.find((x) => x.key === i.key);
      const urutAsal = pohon(bagian);
      const pendahulu = urutAsal.slice(0, urutAsal.indexOf(isian[0])).map((i) => cari(i)?.id);
      if (asal.jenis === 'isian') {
        // Satu isian yang sudah ada di sana tetap di tempatnya.
        const ada = cari(isian[0]);
        if (ada) tujuan = semuaBagian.find((s) => s.id === ada.sectionId);
      }
      const dilewati = new Set<string | null>();
      return {
        asal: bagian,
        tujuan,
        pendahulu,
        isian: isian.map((i) => {
          const ada = cari(i);
          const lewat =
            dilewati.has(i.conditionItemId) ||
            (!!ada && (ada.fieldType !== i.fieldType || ada.optionSource !== i.optionSource));
          if (lewat) dilewati.add(i.key);
          return { asal: i, tujuan: ada, lewat };
        }),
      };
    }),
  };
}

const daftarPilihan = (i: Isian) =>
  JSON.stringify(i.options.map((o) => [o.value, o.label, o.isActive]));

/** Untuk daftar kegiatan di dialog. */
export function ringkasTerapkan(r: ReturnType<typeof rencanaTerapkan>) {
  const isian = r.bagian.flatMap((b) => b.isian);
  const lewat = isian.filter((i) => i.lewat).length;
  const sudahAda = isian.filter((i) => !i.lewat && i.tujuan);
  return {
    disamakan: sudahAda.length,
    ditambah: isian.length - lewat - sudahAda.length,
    lewat,
    pilihanBeda: sudahAda.some(
      (i) => !i.asal.optionSource && daftarPilihan(i.asal) !== daftarPilihan(i.tujuan!),
    ),
  };
}

/** `baru` tepat sesudah pendahulunya di form asal; tanpa pendahulu = paling atas. */
export const sisip = (urutan: string[], pendahulu: (string | undefined)[], baru: string[]) => {
  const i = Math.max(-1, ...pendahulu.map((id) => (id ? urutan.indexOf(id) : -1))) + 1;
  return [...urutan.slice(0, i), ...baru, ...urutan.slice(i)];
};

/** "isian", "isian-2", … sampai belum dipakai. */
export function kunciUnik(dasar: string, dipakai: Set<string>) {
  let kunci = dasar;
  for (let n = 2; dipakai.has(kunci); n++) kunci = `${dasar.slice(0, 45)}-${n}`;
  return kunci;
}

const json = (v: Prisma.JsonValue) => v ?? Prisma.DbNull;

/** Kolom isian DAFTAR disamakan; kolom yang cuma ada di sana disembunyikan,
 * dan yang jenisnya berbeda tetap memakai jenisnya, supaya isinya aman. */
export function gabungKolom(asal: unknown, sana: unknown): KolomDaftar[] {
  const ada = kolomDaftar(sana);
  const kolom = kolomDaftar(asal).map((k) => ({
    ...k,
    jenis: ada.find((x) => x.key === k.key)?.jenis ?? k.jenis,
  }));
  const sisa = ada.filter((x) => !kolom.some((k) => k.key === x.key));
  return [...kolom, ...sisa.map((k) => ({ ...k, aktif: false }))];
}

export async function terapkanKe(
  tx: Prisma.TransactionClient,
  asal: Asal,
  template: { id: string; tabs: Tab[] },
  // Daftar pilihan isian yang sudah ada di sana ikut disamakan. Bawaannya
  // tidak: daftar seperti Pokok Permasalahan memang berbeda tiap kegiatan.
  samakanPilihan = false,
) {
  const r = rencanaTerapkan(asal, template.tabs);
  const { tab: t } = asal;
  const isiTab = { label: t.label, description: t.description, isActive: t.isActive };
  let tabId = r.tab?.id;
  if (tabId) {
    if (asal.jenis === 'tab') await tx.formTab.update({ where: { id: tabId }, data: isiTab });
  } else if (asal.jenis === 'tab' || r.bagian.some((b) => !b.tujuan)) {
    // Tab yang belum ada: paling belakang (urutan tab diatur di kegiatannya).
    const order = Math.max(-1, ...template.tabs.map((x) => x.order)) + 1;
    tabId = (
      await tx.formTab.create({ data: { ...isiTab, key: t.key, order, templateId: template.id } })
    ).id;
  }

  const kunciIsian = new Set(
    template.tabs.flatMap((x) => x.sections.flatMap((s) => s.items.map((i) => i.key))),
  );
  const kunciBagian = new Set(r.tab?.sections.map((s) => s.key));
  let urutBagian = r.tab?.sections.map((s) => s.id) ?? [];
  const bagianAsal: string[] = [];
  for (const b of r.bagian) {
    const isiBagian = { label: b.asal.label, isActive: b.asal.isActive };
    let sectionId = b.tujuan?.id;
    if (!sectionId) {
      const key = kunciUnik(b.asal.key, kunciBagian);
      kunciBagian.add(key);
      const baru = await tx.formSection.create({
        data: { ...isiBagian, key, perPaket: b.asal.perPaket, tabId: tabId! },
      });
      sectionId = baru.id;
      const i = t.sections.findIndex((s) => s.id === b.asal.id);
      urutBagian = sisip(
        urutBagian,
        [...t.sections.slice(0, i).map((s) => cariBagian(r.tab, s)?.id), ...bagianAsal],
        [sectionId],
      );
    } else if (asal.jenis !== 'isian') {
      await tx.formSection.update({ where: { id: sectionId }, data: isiBagian });
    }
    bagianAsal.push(sectionId);

    // Induk yang di sana justru isian lanjutannya tidak dipakai: keduanya akan
    // saling menunggu dan tidak pernah tampil lagi.
    const dibawahnya = b.isian.flatMap((x) =>
      b.tujuan && x.tujuan ? lanjutan(b.tujuan, x.tujuan) : [],
    );
    const kunci = new Map<string, string>();
    const ids: string[] = [];
    const baru: string[] = [];
    for (const { asal: i, tujuan: ada, lewat } of b.isian) {
      if (lewat) continue;
      const key = ada?.key ?? kunciUnik(i.key, kunciIsian);
      kunciIsian.add(key);
      kunci.set(i.key, key);
      // Induknya tidak ada di sana: isian lama tetap dengan syaratnya sendiri,
      // isian baru selalu tampil.
      const induk =
        i.conditionItemId &&
        (kunci.get(i.conditionItemId) ??
          b.tujuan?.items.find((x) => x.key === i.conditionItemId && !dibawahnya.includes(x))?.key);
      const syarat =
        induk || !i.conditionItemId
          ? { conditionItemId: induk || null, conditionValue: i.conditionValue }
          : {};
      const data = {
        label: i.label,
        isActive: i.isActive,
        required: i.required,
        width: i.width,
        petunjuk: i.petunjuk,
        optionSource: i.optionSource,
        optionParentKey: i.optionParentKey,
        tambahSendiri: i.tambahSendiri,
        lampiran: i.lampiran,
        thresholdValue: i.thresholdValue,
        ...syarat,
        rasio: json(i.rasio),
        subLabels: json(i.subLabels),
        tagging: i.tagging,
        konfig:
          i.fieldType === 'DAFTAR'
            ? { kolom: gabungKolom(i.konfig, ada?.konfig) as unknown as Prisma.JsonArray }
            : Prisma.DbNull,
        indikator: i.indikator
          ? {
              ...(i.indikator as Prisma.JsonObject),
              kategori: (ada?.indikator as Prisma.JsonObject | null)?.kategori ?? [],
            }
          : Prisma.DbNull,
      };
      let itemId = ada?.id;
      if (!ada) {
        itemId = (
          await tx.formItem.create({
            data: { ...data, key, fieldType: i.fieldType, sectionId },
          })
        ).id;
        baru.push(itemId);
        ids.push(itemId);
      } else {
        // Satu bagian/tab diterapkan utuh: isian yang letaknya lain ikut
        // dipindah beserta isian lanjutannya, asal sama-sama per proyek/paket.
        const dari = template.tabs.flatMap((x) => x.sections).find((s) => s.id === ada.sectionId)!;
        const pindah =
          ada.sectionId !== sectionId &&
          dari.perPaket === (b.tujuan?.perPaket ?? b.asal.perPaket);
        await tx.formItem.update({ where: { id: ada.id }, data });
        if (pindah)
          await tx.formItem.updateMany({
            where: { id: { in: [ada.id, ...lanjutan(dari, ada).map((x) => x.id)] } },
            data: { sectionId },
          });
        if (pindah || ada.sectionId === sectionId) ids.push(ada.id);
        if (!samakanPilihan) continue;
      }
      if (i.optionSource) continue; // pilihan dari data master, sama di semua kegiatan
      const sisa = new Map(ada?.options.map((o) => [o.value, o.id]));
      for (const [order, o] of i.options.entries()) {
        const isi = { label: o.label, isActive: o.isActive, order };
        const id = sisa.get(o.value);
        if (id) await tx.formItemOption.update({ where: { id }, data: isi });
        else await tx.formItemOption.create({ data: { ...isi, value: o.value, itemId: itemId! } });
        sisa.delete(o.value);
      }
      // Pilihan yang cuma ada di sana disembunyikan: jawabannya tetap ada.
      await tx.formItemOption.updateMany({
        where: { id: { in: [...sisa.values()] } },
        data: { isActive: false },
      });
    }

    const adaDiSana = b.tujuan ? pohon(b.tujuan).map((i) => i.id) : [];
    const urutan =
      asal.jenis === 'isian'
        ? sisip(adaDiSana, ids[0] === baru[0] ? b.pendahulu : [adaDiSana.at(-1)], baru)
        : [...new Set([...ids, ...adaDiSana])];
    for (const [order, id] of urutan.entries())
      await tx.formItem.update({ where: { id }, data: { order } });
  }
  if (asal.jenis === 'tab') urutBagian = [...new Set([...bagianAsal, ...urutBagian])];
  for (const [order, id] of urutBagian.entries())
    await tx.formSection.update({ where: { id }, data: { order } });
}

// Self-check: npx ts-node src/master/terapkan.ts
if (require.main === module) {
  const i = (id: string, key: string, sectionId: string, x: object = {}) =>
    ({ id, key, sectionId, label: key, fieldType: 'TEXT', optionSource: null, conditionItemId: null, options: [], ...x }) as unknown as Isian;
  const s = (id: string, key: string, label: string, items: Isian[]) =>
    ({ id, key, label, perPaket: false, items }) as unknown as Bagian;
  const t = (key: string, sections: Bagian[]) => ({ id: key, key, sections }) as unknown as Tab;
  const ind = { fieldType: 'INDIKATOR' };

  const asal = [
    t('identitas', [
      s('A', 'umum', 'Umum', [
        i('a1', 'nama', 'A'),
        i('a2', 'luas', 'A'),
        i('a3', 'ket', 'A', { conditionItemId: 'luas' }),
        i('a4', 'jenis', 'A', { fieldType: 'DROPDOWN' }),
      ]),
    ]),
    t('kinerja', [s('B', 'indikator-0', 'Luas kawasan', [i('b1', 'indikator01', 'B', { ...ind, label: 'Luas Baku' })])]),
  ];
  const tujuan = [
    t('identitas', [
      s('X', 'umum', 'Umum', [i('x1', 'nama', 'X'), i('x4', 'jenis', 'X', { fieldType: 'TEXT' })]),
    ]),
    t('kinerja', [s('Y', 'indikator-0', 'Bendungan', [i('y1', 'indikator01', 'Y', { ...ind, label: 'Jumlah Bendungan' })])]),
  ];
  const luas = rencanaTerapkan(asalTerapkan(asal, 'isian', 'a2')!, tujuan);
  deepStrictEqual(luas.bagian[0].isian.map((x) => [x.asal.id, x.tujuan?.id]), [['a2', undefined], ['a3', undefined]]);
  deepStrictEqual(luas.bagian[0].pendahulu, ['x1']);
  deepStrictEqual(ringkasTerapkan(luas), { disamakan: 0, ditambah: 2, lewat: 0, pilihanBeda: false });
  // Jenis berbeda dilewati, sisanya tetap jalan.
  deepStrictEqual(ringkasTerapkan(rencanaTerapkan(asalTerapkan(asal, 'bagian', 'A')!, tujuan)), {
    disamakan: 1, ditambah: 2, lewat: 1, pilihanBeda: false,
  });
  // Key indikator sama tapi artinya beda: tidak boleh dianggap isian yang sama.
  const baku = rencanaTerapkan(asalTerapkan(asal, 'tab', 'kinerja')!, tujuan).bagian[0];
  strictEqual(baku.tujuan, undefined);
  strictEqual(baku.isian[0].tujuan, undefined);
  deepStrictEqual(sisip(['x1', 'x4'], ['x1'], ['n']), ['x1', 'n', 'x4']);
  deepStrictEqual(sisip(['x1'], [undefined], ['n']), ['n', 'x1']);
  strictEqual(kunciUnik('indikator01', new Set(['indikator01', 'indikator01-2'])), 'indikator01-3');
  const k = (key: string, jenis = 'TEKS', x = {}) => ({ key, label: key, jenis, ...x });
  deepStrictEqual(
    gabungKolom({ kolom: [k('nama'), k('vol'), k('luas', 'ANGKA')] }, { kolom: [k('nama'), k('vol', 'ANGKA'), k('ket')] }),
    [k('nama'), k('vol', 'ANGKA'), k('luas', 'ANGKA'), k('ket', 'TEKS', { aktif: false })],
  );
  console.log('terapkan OK');
}

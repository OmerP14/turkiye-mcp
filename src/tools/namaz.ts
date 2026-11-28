import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { HttpHatasi, jsonGetir } from "../lib/http.js";
import { adlarEsit, basHarfleriBuyut } from "../lib/metin.js";
import { Onbellek } from "../lib/onbellek.js";
import { guvenliIsleyici, metinYaniti } from "../lib/yanit.js";
import { noktaliTarih, turkiyeBugun } from "../lib/zaman.js";

/** Diyanet'in yayımladığı vakitleri sunan ücretsiz servis. */
export const EZANVAKTI_URL = "https://ezanvakti.emushaf.net";
/** Yedek: Aladhan, method=13 (Diyanet İşleri Başkanlığı hesaplama yöntemi). */
export const ALADHAN_URL = "https://api.aladhan.com/v1";

const TURKIYE_ULKE_ID = "2";

export type NamazVakitleri = {
  il: string;
  ilce: string;
  /** "GG.AA.YYYY" */
  tarih: string;
  hicriTarih: string | null;
  imsak: string;
  gunes: string;
  ogle: string;
  ikindi: string;
  aksam: string;
  yatsi: string;
  kaynak: string;
  /** Kullanıcıya gösterilecek ek bilgi (ör. ilçe yerine il merkezi kullanıldıysa). */
  not?: string | null;
};

type Sehir = { SehirAdi: string; SehirID: string };
type Ilce = { IlceAdi: string; IlceID: string };
export type EzanvaktiGunu = {
  MiladiTarihKisa: string;
  HicriTarihUzun?: string;
  Imsak: string;
  Gunes: string;
  Ogle: string;
  Ikindi: string;
  Aksam: string;
  Yatsi: string;
};

/** Kullanıcının hatalı girdisi (ör. bilinmeyen il); yedek kaynağa geçilmez. */
export class GirdiHatasi extends Error {}

const GUN_MS = 24 * 60 * 60 * 1000;
const sehirOnbellegi = new Onbellek<Sehir[]>(GUN_MS);
const ilceOnbellegi = new Onbellek<Ilce[]>(GUN_MS);
const vakitOnbellegi = new Onbellek<EzanvaktiGunu[]>(6 * 60 * 60 * 1000);

const ezanvakti = <T>(yol: string) =>
  jsonGetir<T>(`${EZANVAKTI_URL}${yol}`, { kaynak: "Namaz vakti servisi (ezanvakti)" });

export type IlceSecimi = { ilce: Ilce; not: string | null };

/**
 * Bir ilin listesinden ilçeyi seçer. İlçe verilmezse il merkezi (il ile aynı adlı kayıt) seçilir.
 * Diyanet, merkez ilçelerin çoğu için (ör. Kadıköy, Bornova) ayrı vakit yayımlamaz; bunlar il
 * merkezine dahildir. Bu durumda il merkezi seçilir ve kullanıcıya not düşülür.
 */
export function ilceSec(ilceler: Ilce[], il: string, ilce?: string): IlceSecimi {
  if (ilce) {
    const bulunan = ilceler.find((i) => adlarEsit(i.IlceAdi, ilce));
    if (bulunan) return { ilce: bulunan, not: null };
  }
  const merkez = ilceler.find((i) => adlarEsit(i.IlceAdi, il)) ?? ilceler[0];
  if (!merkez) throw new GirdiHatasi(`${il} için ilçe listesi alınamadı.`);
  const not = ilce
    ? `Not: Diyanet "${ilce}" için ayrı vakit yayımlamıyor; ${basHarfleriBuyut(merkez.IlceAdi)} merkez vakitleri gösteriliyor. ` +
      `Ayrı vakti olan ilçeler: ${ilceler.map((i) => basHarfleriBuyut(i.IlceAdi)).join(", ")}`
    : null;
  return { ilce: merkez, not };
}

/** ezanvakti'nin aylık listesinden istenen günü seçer. */
export function gunSec(gunler: EzanvaktiGunu[], isoTarih: string): EzanvaktiGunu | undefined {
  const aranan = noktaliTarih(isoTarih);
  return gunler.find((g) => g.MiladiTarihKisa === aranan);
}

async function ezanvaktiGetir(il: string, ilce: string | undefined, isoTarih: string): Promise<NamazVakitleri> {
  const sehirler = await sehirOnbellegi.al("tr", () => ezanvakti<Sehir[]>(`/sehirler/${TURKIYE_ULKE_ID}`));
  const sehir = sehirler.find((s) => adlarEsit(s.SehirAdi, il));
  if (!sehir) {
    throw new GirdiHatasi(`"${il}" adında bir il bulunamadı. İl adını kontrol edin (ör. "İstanbul", "Konya").`);
  }

  const ilceler = await ilceOnbellegi.al(sehir.SehirID, () => ezanvakti<Ilce[]>(`/ilceler/${sehir.SehirID}`));
  const { ilce: secilenIlce, not } = ilceSec(ilceler, il, ilce);

  const gunler = await vakitOnbellegi.al(secilenIlce.IlceID, () =>
    ezanvakti<EzanvaktiGunu[]>(`/vakitler/${secilenIlce.IlceID}`),
  );
  const gun = gunSec(gunler, isoTarih);
  if (!gun) {
    throw new GirdiHatasi(
      `${noktaliTarih(isoTarih)} tarihi için vakit bulunamadı. Servis yalnızca bugünden itibaren yaklaşık 30 günü kapsar.`,
    );
  }

  return {
    il: basHarfleriBuyut(sehir.SehirAdi),
    ilce: basHarfleriBuyut(secilenIlce.IlceAdi),
    not,
    tarih: gun.MiladiTarihKisa,
    hicriTarih: gun.HicriTarihUzun ?? null,
    imsak: gun.Imsak,
    gunes: gun.Gunes,
    ogle: gun.Ogle,
    ikindi: gun.Ikindi,
    aksam: gun.Aksam,
    yatsi: gun.Yatsi,
    kaynak: "Diyanet İşleri Başkanlığı (ezanvakti.emushaf.net üzerinden)",
  };
}

type AladhanYaniti = {
  data: {
    timings: Record<"Fajr" | "Sunrise" | "Dhuhr" | "Asr" | "Maghrib" | "Isha", string>;
    date: { hijri: { day: string; year: string; month: { en: string } } };
  };
};

/** Aladhan yanıtını ayrıştırır. Diyanet'in "imsak" vakti Aladhan'daki "Fajr"a karşılık gelir. */
export function aladhanAyristir(
  veri: AladhanYaniti,
  il: string,
  ilce: string | undefined,
  isoTarih: string,
): NamazVakitleri {
  const t = veri?.data?.timings;
  if (!t?.Fajr) throw new Error("Aladhan verisi beklenen biçimde değil.");
  const temizle = (s: string) => s.slice(0, 5); // "06:11 (+03)" -> "06:11"
  const h = veri.data.date?.hijri;
  return {
    il,
    ilce: ilce ?? il,
    tarih: noktaliTarih(isoTarih),
    hicriTarih: h ? `${h.day} ${h.month.en} ${h.year}` : null,
    imsak: temizle(t.Fajr),
    gunes: temizle(t.Sunrise),
    ogle: temizle(t.Dhuhr),
    ikindi: temizle(t.Asr),
    aksam: temizle(t.Maghrib),
    yatsi: temizle(t.Isha),
    kaynak: "Aladhan (Diyanet hesaplama yöntemi; resmî vakitlerden ±1-2 dk farklı olabilir)",
  };
}

export async function aladhanGetir(il: string, ilce: string | undefined, isoTarih: string): Promise<NamazVakitleri> {
  const adres = [ilce, il, "Türkiye"].filter(Boolean).join(", ");
  const parametreler = new URLSearchParams({ address: adres, method: "13" });
  const veri = await jsonGetir<AladhanYaniti>(
    `${ALADHAN_URL}/timingsByAddress/${noktaliTarih(isoTarih).replaceAll(".", "-")}?${parametreler}`,
    { kaynak: "Aladhan" },
  );
  return aladhanAyristir(veri, il, ilce, isoTarih);
}

export function vakitleriBicimlendir(v: NamazVakitleri): string {
  const yer = adlarEsit(v.il, v.ilce) ? v.il : `${v.ilce} / ${v.il}`;
  return [
    `${yer} namaz vakitleri — ${v.tarih}${v.hicriTarih ? ` (${v.hicriTarih})` : ""}`,
    `İmsak:  ${v.imsak}`,
    `Güneş:  ${v.gunes}`,
    `Öğle:   ${v.ogle}`,
    `İkindi: ${v.ikindi}`,
    `Akşam:  ${v.aksam}`,
    `Yatsı:  ${v.yatsi}`,
    `Kaynak: ${v.kaynak}`,
    ...(v.not ? ["", v.not] : []),
  ].join("\n");
}

export function namazAraclariniKaydet(server: McpServer): void {
  server.registerTool(
    "namaz_vakitleri",
    {
      title: "Namaz Vakitleri (Diyanet)",
      description:
        "Türkiye'deki bir il veya ilçe için Diyanet İşleri Başkanlığı'nın namaz vakitlerini getirir " +
        "(imsak, güneş, öğle, ikindi, akşam, yatsı). / Daily prayer times for a Turkish province or district (Diyanet).",
      inputSchema: {
        il: z.string().min(2).describe("İl adı, ör. 'İstanbul' / Province"),
        ilce: z.string().optional().describe("İlçe adı, ör. 'Kadıköy'. Verilmezse il merkezi / District"),
        tarih: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih YYYY-AA-GG biçiminde olmalı")
          .optional()
          .describe("Tarih (YYYY-AA-GG). Verilmezse bugün / Date, defaults to today"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    guvenliIsleyici("namaz_vakitleri", async ({ il, ilce, tarih }) => {
      const isoTarih = tarih ?? turkiyeBugun();
      const temizIlce = ilce?.trim() || undefined;
      try {
        return metinYaniti(vakitleriBicimlendir(await ezanvaktiGetir(il.trim(), temizIlce, isoTarih)));
      } catch (hata) {
        if (!(hata instanceof HttpHatasi)) throw hata;
        console.error("[namaz_vakitleri] ezanvakti başarısız, Aladhan deneniyor:", hata);
        return metinYaniti(vakitleriBicimlendir(await aladhanGetir(il.trim(), temizIlce, isoTarih)));
      }
    }),
  );
}

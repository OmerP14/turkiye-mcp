import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { jsonGetir, metinGetir } from "../lib/http.js";
import { adlarEsit, adNormallestir } from "../lib/metin.js";
import { guvenliIsleyici, metinYaniti } from "../lib/yanit.js";
import { turkiyeSaati } from "../lib/zaman.js";

export const AFAD_URL = "https://servisnet.afad.gov.tr/apigateway/deprem/apiv2/event/filter";
export const KANDILLI_URL = "http://www.koeri.boun.edu.tr/scripts/lst0.asp";

export type DepremKaynagi = "AFAD" | "Kandilli";

export type Deprem = {
  /** Türkiye saatiyle "YYYY-AA-GG SS:DD:ss". */
  zaman: string;
  buyukluk: number;
  /** ML, Mw, MD... */
  buyuklukTuru: string;
  derinlikKm: number;
  enlem: number;
  boylam: number;
  yer: string;
  /** Bilinen il (ör. "Konya"); denizdeki depremlerde boş olabilir. */
  il: string | null;
  kaynak: DepremKaynagi;
};

export type DepremFiltresi = {
  minBuyukluk: number;
  il?: string;
  adet: number;
  gun: number;
};

// ---------------------------------------------------------------- AFAD

type AfadKaydi = {
  date: string;
  magnitude: string;
  type: string;
  depth: string;
  latitude: string;
  longitude: string;
  location: string;
  province: string | null;
};

/** AFAD apiv2 yanıtını ayrıştırır. AFAD saatleri UTC'dir; Türkiye saatine çevrilir. */
export function afadAyristir(veri: unknown): Deprem[] {
  if (!Array.isArray(veri)) {
    throw new Error("AFAD verisi beklenen biçimde değil.");
  }
  return (veri as AfadKaydi[]).map((k) => ({
    zaman: turkiyeSaati(new Date(`${k.date}Z`)),
    buyukluk: Number(k.magnitude),
    buyuklukTuru: k.type,
    derinlikKm: Number(k.depth),
    enlem: Number(k.latitude),
    boylam: Number(k.longitude),
    yer: k.location,
    il: k.province || null,
    kaynak: "AFAD" as const,
  }));
}

function utcDamga(an: Date): string {
  return an.toISOString().slice(0, 19);
}

async function afadGetir(f: DepremFiltresi, simdi: Date): Promise<Deprem[]> {
  const baslangic = new Date(simdi.getTime() - f.gun * 24 * 60 * 60 * 1000);
  const parametreler = new URLSearchParams({
    start: utcDamga(baslangic),
    end: utcDamga(simdi),
    minmag: String(f.minBuyukluk),
    orderby: "timedesc",
    // İl filtresi istemci tarafında uygulandığı için daha geniş bir liste istenir.
    limit: String(f.il ? 2000 : f.adet),
  });
  const veri = await jsonGetir(`${AFAD_URL}?${parametreler}`, { kaynak: "AFAD", zamanAsimiMs: 15_000 });
  return afadAyristir(veri);
}

// ---------------------------------------------------------------- Kandilli

const KANDILLI_SATIRI =
  /^(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}:\d{2}:\d{2})\s+(-?[\d.]+)\s+(-?[\d.]+)\s+([\d.]+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.+?)(?:\s{2,}\S.*)?$/;

function buyuklukOku(deger: string): number | null {
  const sayi = Number(deger);
  return deger.includes("-.-") || !Number.isFinite(sayi) || sayi <= 0 ? null : sayi;
}

/** Kandilli "Son Depremler" sayfasındaki sabit genişlikli listeyi ayrıştırır. */
export function kandilliAyristir(metin: string): Deprem[] {
  const depremler: Deprem[] = [];
  for (const satir of metin.split(/\r?\n/)) {
    const e = satir.trim().match(KANDILLI_SATIRI);
    if (!e) continue;
    const [, yil, ay, gun, saat, enlem, boylam, derinlik, md, ml, mw, yer] = e as unknown as string[];

    // Öncelik: Mw > ML > MD
    const adaylar: [string, number | null][] = [
      ["Mw", buyuklukOku(mw!)],
      ["ML", buyuklukOku(ml!)],
      ["MD", buyuklukOku(md!)],
    ];
    const secilen = adaylar.find(([, d]) => d !== null);
    if (!secilen) continue;

    const temizYer = yer!.trim();
    depremler.push({
      zaman: `${yil}-${ay}-${gun} ${saat}`,
      buyukluk: secilen[1]!,
      buyuklukTuru: secilen[0],
      derinlikKm: Number(derinlik),
      enlem: Number(enlem),
      boylam: Number(boylam),
      yer: temizYer,
      il: temizYer.match(/\(([^()]+)\)\s*$/)?.[1]?.trim() ?? null,
      kaynak: "Kandilli",
    });
  }
  if (depremler.length === 0) {
    throw new Error("Kandilli verisi beklenen biçimde değil (deprem listesi bulunamadı).");
  }
  return depremler;
}

async function kandilliGetir(): Promise<Deprem[]> {
  const metin = await metinGetir(KANDILLI_URL, { kaynak: "Kandilli Rasathanesi", kodlama: "windows-1254", zamanAsimiMs: 15_000 });
  return kandilliAyristir(metin);
}

// ---------------------------------------------------------------- Filtreleme

/** Depremin yeri verilen ille eşleşiyor mu? (Türkçe karakter/büyük-küçük harf duyarsız) */
export function ilEslesir(deprem: Deprem, il: string): boolean {
  if (deprem.il && adlarEsit(deprem.il, il)) return true;
  const kelimeler = adNormallestir(deprem.yer).split(/[^A-Z0-9]+/);
  return kelimeler.includes(adNormallestir(il));
}

/** "YYYY-AA-GG SS:DD:ss" (Türkiye saati) -> Date */
function turkiyeSaatindenTarih(zaman: string): Date {
  return new Date(`${zaman.replace(" ", "T")}+03:00`);
}

export function depremleriFiltrele(depremler: Deprem[], f: DepremFiltresi, simdi: Date): Deprem[] {
  const sinir = simdi.getTime() - f.gun * 24 * 60 * 60 * 1000;
  return depremler
    .filter((d) => d.buyukluk >= f.minBuyukluk)
    .filter((d) => turkiyeSaatindenTarih(d.zaman).getTime() >= sinir)
    .filter((d) => !f.il || ilEslesir(d, f.il))
    .sort((a, b) => b.zaman.localeCompare(a.zaman))
    .slice(0, f.adet);
}

export function depremleriBicimlendir(depremler: Deprem[], kaynak: DepremKaynagi, f: DepremFiltresi): string {
  const kriterler = [`en az M${f.minBuyukluk}`, `son ${f.gun} gün`, f.il ? `il: ${f.il}` : null]
    .filter(Boolean)
    .join(", ");

  if (depremler.length === 0) {
    return `${kaynak} verisinde kriterlere uyan deprem bulunamadı (${kriterler}).`;
  }

  const satirlar = depremler.map(
    (d) =>
      `${d.zaman} | ${d.buyukluk.toFixed(1)} ${d.buyuklukTuru} | derinlik ${d.derinlikKm.toFixed(1)} km | ` +
      `${d.yer} | ${d.enlem.toFixed(4)}, ${d.boylam.toFixed(4)}`,
  );
  return (
    `${kaynak} verisine göre son ${depremler.length} deprem (${kriterler}). Saatler Türkiye saatidir:\n` +
    satirlar.join("\n")
  );
}

// ---------------------------------------------------------------- Araç

export function depremAraclariniKaydet(server: McpServer): void {
  server.registerTool(
    "son_depremler",
    {
      title: "Son Depremler (AFAD / Kandilli)",
      description:
        "AFAD veya Kandilli Rasathanesi verisiyle Türkiye ve çevresindeki son depremleri listeler; " +
        "büyüklük, il ve adet filtresi desteklenir. Kaynak belirtilmezse AFAD kullanılır, ulaşılamazsa Kandilli'ye geçilir. " +
        "/ Lists recent earthquakes in and around Türkiye from AFAD or Kandilli Observatory.",
      inputSchema: {
        min_buyukluk: z
          .number()
          .min(0)
          .max(10)
          .default(0)
          .describe("En küçük büyüklük, ör. 3 / Minimum magnitude"),
        il: z.string().optional().describe("İl adı, ör. 'Konya' / Province name"),
        adet: z.number().int().min(1).max(100).default(10).describe("En fazla kaç deprem (1-100) / Max results"),
        gun: z
          .number()
          .int()
          .min(1)
          .max(30)
          .default(7)
          .describe("Kaç gün geriye bakılsın (1-30). Kandilli yalnızca son ~500 depremi yayımlar / Days back"),
        kaynak: z
          .enum(["afad", "kandilli"])
          .optional()
          .describe("Veri kaynağı: afad veya kandilli / Data source"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    guvenliIsleyici("son_depremler", async ({ min_buyukluk, il, adet, gun, kaynak }) => {
      const filtre: DepremFiltresi = { minBuyukluk: min_buyukluk, il: il?.trim() || undefined, adet, gun };
      const simdi = new Date();

      if (kaynak === "kandilli") {
        const liste = depremleriFiltrele(await kandilliGetir(), filtre, simdi);
        return metinYaniti(depremleriBicimlendir(liste, "Kandilli", filtre));
      }

      try {
        const liste = depremleriFiltrele(await afadGetir(filtre, simdi), filtre, simdi);
        return metinYaniti(depremleriBicimlendir(liste, "AFAD", filtre));
      } catch (afadHatasi) {
        if (kaynak === "afad") throw afadHatasi;
        console.error("[son_depremler] AFAD başarısız, Kandilli deneniyor:", afadHatasi);
        const liste = depremleriFiltrele(await kandilliGetir(), filtre, simdi);
        const not = `Not: AFAD'a ulaşılamadı (${(afadHatasi as Error).message}), Kandilli verisi gösteriliyor.\n\n`;
        return metinYaniti(not + depremleriBicimlendir(liste, "Kandilli", filtre));
      }
    }),
  );
}

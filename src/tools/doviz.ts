import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { metinGetir } from "../lib/http.js";
import { guvenliIsleyici, hataYaniti, metinYaniti } from "../lib/yanit.js";

export const TCMB_URL = "https://www.tcmb.gov.tr/kurlar/today.xml";

export type Kur = {
  /** ISO 4217 kodu, ör. "USD". */
  kod: string;
  /** Türkçe adı, ör. "ABD DOLARI". */
  isim: string;
  /** Kurun kaç birim için verildiği (ör. JPY için 100). */
  birim: number;
  dovizAlis: number | null;
  dovizSatis: number | null;
  efektifAlis: number | null;
  efektifSatis: number | null;
};

export type KurBulteni = {
  /** Bülten tarihi, GG.AA.YYYY biçiminde. */
  tarih: string;
  kurlar: Kur[];
};

function etiketOku(blok: string, etiket: string): string {
  const eslesme = blok.match(new RegExp(`<${etiket}>([^<]*)</${etiket}>`));
  return eslesme?.[1]?.trim() ?? "";
}

function sayiOku(blok: string, etiket: string): number | null {
  const deger = etiketOku(blok, etiket);
  if (deger === "") return null;
  const sayi = Number(deger);
  return Number.isFinite(sayi) ? sayi : null;
}

/** TCMB'nin today.xml içeriğini ayrıştırır. Ağdan bağımsızdır, test edilebilir. */
export function tcmbXmlAyristir(xml: string): KurBulteni {
  const tarih = xml.match(/<Tarih_Date[^>]*\sTarih="([^"]+)"/)?.[1];
  if (!tarih) {
    throw new Error("TCMB verisi beklenen biçimde değil (bülten tarihi bulunamadı).");
  }

  const kurlar: Kur[] = xml
    .split(/<Currency\s/)
    .slice(1)
    .map((blok) => ({
      kod: blok.match(/CurrencyCode="([A-Z]+)"/)?.[1] ?? "",
      isim: etiketOku(blok, "Isim"),
      birim: Number(etiketOku(blok, "Unit")) || 1,
      dovizAlis: sayiOku(blok, "ForexBuying"),
      dovizSatis: sayiOku(blok, "ForexSelling"),
      efektifAlis: sayiOku(blok, "BanknoteBuying"),
      efektifSatis: sayiOku(blok, "BanknoteSelling"),
    }))
    .filter((kur) => kur.kod !== "");

  if (kurlar.length === 0) {
    throw new Error("TCMB verisinde hiç kur bulunamadı.");
  }
  return { tarih, kurlar };
}

/** TCMB'den güncel kur bültenini indirir. */
export async function kurlariGetir(): Promise<KurBulteni> {
  const xml = await metinGetir(TCMB_URL, { kaynak: "TCMB" });
  return tcmbXmlAyristir(xml);
}

function tl(deger: number | null): string {
  return deger === null ? "-" : `${deger.toFixed(4)} TL`;
}

/** Kurları okunabilir metne dönüştürür. */
export function kurlariBicimlendir(bulten: KurBulteni, kurlar: Kur[]): string {
  const satirlar = kurlar.map((k) => {
    const birimNotu = k.birim > 1 ? ` (${k.birim} birim için)` : "";
    return (
      `${k.kod} - ${k.isim}${birimNotu}: ` +
      `Döviz Alış ${tl(k.dovizAlis)}, Döviz Satış ${tl(k.dovizSatis)}, ` +
      `Efektif Alış ${tl(k.efektifAlis)}, Efektif Satış ${tl(k.efektifSatis)}`
    );
  });
  return `TCMB kurları (${bulten.tarih}):\n${satirlar.join("\n")}`;
}

export function dovizAraclariniKaydet(server: McpServer): void {
  server.registerTool(
    "doviz_kurlari",
    {
      title: "TCMB Döviz Kurları",
      description:
        "TCMB'nin yayımladığı güncel döviz kurlarını (döviz/efektif alış-satış) getirir. " +
        "Kod verilmezse tüm kurlar döner. / Returns the latest official exchange rates " +
        "published by the Central Bank of the Republic of Türkiye (TCMB).",
      inputSchema: {
        kodlar: z
          .array(z.string())
          .optional()
          .describe("Para birimi kodları, ör. ['USD', 'EUR'] / Currency codes"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    guvenliIsleyici("doviz_kurlari", async ({ kodlar }) => {
      const bulten = await kurlariGetir();

      if (!kodlar || kodlar.length === 0) {
        return metinYaniti(kurlariBicimlendir(bulten, bulten.kurlar));
      }

      const istenen = kodlar.map((k) => k.trim().toUpperCase());
      const secilen = bulten.kurlar.filter((k) => istenen.includes(k.kod));
      const bulunamayan = istenen.filter((kod) => !secilen.some((k) => k.kod === kod));

      if (secilen.length === 0) {
        const mevcut = bulten.kurlar.map((k) => k.kod).join(", ");
        return hataYaniti(`İstenen para birimi bulunamadı: ${bulunamayan.join(", ")}. Mevcut kodlar: ${mevcut}`);
      }

      let metin = kurlariBicimlendir(bulten, secilen);
      if (bulunamayan.length > 0) {
        metin += `\n\nBulunamayan kodlar: ${bulunamayan.join(", ")}`;
      }
      return metinYaniti(metin);
    }),
  );
}

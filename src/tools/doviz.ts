import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { metinGetir } from "../lib/http.js";
import { Onbellek } from "../lib/onbellek.js";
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

// TCMB kurları günde bir kez (15:30 civarı) yayımlanır; 10 dakikalık önbellek yeterlidir.
export const kurOnbellegi = new Onbellek<KurBulteni>(10 * 60 * 1000);

/** TCMB'den güncel kur bültenini indirir (önbellekli). */
export function kurlariGetir(): Promise<KurBulteni> {
  return kurOnbellegi.al("today", async () => {
    // TCMB genelde ~3 sn'de yanıt verir ama zaman zaman 10 sn'ye yaklaşabiliyor.
    const xml = await metinGetir(TCMB_URL, { kaynak: "TCMB", zamanAsimiMs: 15_000 });
    return tcmbXmlAyristir(xml);
  });
}

export const KUR_TURLERI = ["doviz_alis", "doviz_satis", "efektif_alis", "efektif_satis"] as const;
export type KurTuru = (typeof KUR_TURLERI)[number];

const KUR_ALANI: Record<KurTuru, keyof Kur> = {
  doviz_alis: "dovizAlis",
  doviz_satis: "dovizSatis",
  efektif_alis: "efektifAlis",
  efektif_satis: "efektifSatis",
};

const KUR_TURU_ADI: Record<KurTuru, string> = {
  doviz_alis: "döviz alış",
  doviz_satis: "döviz satış",
  efektif_alis: "efektif alış",
  efektif_satis: "efektif satış",
};

export type CeviriSonucu = {
  miktar: number;
  kaynak: string;
  hedef: string;
  sonuc: number;
  /** 1 kaynak biriminin hedef cinsinden değeri. */
  birimFiyat: number;
};

/** Bir para biriminin 1 biriminin kaç TL ettiğini döndürür. */
function tlKarsiligi(bulten: KurBulteni, kod: string, tur: KurTuru): number {
  if (kod === "TRY") return 1;
  const kur = bulten.kurlar.find((k) => k.kod === kod);
  if (!kur) {
    const mevcut = ["TRY", ...bulten.kurlar.map((k) => k.kod)].join(", ");
    throw new Error(`"${kod}" para birimi TCMB listesinde yok. Desteklenen kodlar: ${mevcut}`);
  }
  const deger = kur[KUR_ALANI[tur]] as number | null;
  if (deger === null || deger <= 0) {
    throw new Error(`${kod} için TCMB ${KUR_TURU_ADI[tur]} kuru yayımlamıyor. Başka bir kur türü deneyin.`);
  }
  return deger / kur.birim;
}

/** TCMB kurlarıyla iki para birimi arasında çeviri yapar (çapraz kur TL üzerinden). */
export function cevir(
  bulten: KurBulteni,
  miktar: number,
  kaynak: string,
  hedef: string,
  tur: KurTuru = "doviz_satis",
): CeviriSonucu {
  const k = kaynak.trim().toUpperCase();
  const h = hedef.trim().toUpperCase();
  const birimFiyat = tlKarsiligi(bulten, k, tur) / tlKarsiligi(bulten, h, tur);
  return { miktar, kaynak: k, hedef: h, sonuc: miktar * birimFiyat, birimFiyat };
}

/** Sayıyı okunur biçimde yazar; 1'den küçük değerlerde daha fazla ondalık gösterir. */
export function sayiBicimle(deger: number, ondalik = 2): string {
  const basamak = Math.abs(deger) >= 1 ? ondalik : 6;
  return deger.toLocaleString("en-US", { maximumFractionDigits: basamak, useGrouping: false });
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
        kodlar: z.array(z.string()).optional().describe("Para birimi kodları, ör. ['USD', 'EUR'] / Currency codes"),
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

  server.registerTool(
    "doviz_cevir",
    {
      title: "Döviz Çevirici (TCMB)",
      description:
        "TCMB kurlarıyla iki para birimi arasında çeviri yapar; TRY dahil, çapraz kurlar TL üzerinden hesaplanır. " +
        "/ Converts an amount between two currencies (incl. TRY) using official TCMB rates.",
      inputSchema: {
        miktar: z.number().positive().describe("Çevrilecek miktar, ör. 100 / Amount"),
        kaynak: z.string().min(3).max(3).describe("Kaynak para birimi kodu, ör. USD / Source currency"),
        hedef: z.string().min(3).max(3).describe("Hedef para birimi kodu, ör. TRY / Target currency"),
        kur_turu: z
          .enum(KUR_TURLERI)
          .default("doviz_satis")
          .describe("Kullanılacak kur türü (varsayılan: doviz_satis) / Rate type"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    guvenliIsleyici("doviz_cevir", async ({ miktar, kaynak, hedef, kur_turu }) => {
      const bulten = await kurlariGetir();
      const s = cevir(bulten, miktar, kaynak, hedef, kur_turu);
      const satirlar = [`${sayiBicimle(s.miktar, 4)} ${s.kaynak} = ${sayiBicimle(s.sonuc, 4)} ${s.hedef}`];
      if (s.miktar !== 1) satirlar.push(`1 ${s.kaynak} = ${sayiBicimle(s.birimFiyat, 4)} ${s.hedef}`);
      satirlar.push(
        `(TCMB ${KUR_TURU_ADI[kur_turu]} kuru, ${bulten.tarih} bülteni. Bankaların uyguladığı kurlar farklı olabilir.)`,
      );
      return metinYaniti(satirlar.join("\n"));
    }),
  );
}

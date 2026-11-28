import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { HttpHatasi, jsonGetir } from "../lib/http.js";
import { konumBul, mesafeKm, type Konum } from "../lib/konum.js";
import { adlarEsit } from "../lib/metin.js";
import { Onbellek } from "../lib/onbellek.js";
import { guvenliIsleyici, metinYaniti } from "../lib/yanit.js";

export const WIKIDATA_SPARQL_URL = "https://query.wikidata.org/sparql";
export const VIKIPEDI_API_URL = "https://tr.wikipedia.org/w/api.php";

/** Kategoriler öncelik sırasıyla: bir yer birden fazla türe sahipse ilk eşleşen kategori kullanılır. */
export const KATEGORILER = ["muze", "ibadet", "doga", "tarihi"] as const;
export type Kategori = (typeof KATEGORILER)[number];

const KATEGORI_ADI: Record<Kategori, string> = {
  muze: "müze",
  ibadet: "ibadethane",
  doga: "doğa",
  tarihi: "tarihi yer",
};

/**
 * Wikidata "örneği olduğu" (P31) sınıfları ve Türkçe adları.
 * Kimlikler Wikidata API ile doğrulanmıştır.
 */
export const WIKIDATA_SINIFLARI: Record<Kategori, Record<string, string>> = {
  muze: { Q33506: "müze", Q207694: "sanat müzesi", Q3329412: "arkeoloji müzesi", Q2087181: "müze ev" },
  ibadet: { Q32815: "cami", Q16970: "kilise", Q2977: "katedral", Q34627: "sinagog", Q44613: "manastır" },
  doga: {
    Q22698: "park",
    Q46169: "millî park",
    Q34038: "şelale",
    Q23397: "göl",
    Q35509: "mağara",
    Q150784: "kanyon",
    Q40080: "plaj",
    Q179049: "doğa koruma alanı",
    Q6017969: "seyir noktası",
    Q177380: "kaplıca", // ör. Pamukkale
    Q39816: "vadi", // ör. Ihlara Vadisi
    Q854550: "peri bacası",
  },
  tarihi: {
    Q23413: "kale",
    Q57821: "tahkimat",
    Q1785071: "hisar",
    Q839954: "arkeolojik sit",
    Q15661340: "antik kent",
    Q132834: "medrese",
    Q186347: "kervansaray",
    Q28077: "hamam",
    Q838159: "türbe",
    Q829896: "bedesten",
    Q474: "su kemeri",
    Q12280: "köprü",
    Q16560: "saray",
    Q162875: "anıt mezar",
    Q381885: "mezar",
    Q4989906: "anıt",
    Q853854: "saat kulesi",
    Q1348073: "yeraltı şehri", // ör. Derinkuyu, Kaymaklı
    Q1081138: "tarihi mekân",
    Q570116: "görülecek yer",
  },
};

export type GezilecekYer = {
  ad: string;
  aciklama: string | null;
  /** Ayrıntılı tür, ör. "medrese", "şelale". */
  tur: string;
  kategori: Kategori;
  mesafeKm: number;
  enlem: number;
  boylam: number;
  /**
   * Bilinirlik puanı (yalnızca aynı kaynaktan gelen yerler arasında karşılaştırılır):
   * Wikidata'da kaç dilde Vikipedi maddesi olduğu, Vikipedi yedeğinde maddenin uzunluğu (bayt).
   */
  populerlik: number | null;
  /** Türkçe Vikipedi maddesi, yoksa Wikidata sayfası. */
  baglanti: string | null;
};

// ---------------------------------------------------------------- Wikidata

/** Bir noktanın çevresindeki, Türkiye dışında olduğu kayıtlı olmayan turistik yerleri arayan SPARQL sorgusu. */
export function wikidataSorgusu(enlem: number, boylam: number, yaricapKm: number): string {
  const siniflar = KATEGORILER.flatMap((k) => Object.keys(WIKIDATA_SINIFLARI[k]))
    .map((q) => `wd:${q}`)
    .join(" ");
  return `SELECT ?item ?itemLabel ?itemDescription ?tur ?coord ?dist ?links ?trwiki WHERE {
  VALUES ?tur { ${siniflar} }
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord.
    bd:serviceParam wikibase:center "Point(${boylam} ${enlem})"^^geo:wktLiteral;
                    wikibase:radius "${yaricapKm}";
                    wikibase:distance ?dist.
  }
  ?item wdt:P31 ?tur.
  FILTER NOT EXISTS { ?item wdt:P17 ?ulke. FILTER(?ulke != wd:Q43) }
  ?item wikibase:sitelinks ?links.
  OPTIONAL { ?trwiki schema:about ?item; schema:isPartOf <https://tr.wikipedia.org/>. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
}
ORDER BY DESC(?links)
LIMIT 300`;
}

type SparqlDegeri = { value: string };
type SparqlSatiri = Partial<
  Record<"item" | "itemLabel" | "itemDescription" | "tur" | "coord" | "dist" | "links" | "trwiki", SparqlDegeri>
>;
export type SparqlYaniti = { results: { bindings: SparqlSatiri[] } };

function sinifBilgisi(qid: string): { kategori: Kategori; tur: string } | null {
  for (const kategori of KATEGORILER) {
    const tur = WIKIDATA_SINIFLARI[kategori][qid];
    if (tur) return { kategori, tur };
  }
  return null;
}

/** "Point(32.48 37.87)" -> [enlem, boylam] */
function noktaOku(wkt: string): [number, number] | null {
  const e = wkt.match(/Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/);
  return e ? [Number(e[2]), Number(e[1])] : null;
}

/**
 * Wikidata SPARQL yanıtını ayrıştırır. Bir yer birden fazla türe sahipse tek kayıt olarak birleştirilir
 * ve öncelikli kategori seçilir. Etiketi olmayan (yalnızca Q-kimliği olan) kayıtlar atlanır.
 */
export function wikidataAyristir(veri: SparqlYaniti): GezilecekYer[] {
  const satirlar = veri?.results?.bindings;
  if (!Array.isArray(satirlar)) throw new Error("Wikidata verisi beklenen biçimde değil.");

  const yerler = new Map<string, GezilecekYer & { oncelik: number }>();
  for (const s of satirlar) {
    const kimlik = s.item?.value;
    const ad = s.itemLabel?.value;
    const sinif = sinifBilgisi(s.tur?.value.split("/").pop() ?? "");
    const nokta = s.coord ? noktaOku(s.coord.value) : null;
    if (!kimlik || !ad || /^Q\d+$/.test(ad) || !sinif || !nokta) continue;

    const oncelik = KATEGORILER.indexOf(sinif.kategori);
    const mevcut = yerler.get(kimlik);
    if (mevcut && mevcut.oncelik <= oncelik) continue;

    yerler.set(kimlik, {
      ad,
      aciklama: s.itemDescription?.value ?? null,
      tur: sinif.tur,
      kategori: sinif.kategori,
      mesafeKm: Number(s.dist?.value ?? 0),
      enlem: nokta[0],
      boylam: nokta[1],
      populerlik: Number(s.links?.value ?? 0),
      baglanti: s.trwiki?.value ?? kimlik.replace("http://www.wikidata.org/entity/", "https://www.wikidata.org/wiki/"),
      oncelik,
    });
  }
  return [...yerler.values()].map(({ oncelik: _oncelik, ...yer }) => yer);
}

async function wikidataGetir(konum: Konum, yaricapKm: number, zamanAsimiMs: number): Promise<GezilecekYer[]> {
  const parametreler = new URLSearchParams({ query: wikidataSorgusu(konum.enlem, konum.boylam, yaricapKm) });
  const veri = await jsonGetir<SparqlYaniti>(`${WIKIDATA_SPARQL_URL}?${parametreler}`, {
    kaynak: "Wikidata",
    zamanAsimiMs,
    basliklar: { Accept: "application/sparql-results+json" },
  });
  return wikidataAyristir(veri);
}

// ---------------------------------------------------------------- Vikipedi (yedek)

const VIKIPEDI_KATEGORI_KALIPLARI: [Kategori, RegExp][] = [
  ["muze", /müze/i],
  ["ibadet", /cami|kilise|sinagog|manastır|katedral|mescit/i],
  ["doga", /şelale|göl\b|gölü|mağara|kanyon|plaj|millî park|milli park|tabiat|yayla|\bpark/i],
  [
    "tarihi",
    /kale|hisar|medrese|kervansaray|(^|\s)han(ı)?(\s|$)|hamam|türbe|kümbet|bedesten|köprü|saray|kasır|kule|anıt|antik|ören yeri|höyük|su kemeri|konak|tarihi|tarihî/i,
  ],
];
/** Gezilecek yer olmayan tesisler; başlıkta veya açıklamada geçerse elenir (bazı maddelerin açıklaması yoktur). */
const VIKIPEDI_TESIS = /lise|okul|stadyum|istasyon|metro|üniversite|hastane|futbol|spor salonu/i;
/**
 * Yerleşim yerlerinin kendisi ("Konya'nın ilçesi", "Türkiye'de köy"). Açıklamanın sonuna bağlıdır;
 * böylece "Karatay ilçesinde müze" gibi açıklamalar elenmez.
 */
const VIKIPEDI_YERLESIM = /(ilçesi|mahalle|mahallesi|köy|köyü|belde|beldesi)$/i;

type VikipediSayfasi = {
  title: string;
  description?: string;
  /** Madde uzunluğu (bayt) */
  length?: number;
  coordinates?: { lat: number; lon: number }[];
};
export type VikipediYaniti = { query?: { pages?: Record<string, VikipediSayfasi> } };

/**
 * Vikipedi konum araması sonuçlarını açıklamalarındaki anahtar kelimelere göre sınıflandırır.
 * Bilinirlik ölçüsü olarak madde uzunluğu kullanılır (Ayasofya maddesi, bir mahalle camisinden çok daha uzundur).
 */
export function vikipediAyristir(veri: VikipediYaniti, merkez: Konum): GezilecekYer[] {
  const yerler: GezilecekYer[] = [];
  for (const sayfa of Object.values(veri?.query?.pages ?? {})) {
    const nokta = sayfa.coordinates?.[0];
    const metin = `${sayfa.title} ${sayfa.description ?? ""}`;
    if (!nokta || VIKIPEDI_TESIS.test(metin) || VIKIPEDI_YERLESIM.test(sayfa.description ?? "")) continue;
    const eslesme = VIKIPEDI_KATEGORI_KALIPLARI.find(([, kalip]) => kalip.test(metin));
    if (!eslesme) continue;
    yerler.push({
      ad: sayfa.title,
      aciklama: sayfa.description ?? null,
      tur: KATEGORI_ADI[eslesme[0]],
      kategori: eslesme[0],
      mesafeKm: mesafeKm(merkez.enlem, merkez.boylam, nokta.lat, nokta.lon),
      enlem: nokta.lat,
      boylam: nokta.lon,
      populerlik: sayfa.length ?? null,
      baglanti: `https://tr.wikipedia.org/wiki/${encodeURIComponent(sayfa.title.replaceAll(" ", "_"))}`,
    });
  }
  return yerler;
}

async function vikipediGetir(konum: Konum, yaricapKm: number): Promise<GezilecekYer[]> {
  const parametreler = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "geosearch",
    ggscoord: `${konum.enlem}|${konum.boylam}`,
    ggsradius: String(Math.min(yaricapKm, 10) * 1000), // Vikipedi en fazla 10 km'ye izin verir
    // Yoğun bölgelerde ünlü yerler en yakın 100 madde arasına girmeyebilir; izin verilen en yüksek sınır istenir.
    ggslimit: "500",
    prop: "description|coordinates|info",
    colimit: "max", // varsayılan olarak yalnızca ilk 10 sayfanın koordinatı döner
  });
  const veri = await jsonGetir<VikipediYaniti>(`${VIKIPEDI_API_URL}?${parametreler}`, { kaynak: "Vikipedi" });
  return vikipediAyristir(veri, konum);
}

// ---------------------------------------------------------------- Arama stratejisi

/** Kalabalık şehirlerde (çok sayıda Wikidata kaydı) geniş alan sorguları yavaşlar. */
const YOGUN_ILLER = ["İstanbul"];

export function varsayilanYaricap(il: string, ilce?: string): number {
  // İl merkezi (tarihi yarımada) ilçelerden daha yoğundur.
  if (YOGUN_ILLER.some((y) => adlarEsit(y, il))) return ilce ? 5 : 3;
  return ilce ? 10 : 20;
}

/** Bilinen yerler önce; bilinirlik eşit ya da bilinmiyorsa yakın olan önce. */
export function yerleriSirala(yerler: GezilecekYer[]): GezilecekYer[] {
  return [...yerler].sort((a, b) => (b.populerlik ?? 0) - (a.populerlik ?? 0) || a.mesafeKm - b.mesafeKm);
}

/**
 * Sıralı listeden `adet` kadar yer seçer; aynı türden (ör. "cami") en fazla `turBasinaEnFazla` tane alır.
 * Böylece "hepsi" aramalarında liste küçük mahalle camileriyle dolmaz. Başka türden yer kalmazsa
 * atlananlar sırayla eklenir, yani liste gereksiz yere kısalmaz.
 */
export function cesitlendir(sirali: GezilecekYer[], adet: number, turBasinaEnFazla: number): GezilecekYer[] {
  const secilen: GezilecekYer[] = [];
  const atlanan: GezilecekYer[] = [];
  const sayac = new Map<string, number>();
  for (const yer of sirali) {
    if (secilen.length === adet) break;
    const n = sayac.get(yer.tur) ?? 0;
    if (n < turBasinaEnFazla) {
      secilen.push(yer);
      sayac.set(yer.tur, n + 1);
    } else {
      atlanan.push(yer);
    }
  }
  const eksik = adet - secilen.length;
  if (eksik > 0) {
    // Sıralamayı korumak için atlananları eklerken orijinal sıraya göre yeniden diz.
    const eklenecek = new Set(atlanan.slice(0, eksik));
    return sirali.filter((y) => secilen.includes(y) || eklenecek.has(y));
  }
  return secilen;
}

type AramaSonucu = { yerler: GezilecekYer[]; yaricapKm: number; kaynak: "Wikidata" | "Vikipedi"; not: string | null };

const aramaOnbellegi = new Onbellek<AramaSonucu>(24 * 60 * 60 * 1000);
const DARALTILMIS_YARICAP_KM = 3;

/**
 * Önce Wikidata'da istenen yarıçapla arar. Yoğun bölgelerde sorgu zaman aşımına uğrarsa alanı daraltıp
 * tekrar dener; Wikidata'ya hiç ulaşılamazsa Vikipedi konum aramasına geçer.
 * En kötü durumda toplam bekleme ~25 + 15 + birkaç saniyedir (MCP istemcilerinin zaman aşımının altında).
 */
async function yerleriAra(konum: Konum, yaricapKm: number): Promise<AramaSonucu> {
  const anahtar = `${konum.enlem.toFixed(4)},${konum.boylam.toFixed(4)},${yaricapKm}`;
  return aramaOnbellegi.al(anahtar, async () => {
    try {
      return { yerler: await wikidataGetir(konum, yaricapKm, 25_000), yaricapKm, kaynak: "Wikidata", not: null };
    } catch (ilkHata) {
      if (!(ilkHata instanceof HttpHatasi)) throw ilkHata;
      console.error("[gezilecek_yerler] Wikidata ilk deneme başarısız:", ilkHata.message);
      if (yaricapKm > DARALTILMIS_YARICAP_KM) {
        try {
          const yerler = await wikidataGetir(konum, DARALTILMIS_YARICAP_KM, 15_000);
          const not = `Not: ${yaricapKm} km'lik arama çok uzun sürdü; arama alanı ${DARALTILMIS_YARICAP_KM} km'ye daraltıldı.`;
          return { yerler, yaricapKm: DARALTILMIS_YARICAP_KM, kaynak: "Wikidata", not };
        } catch (ikinciHata) {
          if (!(ikinciHata instanceof HttpHatasi)) throw ikinciHata;
          console.error("[gezilecek_yerler] Wikidata ikinci deneme başarısız:", ikinciHata.message);
        }
      }
      const vikipediYaricap = Math.min(yaricapKm, 10);
      const yerler = await vikipediGetir(konum, vikipediYaricap);
      const not = "Not: Wikidata'ya ulaşılamadı, Vikipedi konum araması kullanıldı (sınıflandırma daha kaba olabilir).";
      return { yerler, yaricapKm: vikipediYaricap, kaynak: "Vikipedi", not };
    }
  });
}

// ---------------------------------------------------------------- Biçimlendirme

function haritaBaglantisi(yer: GezilecekYer): string {
  return `https://www.google.com/maps/search/?api=1&query=${yer.enlem.toFixed(6)}%2C${yer.boylam.toFixed(6)}`;
}

export function yerleriBicimlendir(
  yerler: GezilecekYer[],
  konum: Konum,
  sonuc: Pick<AramaSonucu, "yaricapKm" | "kaynak" | "not">,
  kategori: Kategori | "hepsi",
): string {
  const yer = konum.il && !adlarEsit(konum.il, konum.ad) ? `${konum.ad} / ${konum.il}` : konum.ad;
  const kategoriNotu = kategori === "hepsi" ? "" : `, kategori: ${KATEGORI_ADI[kategori]}`;
  const baslik = `${yer} çevresindeki gezilecek yerler (merkezden ${sonuc.yaricapKm} km içinde${kategoriNotu}`;

  if (yerler.length === 0) {
    return [
      `${baslik}): sonuç bulunamadı.`,
      "Daha geniş bir yarıçap (yaricap_km) ya da başka bir kategori deneyebilirsiniz.",
      ...(sonuc.not ? ["", sonuc.not] : []),
    ].join("\n");
  }

  const siralama = yerler.some((y) => y.populerlik) ? "en bilinenler önce" : "en yakınlar önce";
  const satirlar = yerler.map((y, i) =>
    [
      `${i + 1}. ${y.ad} (${y.tur}) · ${y.mesafeKm.toFixed(1)} km`,
      y.aciklama ? `   ${y.aciklama}` : null,
      y.baglanti ? `   Bilgi: ${y.baglanti}` : null,
      `   Harita: ${haritaBaglantisi(y)}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );

  return [
    `${baslik}, ${siralama}):`,
    "",
    ...satirlar,
    "",
    `Kaynak: ${sonuc.kaynak} (açık veri). Ziyaret saatlerini ve giriş ücretlerini gitmeden önce kontrol edin.`,
    ...(sonuc.not ? [sonuc.not] : []),
  ].join("\n");
}

// ---------------------------------------------------------------- Araç

export function geziAraclariniKaydet(server: McpServer): void {
  server.registerTool(
    "gezilecek_yerler",
    {
      title: "Gezilecek Yerler",
      description:
        "Türkiye'de bir il veya ilçe çevresindeki gezilecek, görülecek yerleri listeler: müze, tarihi yapı, kale, " +
        "ören yeri, cami/kilise, şelale, vadi, kaplıca gibi doğal güzellikler. 'Nereleri gezeyim?', 'X'te ne görülür?', " +
        "'buradayım, yakında ne var?' gibi gezi/turistik sorular için kullan. Bilinirliğe göre sıralar; açıklama, mesafe, " +
        "Vikipedi ve harita bağlantısı verir. / Sightseeing and tourist attractions (museums, historic sites, " +
        "places of worship, nature) around a Turkish province or district: 'what to see / where to go in X'.",
      inputSchema: {
        il: z.string().min(2).describe("İl adı, ör. 'Konya' / Province"),
        ilce: z.string().optional().describe("İlçe veya semt adı, ör. 'Kadıköy' / District"),
        kategori: z
          .enum(["hepsi", ...KATEGORILER])
          .default("hepsi")
          .describe("muze, ibadet (cami/kilise), doga, tarihi veya hepsi / Category"),
        adet: z.number().int().min(1).max(30).default(10).describe("En fazla kaç yer (1-30) / Max results"),
        yaricap_km: z
          .number()
          .min(1)
          .max(50)
          .optional()
          .describe("Arama yarıçapı (km). Varsayılan: ilçe 10, il 20 (İstanbul'da 5/3) / Search radius"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    guvenliIsleyici("gezilecek_yerler", async ({ il, ilce, kategori, adet, yaricap_km }) => {
      const temizIlce = ilce?.trim() || undefined;
      const konum = await konumBul(il.trim(), temizIlce);
      const sonuc = await yerleriAra(konum, yaricap_km ?? varsayilanYaricap(il, temizIlce));
      const sirali = yerleriSirala(sonuc.yerler.filter((y) => kategori === "hepsi" || y.kategori === kategori));
      // "hepsi"nde çeşitlilik: aynı türden en fazla adet/4 (en az 2). Kategori seçiliyse sınır yok.
      const secilen =
        kategori === "hepsi" ? cesitlendir(sirali, adet, Math.max(2, Math.ceil(adet / 4))) : sirali.slice(0, adet);
      return metinYaniti(yerleriBicimlendir(secilen, konum, sonuc, kategori));
    }),
  );
}

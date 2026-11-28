import { describe, expect, it } from "vitest";
import type { Konum } from "../../src/lib/konum.js";
import {
  cesitlendir,
  varsayilanYaricap,
  vikipediAyristir,
  wikidataAyristir,
  wikidataSorgusu,
  yerleriSirala,
  type GezilecekYer,
  type SparqlYaniti,
  type VikipediYaniti,
} from "../../src/tools/gezi.js";
import { aracCagir, fetchSahtesi, fixtureJson, istemciOlustur, jsonYanit } from "../yardimcilar.js";

const WIKIDATA = fixtureJson<SparqlYaniti>("wikidata-konya.json");
const VIKIPEDI = fixtureJson<VikipediYaniti>("vikipedi-geosearch-konya.json");
const KONYA: Konum = { ad: "Konya", il: "Konya", enlem: 37.87135, boylam: 32.48464 };
/** Sahte fetch çağrısından SPARQL sorgu metnini okur. */
const sorguMetni = (url: unknown) => new URL(String(url)).searchParams.get("query") ?? "";

const KONYA_GEOCODING = {
  results: [{ name: "Konya", latitude: 37.87135, longitude: 32.48464, feature_code: "PPLA", admin1: "Konya" }],
};

describe("wikidataSorgusu", () => {
  const sorgu = wikidataSorgusu(37.87, 32.48, 20);

  it("merkezi WKT biçiminde (boylam enlem) ve yarıçapı içerir", () => {
    expect(sorgu).toContain('"Point(32.48 37.87)"^^geo:wktLiteral');
    expect(sorgu).toContain('wikibase:radius "20"');
  });

  it("tüm kategorilerin sınıflarını ve Türkiye dışı kayıt filtresini içerir", () => {
    for (const q of ["wd:Q33506", "wd:Q32815", "wd:Q34038", "wd:Q132834", "wd:Q186347"]) expect(sorgu).toContain(q);
    // Pamukkale "kaplıca", Derinkuyu "yeraltı şehri", Ihlara "vadi" olarak kayıtlı
    for (const q of ["wd:Q177380", "wd:Q1348073", "wd:Q39816", "wd:Q854550"]) expect(sorgu).toContain(q);
    expect(sorgu).toContain("FILTER(?ulke != wd:Q43)");
  });
});

describe("wikidataAyristir", () => {
  const yerler = wikidataAyristir(WIKIDATA);
  const bul = (ad: string) => yerler.find((y) => y.ad === ad)!;

  it("birden fazla türe sahip yerleri tek kayıtta birleştirir", () => {
    expect(yerler).toHaveLength(9);
    expect(yerler.filter((y) => y.ad === "Mevlana Müzesi")).toHaveLength(1);
  });

  it("öncelikli kategoriyi seçer (Mevlana: türbe + müze -> müze)", () => {
    expect(bul("Mevlana Müzesi")).toMatchObject({ kategori: "muze", tur: "müze" });
    expect(bul("Alaeddin Camii")).toMatchObject({ kategori: "ibadet", tur: "cami" });
    expect(bul("Karatay Medresesi")).toMatchObject({ kategori: "tarihi", tur: "medrese" });
    expect(bul("Eskiköy Mağarası")).toMatchObject({ kategori: "doga", tur: "mağara" });
  });

  it("koordinatı, mesafeyi, bilinirliği ve Türkçe Vikipedi bağlantısını okur", () => {
    expect(bul("Mevlana Müzesi")).toMatchObject({
      enlem: 37.87055556,
      boylam: 32.50472222,
      populerlik: 25,
      aciklama: "Konya'nın Karatay ilçesinde müze",
    });
    expect(bul("Mevlana Müzesi").mesafeKm).toBeCloseTo(1.76, 1);
    expect(bul("Mevlana Müzesi").baglanti).toMatch(/^https:\/\/tr\.wikipedia\.org\/wiki\//);
  });

  it("Türkçe maddesi yoksa Wikidata sayfasına bağlanır", () => {
    expect(bul("Eskiköy Mağarası").baglanti).toBe("https://www.wikidata.org/wiki/Q49319150");
    expect(bul("Eskiköy Mağarası").aciklama).toBeNull();
  });

  it("etiketsiz (yalnızca Q-kimlikli) ve bilinmeyen türdeki kayıtları atlar", () => {
    const satir = (item: string, label: string, tur: string) => ({
      item: { value: `http://www.wikidata.org/entity/${item}` },
      itemLabel: { value: label },
      tur: { value: `http://www.wikidata.org/entity/${tur}` },
      coord: { value: "Point(32 37)" },
      dist: { value: "1" },
      links: { value: "0" },
    });
    const sonuc = wikidataAyristir({
      results: { bindings: [satir("Q1", "Q1", "Q33506"), satir("Q2", "Okul", "Q3914"), satir("Q3", "Müze", "Q33506")] },
    });
    expect(sonuc.map((y) => y.ad)).toEqual(["Müze"]);
  });

  it("beklenmeyen veride hata verir", () => {
    expect(() => wikidataAyristir({} as SparqlYaniti)).toThrow("Wikidata verisi beklenen biçimde değil");
  });
});

describe("vikipediAyristir (yedek kaynak)", () => {
  const yerler = vikipediAyristir(VIKIPEDI, KONYA);
  const adlar = yerler.map((y) => y.ad);

  it("açıklamasına göre sınıflandırır", () => {
    expect(yerler.find((y) => y.ad === "Mevlânâ Müzesi")?.kategori).toBe("muze");
    expect(yerler.find((y) => y.ad === "Alâeddin Camii (Konya)")?.kategori).toBe("ibadet");
    expect(yerler.find((y) => y.ad === "Gömeç Hatun Türbesi")?.kategori).toBe("tarihi");
  });

  it("'ilçesinde müze' gibi açıklamaları elemez, okul ve stadyumları eler", () => {
    expect(adlar).toContain("Mevlânâ Müzesi"); // açıklama: "Konya'nın Karatay ilçesinde müze"
    expect(adlar.some((a) => /Lisesi|Stadyumu/.test(a))).toBe(false);
    expect(adlar).not.toContain("Karatay, Konya"); // "Konya'nın ilçesi"
  });

  it("mesafeyi hesaplar, bilinirlik olarak madde uzunluğunu kullanır", () => {
    const mevlana = yerler.find((y) => y.ad === "Mevlânâ Müzesi")!;
    expect(mevlana.mesafeKm).toBeGreaterThan(1);
    expect(mevlana.mesafeKm).toBeLessThan(3);
    expect(mevlana.populerlik).toBe(6806);
    expect(mevlana.baglanti).toBe("https://tr.wikipedia.org/wiki/Mevl%C3%A2n%C3%A2_M%C3%BCzesi");
  });
});

describe("yerleriSirala / varsayilanYaricap", () => {
  const yer = (ad: string, populerlik: number | null, mesafeKm: number): GezilecekYer => ({
    ad,
    aciklama: null,
    tur: "müze",
    kategori: "muze",
    mesafeKm,
    enlem: 0,
    boylam: 0,
    populerlik,
    baglanti: null,
  });

  it("önce bilinirliğe, eşitse yakınlığa göre sıralar", () => {
    const sirali = yerleriSirala([yer("az bilinen", 1, 0.1), yer("ünlü uzak", 20, 9), yer("ünlü yakın", 20, 2)]);
    expect(sirali.map((y) => y.ad)).toEqual(["ünlü yakın", "ünlü uzak", "az bilinen"]);
  });

  it("bilinirlik bilinmiyorsa yakınlığa göre sıralar", () => {
    expect(yerleriSirala([yer("uzak", null, 5), yer("yakın", null, 1)]).map((y) => y.ad)).toEqual(["yakın", "uzak"]);
  });

  it("cesitlendir aynı türden en fazla N yer alır ve sırayı korur", () => {
    const l = [yer("cami1", 9, 1), yer("cami2", 8, 1), yer("cami3", 7, 1), yer("kale", 6, 1), yer("cami4", 5, 1)];
    for (const y of l) y.tur = y.ad === "kale" ? "kale" : "cami";
    expect(cesitlendir(l, 3, 2).map((y) => y.ad)).toEqual(["cami1", "cami2", "kale"]);
  });

  it("cesitlendir başka tür kalmazsa atlananlarla listeyi tamamlar", () => {
    const l = [yer("a", 3, 1), yer("b", 2, 1), yer("c", 1, 1)]; // hepsi "müze"
    expect(cesitlendir(l, 3, 1).map((y) => y.ad)).toEqual(["a", "b", "c"]);
    expect(cesitlendir(l, 5, 1)).toHaveLength(3);
  });

  it("yoğun İstanbul'da daha küçük yarıçap kullanır", () => {
    expect(varsayilanYaricap("Konya")).toBe(20);
    expect(varsayilanYaricap("Konya", "Meram")).toBe(10);
    expect(varsayilanYaricap("istanbul")).toBe(3);
    expect(varsayilanYaricap("İstanbul", "Kadıköy")).toBe(5);
  });
});

describe("gezilecek_yerler aracı (MCP üzerinden)", () => {
  it("bilinen yerleri önce listeler; açıklama, bilgi ve harita bağlantısı verir", async () => {
    const sahte = fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KONYA_GEOCODING),
      "query.wikidata.org": jsonYanit(WIKIDATA),
    });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "gezilecek_yerler", { il: "konya", adet: 3 });

    expect(hata).toBe(false);
    expect(metin).toContain("Konya çevresindeki gezilecek yerler (merkezden 20 km içinde, en bilinenler önce)");
    expect(metin).toContain("1. Mevlana Müzesi (müze) · 1.8 km");
    expect(metin).toContain("2. Alaeddin Camii (cami) · 0.8 km");
    expect(metin).toContain("3. Karatay Medresesi (medrese)");
    expect(metin).not.toContain("4.");
    expect(metin).toContain("Harita: https://www.google.com/maps/search/?api=1&query=37.870556%2C32.504722");
    expect(metin).toContain("Kaynak: Wikidata");

    const [url, istek] = sahte.mock.calls[1] as unknown as [string, RequestInit];
    expect(sorguMetni(url)).toContain('wikibase:radius "20"');
    expect((istek.headers as Record<string, string>).Accept).toBe("application/sparql-results+json");
  });

  it("'hepsi'nde liste aynı türden yerlerle dolmaz (çeşitlilik)", async () => {
    fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KONYA_GEOCODING),
      "query.wikidata.org": jsonYanit(WIKIDATA),
    });
    const istemci = await istemciOlustur();

    const { metin } = await aracCagir(istemci, "gezilecek_yerler", { il: "Konya", adet: 7 });

    // 7 sonuçta tür başına en fazla 2: üçüncü cami (Aziziye) ve üçüncü müze (Sırçalı) atlanır, yerine mağara gelir
    expect(metin.match(/\(cami\)/g)).toHaveLength(2);
    expect(metin.match(/\(müze\)/g)).toHaveLength(2);
    expect(metin).not.toContain("Aziziye Camii");
    expect(metin).not.toContain("Sırçalı Medrese");
    expect(metin).toContain("6. Konya Arkeoloji Müzesi (arkeoloji müzesi)");
    expect(metin).toContain("7. Eskiköy Mağarası (mağara)");
  });

  it("kategori filtresini uygular", async () => {
    fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KONYA_GEOCODING),
      "query.wikidata.org": jsonYanit(WIKIDATA),
    });
    const istemci = await istemciOlustur();

    const { metin } = await aracCagir(istemci, "gezilecek_yerler", { il: "Konya", kategori: "doga" });

    expect(metin).toContain("kategori: doğa");
    expect(metin).toContain("1. Eskiköy Mağarası (mağara) · 15.6 km");
    expect(metin).not.toContain("Mevlana");
  });

  it("aynı aramayı önbellekten yanıtlar (kategori değişse bile)", async () => {
    const sahte = fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KONYA_GEOCODING),
      "query.wikidata.org": jsonYanit(WIKIDATA),
    });
    const istemci = await istemciOlustur();

    await aracCagir(istemci, "gezilecek_yerler", { il: "Konya" });
    await aracCagir(istemci, "gezilecek_yerler", { il: "Konya", kategori: "muze" });

    expect(sahte.mock.calls.filter(([u]) => String(u).includes("wikidata"))).toHaveLength(1);
  });

  it("ilk sorgu başarısız olursa alanı 3 km'ye daraltıp tekrar dener", async () => {
    let deneme = 0;
    const sahte = fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KONYA_GEOCODING),
      "query.wikidata.org": () => (++deneme === 1 ? new Response("", { status: 503 }) : jsonYanit(WIKIDATA)),
    });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "gezilecek_yerler", { il: "Konya" });

    expect(hata).toBe(false);
    expect(metin).toContain("merkezden 3 km içinde");
    expect(metin).toContain("arama alanı 3 km'ye daraltıldı");
    const wikidataCagrilari = sahte.mock.calls
      .filter(([u]) => String(u).includes("wikidata"))
      .map(([u]) => sorguMetni(u));
    expect(wikidataCagrilari[0]).toContain('wikibase:radius "20"');
    expect(wikidataCagrilari[1]).toContain('wikibase:radius "3"');
  });

  it("Wikidata'ya hiç ulaşılamazsa Vikipedi'ye geçer", async () => {
    const sahte = fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KONYA_GEOCODING),
      "query.wikidata.org": () => new Response("<html>hata</html>", { status: 200 }), // geçersiz JSON
      "tr.wikipedia.org": jsonYanit(VIKIPEDI),
    });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "gezilecek_yerler", { il: "Konya" });

    expect(hata).toBe(false);
    expect(metin).toContain("en bilinenler önce");
    expect(metin).toContain("1. Konya Arkeoloji Müzesi (müze)"); // en uzun madde
    expect(metin).toContain("Mevlânâ Müzesi");
    expect(metin).not.toContain("Stadyumu");
    expect(metin).toContain("Wikidata'ya ulaşılamadı, Vikipedi konum araması kullanıldı");
    const vikipediUrl = new URL(String(sahte.mock.calls.at(-1)![0]));
    expect(vikipediUrl.searchParams.get("ggsradius")).toBe("10000"); // Vikipedi sınırı: 10 km
    expect(vikipediUrl.searchParams.get("ggslimit")).toBe("500");
    expect(vikipediUrl.searchParams.get("colimit")).toBe("max"); // tüm sonuçların koordinatı
  });

  it("sonuç yoksa yol gösteren bir mesaj döndürür", async () => {
    fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KONYA_GEOCODING),
      "query.wikidata.org": jsonYanit({ results: { bindings: [] } }),
    });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "gezilecek_yerler", { il: "Konya", yaricap_km: 1 });

    expect(hata).toBe(false);
    expect(metin).toContain("merkezden 1 km içinde): sonuç bulunamadı");
    expect(metin).toContain("Daha geniş bir yarıçap");
  });
});

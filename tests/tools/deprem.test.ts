import { beforeEach, describe, expect, it, vi } from "vitest";
import { afadAyristir, depremleriFiltrele, ilEslesir, kandilliAyristir, type Deprem } from "../../src/tools/deprem.js";
import { aracCagir, fetchSahtesi, fixtureBayt, fixtureJson, istemciOlustur, jsonYanit } from "../yardimcilar.js";

const KANDILLI_BAYT = fixtureBayt("kandilli-lst0.txt");
const KANDILLI_METIN = new TextDecoder("windows-1254").decode(KANDILLI_BAYT);
const AFAD = fixtureJson<unknown[]>("afad-events.json");

// Fixture'lar 28.11.2026 tarihli; "şimdi"yi sabitleyerek testlerin her gün aynı sonucu vermesini sağlarız.
const SIMDI = new Date("2026-11-28T11:00:00Z"); // Türkiye saatiyle 14:00

describe("afadAyristir", () => {
  const depremler = afadAyristir(AFAD);

  it("UTC saatini Türkiye saatine çevirir ve sayıları ayrıştırır", () => {
    expect(depremler[0]).toEqual({
      zaman: "2026-11-28 13:00:46",
      buyukluk: 0.9,
      buyuklukTuru: "ML",
      derinlikKm: 7,
      enlem: 39.42917,
      boylam: 28.17633,
      yer: "Bigadiç (Balıkesir)",
      il: "Balıkesir",
      kaynak: "AFAD",
    });
  });

  it("dizi olmayan yanıtta hata verir", () => {
    expect(() => afadAyristir({ hata: "bakım" })).toThrow("AFAD verisi beklenen biçimde değil");
  });
});

describe("kandilliAyristir", () => {
  const depremler = kandilliAyristir(KANDILLI_METIN);

  it("başlıkları atlayıp yalnızca deprem satırlarını okur", () => {
    expect(depremler).toHaveLength(6);
  });

  it("ilk satırı doğru ayrıştırır", () => {
    expect(depremler[0]).toEqual({
      zaman: "2026-11-28 13:32:52",
      buyukluk: 1.8,
      buyuklukTuru: "ML",
      derinlikKm: 4,
      enlem: 36.9558,
      boylam: 28.2232,
      yer: "KARACA-MARMARIS (MUGLA)",
      il: "MUGLA",
      kaynak: "Kandilli",
    });
  });

  it("Mw varsa ML yerine Mw'yi kullanır", () => {
    const d = depremler.find((x) => x.zaman === "2026-11-28 07:16:01")!;
    expect(d.buyukluk).toBe(3.2);
    expect(d.buyuklukTuru).toBe("Mw");
  });

  it("denizdeki depremlerde parantez içini il olarak alır, yer adını korur", () => {
    const d = depremler.find((x) => x.yer.startsWith("GOKOVA"))!;
    expect(d.yer).toBe("GOKOVA KORFEZI (EGE DENIZI)");
  });

  it("REVIZE satırlarında çözüm niteliğini yer adına katmaz", () => {
    const d = depremler.find((x) => x.yer.includes("SINDIRGI"))!;
    expect(d.yer).toBe("BAYRAKLI-SINDIRGI (BALIKESIR)");
    expect(d.il).toBe("BALIKESIR");
  });

  it("'CIRPI-(MUGLA)' gibi bitişik yazımda ili okur", () => {
    expect(depremler.find((x) => x.yer.startsWith("CIRPI"))?.il).toBe("MUGLA");
  });

  it("deprem satırı yoksa hata verir", () => {
    expect(() => kandilliAyristir("<html>bakım</html>")).toThrow("Kandilli verisi beklenen biçimde değil");
  });
});

describe("ilEslesir / depremleriFiltrele", () => {
  const ornek = (ek: Partial<Deprem>): Deprem => ({
    zaman: "2026-11-28 12:00:00",
    buyukluk: 2,
    buyuklukTuru: "ML",
    derinlikKm: 5,
    enlem: 0,
    boylam: 0,
    yer: "",
    il: null,
    kaynak: "AFAD",
    ...ek,
  });

  it("ili Türkçe karakterden bağımsız eşleştirir", () => {
    expect(ilEslesir(ornek({ il: "MUGLA", yer: "X (MUGLA)" }), "Muğla")).toBe(true);
    expect(ilEslesir(ornek({ yer: "Van Gölü - Adilcevaz (Bitlis)" }), "bitlis")).toBe(true);
  });

  it("kelimenin bir parçasıyla eşleşmez", () => {
    expect(ilEslesir(ornek({ yer: "KARAVAN KOYU" }), "Van")).toBe(false);
  });

  it("büyüklük, gün ve il filtresini uygular; yeniden eskiye sıralar ve adedi sınırlar", () => {
    const depremler = [
      ornek({ zaman: "2026-11-20 10:00:00", il: "Konya", buyukluk: 4 }), // 7 günden eski
      ornek({ zaman: "2026-11-27 10:00:00", il: "Konya", buyukluk: 1 }), // küçük
      ornek({ zaman: "2026-11-27 11:00:00", il: "Konya", buyukluk: 3 }),
      ornek({ zaman: "2026-11-28 09:00:00", il: "Konya", buyukluk: 2.5 }),
      ornek({ zaman: "2026-11-28 10:00:00", il: "Konya", buyukluk: 2.1 }),
      ornek({ zaman: "2026-11-28 13:00:00", il: "Muğla", buyukluk: 5 }), // başka il
    ];

    const sonuc = depremleriFiltrele(depremler, { minBuyukluk: 2, il: "konya", adet: 2, gun: 7 }, SIMDI);

    expect(sonuc.map((d) => d.zaman)).toEqual(["2026-11-28 10:00:00", "2026-11-28 09:00:00"]);
  });
});

describe("son_depremler aracı (MCP üzerinden)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SIMDI);
  });

  it("varsayılan olarak AFAD'ı doğru parametrelerle sorgular", async () => {
    const sahte = fetchSahtesi({ "servisnet.afad.gov.tr": jsonYanit(AFAD) });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "son_depremler", { min_buyukluk: 1, adet: 2 });

    expect(hata).toBe(false);
    const url = new URL(sahte.mock.calls[0]![0] as string);
    expect(url.searchParams.get("start")).toBe("2026-11-21T11:00:00");
    expect(url.searchParams.get("end")).toBe("2026-11-28T11:00:00");
    expect(url.searchParams.get("minmag")).toBe("1");
    expect(url.searchParams.get("orderby")).toBe("timedesc");
    expect(metin).toContain("AFAD verisine göre son 2 deprem (en az M1, son 7 gün)");
    expect(metin).toContain("2026-11-28 11:47:47 | 1.8 ML | derinlik 1.4 km | Doğanşehir (Malatya)");
    expect(metin).not.toContain("Bigadiç"); // M0.9 < 1
  });

  it("il filtresiyle yalnızca o ildeki depremleri döndürür", async () => {
    fetchSahtesi({ "servisnet.afad.gov.tr": jsonYanit(AFAD) });
    const istemci = await istemciOlustur();

    const { metin } = await aracCagir(istemci, "son_depremler", { il: "konya" });

    expect(metin).toContain("Beyşehir (Konya)");
    expect(metin).not.toContain("Malatya");
  });

  it("AFAD'a ulaşılamazsa Kandilli'ye geçer ve bunu belirtir", async () => {
    fetchSahtesi({
      "servisnet.afad.gov.tr": () => new Response("", { status: 502 }),
      "koeri.boun.edu.tr": new Response(KANDILLI_BAYT),
    });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "son_depremler", { il: "Muğla", min_buyukluk: 3 });

    expect(hata).toBe(false);
    expect(metin).toContain("Not: AFAD'a ulaşılamadı");
    expect(metin).toContain("Kandilli verisine göre son 1 deprem");
    expect(metin).toContain("3.2 Mw");
  });

  it("kaynak açıkça 'afad' ise yedeğe geçmeden hata döndürür", async () => {
    fetchSahtesi({ "servisnet.afad.gov.tr": () => new Response("", { status: 502 }) });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "son_depremler", { kaynak: "afad" });

    expect(hata).toBe(true);
    expect(metin).toContain("AFAD şu anda hizmet veremiyor (HTTP 502)");
  });

  it("sonuç yoksa hata değil bilgi mesajı döndürür", async () => {
    fetchSahtesi({ "koeri.boun.edu.tr": new Response(KANDILLI_BAYT) });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "son_depremler", { kaynak: "kandilli", il: "Hakkari" });

    expect(hata).toBe(false);
    expect(metin).toContain("kriterlere uyan deprem bulunamadı");
  });
});

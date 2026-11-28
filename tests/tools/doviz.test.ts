import { beforeEach, describe, expect, it } from "vitest";
import { cevir, kurlariBicimlendir, tcmbXmlAyristir, type KurBulteni } from "../../src/tools/doviz.js";
import { aracCagir, fetchSahtesi, fixtureMetin, istemciOlustur } from "../yardimcilar.js";

const XML = fixtureMetin("tcmb-today.xml");

describe("tcmbXmlAyristir", () => {
  const bulten = tcmbXmlAyristir(XML);

  it("bülten tarihini okur", () => {
    expect(bulten.tarih).toBe("27.11.2026");
  });

  it("tüm kurları sayı olarak okur", () => {
    expect(bulten.kurlar.map((k) => k.kod)).toEqual(["USD", "EUR", "JPY", "XDR"]);
    expect(bulten.kurlar[0]).toEqual({
      kod: "USD",
      isim: "ABD DOLARI",
      birim: 1,
      dovizAlis: 50.6044,
      dovizSatis: 50.6955,
      efektifAlis: 50.5689,
      efektifSatis: 50.7716,
    });
  });

  it("birim değerini (JPY = 100) okur", () => {
    expect(bulten.kurlar.find((k) => k.kod === "JPY")?.birim).toBe(100);
  });

  it("boş etiketleri (<ForexSelling/>) null olarak okur", () => {
    const xdr = bulten.kurlar.find((k) => k.kod === "XDR")!;
    expect(xdr.dovizAlis).toBe(68.0657);
    expect(xdr.dovizSatis).toBeNull();
    expect(xdr.efektifSatis).toBeNull();
    expect(xdr.isim).toBe("ÖZEL ÇEKME HAKKI (SDR)");
  });

  it("geçersiz veride anlaşılır hata verir", () => {
    expect(() => tcmbXmlAyristir("<html>Bakım çalışması</html>")).toThrow("bülten tarihi bulunamadı");
    expect(() => tcmbXmlAyristir('<Tarih_Date Tarih="01.01.2026"></Tarih_Date>')).toThrow("hiç kur bulunamadı");
  });
});

describe("cevir", () => {
  const bulten: KurBulteni = tcmbXmlAyristir(XML);

  it("dövizden TL'ye çevirir", () => {
    const s = cevir(bulten, 100, "USD", "TRY");
    expect(s.sonuc).toBeCloseTo(5069.55, 2);
    expect(s.birimFiyat).toBeCloseTo(50.6955, 4);
  });

  it("TL'den dövize çevirir (küçük harf kodlarla)", () => {
    expect(cevir(bulten, 1000, "try", "eur").sonuc).toBeCloseTo(1000 / 55.6058, 6);
  });

  it("çapraz kuru TL üzerinden ve birim değerini hesaba katarak hesaplar", () => {
    // 1 EUR = 55.4670 TL, 1 JPY = 31.5476 / 100 TL (efektif alış)
    const s = cevir(bulten, 50, "EUR", "JPY", "efektif_alis");
    expect(s.birimFiyat).toBeCloseTo(55.467 / 0.315476, 6);
    expect(s.sonuc).toBeCloseTo(50 * (55.467 / 0.315476), 4);
  });

  it("aynı para biriminde miktarı değiştirmez", () => {
    expect(cevir(bulten, 42, "USD", "USD").sonuc).toBe(42);
  });

  it("bilinmeyen kodda desteklenen kodları listeler", () => {
    expect(() => cevir(bulten, 1, "XYZ", "TRY")).toThrow(/"XYZ" para birimi TCMB listesinde yok.*USD, EUR/);
  });

  it("yayımlanmayan kur türünde hata verir", () => {
    expect(() => cevir(bulten, 1, "XDR", "TRY", "doviz_satis")).toThrow("XDR için TCMB döviz satış kuru yayımlamıyor");
  });
});

describe("kurlariBicimlendir", () => {
  it("birim notunu ve eksik değerleri gösterir", () => {
    const bulten = tcmbXmlAyristir(XML);
    const metin = kurlariBicimlendir(bulten, bulten.kurlar);
    expect(metin).toContain("TCMB kurları (27.11.2026)");
    expect(metin).toContain("JPY - JAPON YENİ (100 birim için)");
    expect(metin).toContain("Döviz Satış -");
  });
});

describe("doviz araçları (MCP üzerinden)", () => {
  let sahte: ReturnType<typeof fetchSahtesi>;

  beforeEach(() => {
    sahte = fetchSahtesi({ "tcmb.gov.tr/kurlar/today.xml": new Response(XML) });
  });

  it("doviz_kurlari istenen kodları döndürür, bulunamayanları belirtir", async () => {
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "doviz_kurlari", { kodlar: ["usd", "ABC"] });

    expect(hata).toBe(false);
    expect(metin).toContain("USD - ABD DOLARI");
    expect(metin).not.toContain("EUR");
    expect(metin).toContain("Bulunamayan kodlar: ABC");
  });

  it("doviz_kurlari hiçbir kod bulunamazsa hata döndürür", async () => {
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "doviz_kurlari", { kodlar: ["ABC"] });

    expect(hata).toBe(true);
    expect(metin).toContain("Mevcut kodlar: USD, EUR, JPY, XDR");
  });

  it("doviz_cevir sonucu ve kaynağı gösterir; kurları önbellekten kullanır", async () => {
    const istemci = await istemciOlustur();

    const { metin } = await aracCagir(istemci, "doviz_cevir", { miktar: 100, kaynak: "USD", hedef: "TRY" });
    await aracCagir(istemci, "doviz_cevir", { miktar: 5, kaynak: "EUR", hedef: "TRY" });

    expect(metin).toContain("100 USD = 5069.55 TRY");
    expect(metin).toContain("1 USD = 50.6955 TRY");
    expect(metin).toContain("TCMB döviz satış kuru, 27.11.2026");
    expect(sahte).toHaveBeenCalledTimes(1);
  });

  it("doviz_cevir kuru yuvarlamadan gösterir ve 1 birimde satırı tekrarlamaz", async () => {
    const istemci = await istemciOlustur();

    const { metin } = await aracCagir(istemci, "doviz_cevir", { miktar: 1, kaynak: "USD", hedef: "TRY" });

    expect(metin.split("\n")[0]).toBe("1 USD = 50.6955 TRY");
    expect(metin.match(/1 USD =/g)).toHaveLength(1);
  });

  it("TCMB'ye ulaşılamazsa anlaşılır hata döndürür", async () => {
    fetchSahtesi({ "tcmb.gov.tr": () => new Response("", { status: 503 }) });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "doviz_kurlari");

    expect(hata).toBe(true);
    expect(metin).toContain("TCMB şu anda hizmet veremiyor (HTTP 503)");
  });
});

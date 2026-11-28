import { beforeEach, describe, expect, it, vi } from "vitest";
import { aladhanAyristir, gunSec, ilceSec, type EzanvaktiGunu } from "../../src/tools/namaz.js";
import { aracCagir, fetchSahtesi, fixtureJson, istemciOlustur, jsonYanit } from "../yardimcilar.js";

const VAKITLER = fixtureJson<EzanvaktiGunu[]>("ezanvakti-vakitler.json");
const ALADHAN = fixtureJson<Parameters<typeof aladhanAyristir>[0]>("aladhan-konya.json");

const SEHIRLER = [
  { SehirAdi: "İSTANBUL", SehirID: "539" },
  { SehirAdi: "KONYA", SehirID: "552" },
];
const KONYA_ILCELERI = [
  { IlceAdi: "AKŞEHİR", IlceID: "9658" },
  { IlceAdi: "KONYA", IlceID: "9676" },
];

describe("ilceSec", () => {
  it("ilçe verilmezse il merkezini seçer", () => {
    expect(ilceSec(KONYA_ILCELERI, "konya")).toEqual({ ilce: KONYA_ILCELERI[1], not: null });
  });

  it("ilçeyi Türkçe karakterden bağımsız bulur", () => {
    expect(ilceSec(KONYA_ILCELERI, "Konya", "aksehir").ilce.IlceID).toBe("9658");
  });

  it("ayrı vakti olmayan ilçede il merkezini seçer ve not düşer", () => {
    const { ilce, not } = ilceSec(KONYA_ILCELERI, "Konya", "Selçuklu");
    expect(ilce.IlceID).toBe("9676");
    expect(not).toContain('Diyanet "Selçuklu" için ayrı vakit yayımlamıyor');
    expect(not).toContain("Akşehir, Konya");
  });
});

describe("gunSec", () => {
  it("ISO tarihe karşılık gelen günü bulur", () => {
    expect(gunSec(VAKITLER, "2026-11-28")?.Imsak).toBe("06:11");
    expect(gunSec(VAKITLER, "2027-01-01")).toBeUndefined();
  });
});

describe("aladhanAyristir", () => {
  it("Diyanet terimlerine eşler (imsak = Fajr)", () => {
    const v = aladhanAyristir(ALADHAN, "Konya", undefined, "2026-11-28");
    expect(v).toMatchObject({
      tarih: "28.11.2026",
      imsak: "06:11",
      gunes: "07:37",
      ogle: "12:43",
      ikindi: "15:18",
      aksam: "17:39",
      yatsi: "18:59",
    });
  });

  it("beklenmeyen veride hata verir", () => {
    expect(() => aladhanAyristir({} as never, "Konya", undefined, "2026-11-28")).toThrow("Aladhan verisi");
  });
});

describe("namaz_vakitleri aracı (MCP üzerinden)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T09:00:00Z"));
  });

  const ezanvaktiKurallari = {
    "/sehirler/2": jsonYanit(SEHIRLER),
    "/ilceler/552": jsonYanit(KONYA_ILCELERI),
    "/vakitler/9676": jsonYanit(VAKITLER),
  };

  it("bugünün Diyanet vakitlerini döndürür", async () => {
    fetchSahtesi(ezanvaktiKurallari);
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "namaz_vakitleri", { il: "konya" });

    expect(hata).toBe(false);
    expect(metin).toContain("Konya namaz vakitleri — 28.11.2026 (19 Cemaziyelahir 1448)");
    expect(metin).toMatch(/İmsak:\s+06:11/);
    expect(metin).toMatch(/Yatsı:\s+19:00/);
    expect(metin).toContain("Diyanet İşleri Başkanlığı");
  });

  it("bilinmeyen ilde yedek kaynağa geçmeden anlaşılır hata döndürür", async () => {
    const sahte = fetchSahtesi(ezanvaktiKurallari);
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "namaz_vakitleri", { il: "Konyaa" });

    expect(hata).toBe(true);
    expect(metin).toContain('"Konyaa" adında bir il bulunamadı');
    expect(sahte.mock.calls.some(([url]) => String(url).includes("aladhan"))).toBe(false);
  });

  it("kapsam dışındaki tarihte hata döndürür", async () => {
    fetchSahtesi(ezanvaktiKurallari);
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "namaz_vakitleri", { il: "Konya", tarih: "2027-03-01" });

    expect(hata).toBe(true);
    expect(metin).toContain("01.03.2027 tarihi için vakit bulunamadı");
  });

  it("ezanvakti'ye ulaşılamazsa Aladhan'a (method=13) geçer", async () => {
    const sahte = fetchSahtesi({
      "ezanvakti.emushaf.net": () => new Response("", { status: 503 }),
      "api.aladhan.com": jsonYanit(ALADHAN),
    });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "namaz_vakitleri", { il: "Konya" });

    expect(hata).toBe(false);
    expect(metin).toContain("Kaynak: Aladhan (Diyanet hesaplama yöntemi");
    const aladhanUrl = new URL(String(sahte.mock.calls.at(-1)![0]));
    expect(aladhanUrl.pathname).toBe("/v1/timingsByAddress/28-11-2026");
    expect(aladhanUrl.searchParams.get("method")).toBe("13");
    expect(aladhanUrl.searchParams.get("address")).toBe("Konya, Türkiye");
  });

  it("geçersiz tarih biçimini reddeder", async () => {
    const istemci = await istemciOlustur();

    const { hata } = await aracCagir(istemci, "namaz_vakitleri", { il: "Konya", tarih: "28.11.2026" });

    expect(hata).toBe(true);
  });
});

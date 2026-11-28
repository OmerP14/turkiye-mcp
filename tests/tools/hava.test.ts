import { describe, expect, it } from "vitest";
import { havaBicimlendir, havaKoduAciklama, konumSec, type TahminYaniti } from "../../src/tools/hava.js";
import { aracCagir, fetchSahtesi, fixtureJson, istemciOlustur, jsonYanit } from "../yardimcilar.js";

const KADIKOY = fixtureJson<{ results: Parameters<typeof konumSec>[0] }>("open-meteo-geocoding-kadikoy.json");
const TAHMIN = fixtureJson<TahminYaniti>("open-meteo-forecast.json");

describe("konumSec", () => {
  it("aynı adlı yerler arasından verilen ildekini seçer", () => {
    // Türkiye'de birden fazla Kadıköy var (Yalova, Aydın, İstanbul...)
    expect(konumSec(KADIKOY.results, "istanbul")?.admin1).toBe("İstanbul");
    expect(konumSec(KADIKOY.results, "Aydın")?.admin1).toBe("Aydın");
  });

  it("il verilmezse il merkezi/başkent kaydını tercih eder", () => {
    const sonuclar = [
      { name: "Konyaaltı", latitude: 1, longitude: 1, feature_code: "PPLA2", admin1: "Antalya" },
      { name: "Konya", latitude: 2, longitude: 2, feature_code: "PPLA", admin1: "Konya" },
    ];
    expect(konumSec(sonuclar)?.name).toBe("Konya");
  });

  it("eşleşme yoksa undefined döndürür", () => {
    expect(konumSec(KADIKOY.results, "Hakkari")).toBeUndefined();
    expect(konumSec([])).toBeUndefined();
  });
});

describe("havaKoduAciklama", () => {
  it("WMO kodlarını Türkçeye çevirir", () => {
    expect(havaKoduAciklama(0)).toBe("Açık");
    expect(havaKoduAciklama(95)).toBe("Gök gürültülü fırtına");
    expect(havaKoduAciklama(1234)).toBe("Bilinmeyen (1234)");
  });
});

describe("havaBicimlendir", () => {
  it("anlık durumu, günlük tahmini ve kaynağı içerir", () => {
    const metin = havaBicimlendir({ ad: "Konya", il: "Konya", enlem: 0, boylam: 0 }, TAHMIN);

    expect(metin.split("\n")[0]).toBe("Konya hava durumu");
    expect(metin).toMatch(/^Şu an \(\d{4}-\d{2}-\d{2} \d{2}:\d{2}\): .+, -?\d+°C \(hissedilen -?\d+°C\)/m);
    expect(metin.match(/^\d{2}\.\d{2}\.\d{4}: /gm)).toHaveLength(TAHMIN.daily.time.length);
    expect(metin).toContain("Kaynak: Open-Meteo.com (CC BY 4.0)");
  });

  it("beklenmeyen veride hata verir", () => {
    expect(() => havaBicimlendir({ ad: "X", il: null, enlem: 0, boylam: 0 }, {} as TahminYaniti)).toThrow(
      "Open-Meteo verisi beklenen biçimde değil",
    );
  });
});

describe("hava_durumu aracı (MCP üzerinden)", () => {
  it("ilçeyi doğru ilde bulup koordinatlarıyla tahmin ister", async () => {
    const sahte = fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit(KADIKOY),
      "api.open-meteo.com/v1/forecast": jsonYanit(TAHMIN),
    });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "hava_durumu", { il: "istanbul", ilce: "Kadıköy", gun: 2 });

    expect(hata).toBe(false);
    expect(metin.split("\n")[0]).toBe("Kadıköy / İstanbul hava durumu");
    const istanbulKadikoy = KADIKOY.results.find((r) => r.admin1 === "İstanbul")!;
    const tahminUrl = new URL(String(sahte.mock.calls[1]![0]));
    expect(tahminUrl.searchParams.get("latitude")).toBe(String(istanbulKadikoy.latitude));
    expect(tahminUrl.searchParams.get("forecast_days")).toBe("2");
    expect(tahminUrl.searchParams.get("timezone")).toBe("Europe/Istanbul");
  });

  it("yer bulunamazsa anlaşılır hata döndürür", async () => {
    fetchSahtesi({ "geocoding-api.open-meteo.com": jsonYanit({}) });
    const istemci = await istemciOlustur();

    const { metin, hata } = await aracCagir(istemci, "hava_durumu", { il: "Atlantis" });

    expect(hata).toBe(true);
    expect(metin).toContain('"Atlantis" için Türkiye\'de bir konum bulunamadı');
  });
});

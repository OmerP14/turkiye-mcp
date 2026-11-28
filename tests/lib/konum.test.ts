import { describe, expect, it } from "vitest";
import { konumBul, konumSec, mesafeKm, type GeocodingSonucu } from "../../src/lib/konum.js";
import { fetchSahtesi, fixtureJson, jsonYanit } from "../yardimcilar.js";

// Gerçek Open-Meteo yanıtı: Yalova, Aydın ve İstanbul'daki (Silivri, Kadıköy, Şile) "Kadıköy"ler
const KADIKOY = fixtureJson<{ results: GeocodingSonucu[] }>("open-meteo-geocoding-kadikoy.json").results;

describe("konumSec", () => {
  it("aynı adlı yerler arasından verilen ildekini seçer", () => {
    expect(konumSec(KADIKOY, "Aydın")?.admin1).toBe("Aydın");
    expect(konumSec(KADIKOY, "yalova")?.admin1).toBe("Yalova");
  });

  it("ilçe verilince aynı ildeki köyler yerine ilçenin kendisini seçer", () => {
    // İstanbul'da üç ayrı Kadıköy var; listede ilk sıradaki Silivri'deki köy.
    const secilen = konumSec(KADIKOY, "İstanbul", "kadıköy");
    expect(secilen).toMatchObject({ admin1: "İstanbul", admin2: "Kadıköy", name: "Kadıköy" });
  });

  it("il verilmezse il merkezi/başkent kaydını tercih eder", () => {
    const sonuclar: GeocodingSonucu[] = [
      { name: "Konyaaltı", latitude: 1, longitude: 1, feature_code: "PPLA2", admin1: "Antalya" },
      { name: "Konya", latitude: 2, longitude: 2, feature_code: "PPLA", admin1: "Konya" },
    ];
    expect(konumSec(sonuclar)?.name).toBe("Konya");
  });

  it("eşleşme yoksa undefined döndürür", () => {
    expect(konumSec(KADIKOY, "Hakkari")).toBeUndefined();
    expect(konumSec([])).toBeUndefined();
  });
});

describe("mesafeKm", () => {
  it("aynı nokta için 0 döndürür", () => {
    expect(mesafeKm(37.87, 32.48, 37.87, 32.48)).toBe(0);
  });

  it("Konya ile Ankara arasını yaklaşık 230 km hesaplar", () => {
    expect(mesafeKm(37.8716, 32.4846, 39.9208, 32.8541)).toBeGreaterThan(225);
    expect(mesafeKm(37.8716, 32.4846, 39.9208, 32.8541)).toBeLessThan(235);
  });
});

describe("konumBul", () => {
  it("büyük/küçük harf ve Türkçe karakter farkında aynı konumu önbellekten verir", async () => {
    const sahte = fetchSahtesi({
      "geocoding-api.open-meteo.com": jsonYanit({
        results: [{ name: "Konya", latitude: 37.87, longitude: 32.48, feature_code: "PPLA", admin1: "Konya" }],
      }),
    });

    await konumBul("konya");
    await konumBul("KONYA");

    expect(sahte).toHaveBeenCalledTimes(1);
  });

  it("bulunamayan yer için anlaşılır hata verir", async () => {
    fetchSahtesi({ "geocoding-api.open-meteo.com": jsonYanit({}) });

    await expect(konumBul("Bornova", "Atlantis")).rejects.toThrow(
      '"Atlantis" (Bornova) için Türkiye\'de bir konum bulunamadı',
    );
  });
});

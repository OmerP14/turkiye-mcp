import { describe, expect, it } from "vitest";
import { adlarEsit, adNormallestir, basHarfleriBuyut } from "../../src/lib/metin.js";
import { noktaliTarih, turkiyeBugun, turkiyeSaati } from "../../src/lib/zaman.js";

describe("adNormallestir / adlarEsit", () => {
  it.each([
    ["istanbul", "ISTANBUL"],
    ["İstanbul", "ISTANBUL"],
    ["Istanbul", "ISTANBUL"],
    ["  Kadıköy ", "KADIKOY"],
    ["Muğla", "MUGLA"],
    ["Şanlıurfa", "SANLIURFA"],
    ["çanakkale", "CANAKKALE"],
    ["Afyon   karahisar", "AFYON KARAHISAR"],
  ])("%s -> %s", (girdi, beklenen) => {
    expect(adNormallestir(girdi)).toBe(beklenen);
  });

  it("Türkçe karakter ve büyük/küçük harf farkını yok sayar", () => {
    expect(adlarEsit("MUGLA", "muğla")).toBe(true);
    expect(adlarEsit("İzmir", "izmir")).toBe(true);
    expect(adlarEsit("Konya", "Karaman")).toBe(false);
  });
});

describe("basHarfleriBuyut", () => {
  it.each([
    ["KONYA", "Konya"],
    ["İSTANBUL", "İstanbul"],
    ["ŞANLIURFA", "Şanlıurfa"],
    ["KAHRAMANMARAŞ", "Kahramanmaraş"],
  ])("%s -> %s", (girdi, beklenen) => {
    expect(basHarfleriBuyut(girdi)).toBe(beklenen);
  });
});

describe("zaman yardımcıları", () => {
  it("UTC anı Türkiye saatine (UTC+3) çevirir", () => {
    expect(turkiyeSaati(new Date("2026-11-28T08:04:04Z"))).toBe("2026-11-28 11:04:04");
  });

  it("gece yarısını geçen saatlerde Türkiye tarihini kullanır", () => {
    expect(turkiyeBugun(new Date("2026-11-28T22:30:00Z"))).toBe("2026-11-29");
  });

  it("ISO tarihi noktalı biçime çevirir", () => {
    expect(noktaliTarih("2026-01-05")).toBe("05.01.2026");
  });
});

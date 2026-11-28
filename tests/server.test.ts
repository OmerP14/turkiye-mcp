import { describe, expect, it } from "vitest";
import { istemciOlustur } from "./yardimcilar.js";

describe("MCP sunucusu", () => {
  it("tüm araçları snake_case adlarla ve açıklamalarıyla listeler", async () => {
    const istemci = await istemciOlustur();

    const { tools } = await istemci.listTools();

    expect(tools.map((t) => t.name).sort()).toEqual([
      "doviz_cevir",
      "doviz_kurlari",
      "gezilecek_yerler",
      "hava_durumu",
      "namaz_vakitleri",
      "son_depremler",
    ]);
    for (const arac of tools) {
      expect(arac.name).toMatch(/^[a-z]+(_[a-z]+)*$/);
      expect(arac.description).toContain(" / "); // Türkçe + İngilizce açıklama
      expect(arac.annotations?.readOnlyHint).toBe(true);
    }
  });

  it("sunucu adını ve package.json'daki sürümü bildirir", async () => {
    const istemci = await istemciOlustur();

    expect(istemci.getServerVersion()).toMatchObject({
      name: "turkiye-mcp",
      version: expect.stringMatching(/^\d+\.\d+\.\d+/),
    });
  });

  it("istemciye araçların ne zaman kullanılacağını anlatan talimat verir", async () => {
    const istemci = await istemciOlustur();

    const talimat = istemci.getInstructions();

    expect(talimat).toContain("web araması yerine önce bu araçları kullan");
    expect(talimat).toContain("il/ilçede olduğunu sor");
  });
});

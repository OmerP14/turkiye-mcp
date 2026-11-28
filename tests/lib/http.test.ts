import { describe, expect, it, vi } from "vitest";
import { HttpHatasi, jsonGetir, metinGetir } from "../../src/lib/http.js";
import { fetchSahtesi, fixtureBayt } from "../yardimcilar.js";

const URL_ = "https://ornek.test/veri";
const secenek = { kaynak: "TEST" };

describe("metinGetir", () => {
  it("başarılı yanıtın metnini döndürür ve User-Agent gönderir", async () => {
    const sahte = fetchSahtesi({ "ornek.test": new Response("merhaba") });

    await expect(metinGetir(URL_, secenek)).resolves.toBe("merhaba");

    const istek = sahte.mock.calls[0] as unknown as [string, RequestInit];
    expect((istek[1].headers as Record<string, string>)["User-Agent"]).toMatch(/^turkiye-mcp\//);
  });

  it("windows-1254 kodlamasını doğru çözer", async () => {
    fetchSahtesi({ "ornek.test": new Response(fixtureBayt("kandilli-lst0.txt")) });

    const metin = await metinGetir(URL_, { ...secenek, kodlama: "windows-1254" });

    expect(metin).toContain("TÜRKİYE VE YAKIN ÇEVRESİNDEKİ SON DEPREMLER");
    expect(metin).toContain("İlksel");
  });

  it.each([
    [404, "istenen veriyi bulamadı (HTTP 404)"],
    [429, "çok fazla istek"],
    [503, "şu anda hizmet veremiyor (HTTP 503)"],
    [403, "isteği reddetti (HTTP 403)"],
  ])("HTTP %i durumunda Türkçe hata verir", async (durum, beklenen) => {
    fetchSahtesi({ "ornek.test": () => new Response("", { status: durum }) });

    const hata = await metinGetir(URL_, secenek).catch((e: unknown) => e);

    expect(hata).toBeInstanceOf(HttpHatasi);
    expect((hata as HttpHatasi).message).toContain(`TEST ${beklenen}`);
    expect((hata as HttpHatasi).durumKodu).toBe(durum);
  });

  it("bağlantı hatasını anlaşılır mesaja çevirir", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    await expect(metinGetir(URL_, secenek)).rejects.toThrow("TEST sunucusuna bağlanılamadı");
  });

  it("zaman aşımında anlaşılır mesaj verir", async () => {
    // Sinyal iptal edilene kadar asla yanıt vermeyen sahte sunucu
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, istek: RequestInit) =>
          new Promise((_, reddet) => {
            istek.signal?.addEventListener("abort", () => reddet(istek.signal?.reason));
          }),
      ),
    );

    await expect(metinGetir(URL_, { ...secenek, zamanAsimiMs: 20 })).rejects.toThrow(/yanıt vermedi \(zaman aşımı\)/);
  });
});

describe("jsonGetir", () => {
  it("JSON yanıtı ayrıştırır", async () => {
    fetchSahtesi({ "ornek.test": new Response('{"a":1}') });

    await expect(jsonGetir(URL_, secenek)).resolves.toEqual({ a: 1 });
  });

  it("geçersiz JSON'da anlaşılır hata verir", async () => {
    fetchSahtesi({ "ornek.test": new Response("<html>bakım</html>") });

    await expect(jsonGetir(URL_, secenek)).rejects.toThrow("TEST beklenmeyen biçimde veri döndürdü");
  });
});

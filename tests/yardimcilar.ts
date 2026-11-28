import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { vi } from "vitest";
import { sunucuOlustur } from "../src/server.js";

const FIXTURE_DIZINI = new URL("./fixtures/", import.meta.url);

/** tests/fixtures altındaki bir dosyanın ham baytlarını okur. */
export function fixtureBayt(ad: string): Buffer {
  return readFileSync(new URL(ad, FIXTURE_DIZINI));
}

/** tests/fixtures altındaki bir dosyayı UTF-8 metin olarak okur. */
export function fixtureMetin(ad: string): string {
  return fixtureBayt(ad).toString("utf8");
}

/** tests/fixtures altındaki bir JSON dosyasını okur. */
export function fixtureJson<T = unknown>(ad: string): T {
  return JSON.parse(fixtureMetin(ad)) as T;
}

type SahteYanit = Response | (() => Response | Promise<Response>);

export function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), { status: durum, headers: { "Content-Type": "application/json" } });
}

/**
 * Global fetch'i sahtesiyle değiştirir. URL, verilen anahtarı içeriyorsa ilgili yanıt döner;
 * hiçbir kural eşleşmezse test, gerçek ağa çıkmak yerine hata verir.
 */
export function fetchSahtesi(kurallar: Record<string, SahteYanit>) {
  const sahte = vi.fn(async (girdi: string | URL | Request) => {
    const url = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : girdi.url;
    for (const [parca, yanit] of Object.entries(kurallar)) {
      if (url.includes(parca)) return typeof yanit === "function" ? yanit() : yanit.clone();
    }
    throw new Error(`Testte beklenmeyen ağ isteği: ${url}`);
  });
  vi.stubGlobal("fetch", sahte);
  return sahte;
}

/** Sunucuya bellek içi taşıyıcıyla bağlanan gerçek bir MCP istemcisi oluşturur. */
export async function istemciOlustur(): Promise<Client> {
  const [istemciTasiyici, sunucuTasiyici] = InMemoryTransport.createLinkedPair();
  const sunucu = sunucuOlustur();
  const istemci = new Client({ name: "test-istemcisi", version: "1.0.0" });
  await Promise.all([sunucu.connect(sunucuTasiyici), istemci.connect(istemciTasiyici)]);
  return istemci;
}

/** Bir aracı çağırır ve metin çıktısını döndürür. */
export async function aracCagir(
  istemci: Client,
  ad: string,
  argumanlar: Record<string, unknown> = {},
): Promise<{ metin: string; hata: boolean }> {
  const sonuc = (await istemci.callTool({ name: ad, arguments: argumanlar })) as CallToolResult;
  const ilk = sonuc.content[0];
  return { metin: ilk?.type === "text" ? ilk.text : "", hata: sonuc.isError === true };
}

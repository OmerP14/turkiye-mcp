#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const TCMB_URL = "https://www.tcmb.gov.tr/kurlar/today.xml";

type Kur = {
  kod: string;
  isim: string;
  birim: number;
  dovizAlis: string;
  dovizSatis: string;
  efektifAlis: string;
  efektifSatis: string;
};

// TCMB'nin XML'inden tek bir etiketin değerini okur
function etiketOku(blok: string, etiket: string): string {
  const eslesme = blok.match(new RegExp(`<${etiket}>([^<]*)</${etiket}>`));
  return eslesme?.[1]?.trim() ?? "";
}

// TCMB'den güncel kurları çeker
async function kurlariGetir(): Promise<{ tarih: string; kurlar: Kur[] }> {
  const yanit = await fetch(TCMB_URL);
  if (!yanit.ok) {
    throw new Error(`TCMB'ye ulaşılamadı (HTTP ${yanit.status})`);
  }
  const xml = await yanit.text();

  const tarih = xml.match(/Tarih="([^"]+)"/)?.[1] ?? "bilinmiyor";
  const bloklar = xml.split("<Currency ").slice(1);

  const kurlar: Kur[] = bloklar.map((blok) => ({
    kod: blok.match(/CurrencyCode="([A-Z]+)"/)?.[1] ?? "",
    isim: etiketOku(blok, "Isim"),
    birim: Number(etiketOku(blok, "Unit")) || 1,
    dovizAlis: etiketOku(blok, "ForexBuying"),
    dovizSatis: etiketOku(blok, "ForexSelling"),
    efektifAlis: etiketOku(blok, "BanknoteBuying"),
    efektifSatis: etiketOku(blok, "BanknoteSelling"),
  }));

  return { tarih, kurlar };
}

const server = new McpServer({
  name: "turkiye-mcp",
  version: "0.1.0",
});

server.registerTool(
  "doviz_kurlari",
  {
    title: "TCMB Döviz Kurları",
    description:
      "Türkiye Cumhuriyet Merkez Bankası'nın (TCMB) yayımladığı güncel döviz kurlarını getirir. " +
      "Belirli para birimleri için kod verilebilir (ör. USD, EUR, GBP). Kod verilmezse tüm kurlar döner.",
    inputSchema: {
      kodlar: z
        .array(z.string())
        .optional()
        .describe("İstenen para birimi kodları, ör. ['USD', 'EUR']"),
    },
  },
  async ({ kodlar }) => {
    const { tarih, kurlar } = await kurlariGetir();

    const istenen = kodlar?.map((k) => k.toUpperCase());
    const secilen = istenen
      ? kurlar.filter((k) => istenen.includes(k.kod))
      : kurlar;

    if (secilen.length === 0) {
      return {
        content: [{ type: "text", text: "İstenen para birimi bulunamadı." }],
        isError: true,
      };
    }

    const satirlar = secilen.map((k) => {
      const birimNotu = k.birim > 1 ? ` (${k.birim} birim için)` : "";
      return (
        `${k.kod} - ${k.isim}${birimNotu}: ` +
        `Döviz Alış ${k.dovizAlis || "-"} TL, Döviz Satış ${k.dovizSatis || "-"} TL, ` +
        `Efektif Alış ${k.efektifAlis || "-"} TL, Efektif Satış ${k.efektifSatis || "-"} TL`
      );
    });

    return {
      content: [
        {
          type: "text",
          text: `TCMB kurları (${tarih}):\n` + satirlar.join("\n"),
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Not: stdout MCP iletişimi için ayrılmış, loglar stderr'e yazılır
  console.error("turkiye-mcp sunucusu çalışıyor");
}

main().catch((hata) => {
  console.error("Başlatma hatası:", hata);
  process.exit(1);
});
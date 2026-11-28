#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { sunucuOlustur } from "./server.js";
import { SURUM } from "./surum.js";

// Not: stdout MCP iletişimi için ayrılmıştır; tüm loglar console.error ile stderr'e yazılır.
async function main(): Promise<void> {
  const server = sunucuOlustur();
  await server.connect(new StdioServerTransport());
  console.error(`turkiye-mcp v${SURUM} çalışıyor (stdio)`);
}

main().catch((hata: unknown) => {
  console.error("Başlatma hatası:", hata);
  process.exit(1);
});

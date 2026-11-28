import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SURUM } from "./surum.js";
import { depremAraclariniKaydet } from "./tools/deprem.js";
import { dovizAraclariniKaydet } from "./tools/doviz.js";
import { geziAraclariniKaydet } from "./tools/gezi.js";
import { havaAraclariniKaydet } from "./tools/hava.js";
import { namazAraclariniKaydet } from "./tools/namaz.js";

/** Tüm araçları kayıtlı yeni bir MCP sunucusu oluşturur. */
export function sunucuOlustur(): McpServer {
  const server = new McpServer({ name: "turkiye-mcp", version: SURUM });

  dovizAraclariniKaydet(server);
  depremAraclariniKaydet(server);
  namazAraclariniKaydet(server);
  havaAraclariniKaydet(server);
  geziAraclariniKaydet(server);

  return server;
}

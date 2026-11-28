import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SURUM } from "./surum.js";
import { dovizAraclariniKaydet } from "./tools/doviz.js";

/** Tüm araçları kayıtlı yeni bir MCP sunucusu oluşturur. */
export function sunucuOlustur(): McpServer {
  const server = new McpServer({ name: "turkiye-mcp", version: SURUM });

  dovizAraclariniKaydet(server);

  return server;
}

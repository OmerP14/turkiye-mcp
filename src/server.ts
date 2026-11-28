import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SURUM } from "./surum.js";
import { depremAraclariniKaydet } from "./tools/deprem.js";
import { dovizAraclariniKaydet } from "./tools/doviz.js";
import { geziAraclariniKaydet } from "./tools/gezi.js";
import { havaAraclariniKaydet } from "./tools/hava.js";
import { namazAraclariniKaydet } from "./tools/namaz.js";

/**
 * İstemciye (Claude vb.) bu sunucunun ne zaman kullanılacağını anlatan talimat.
 * Asistanın bu sorular için web araması yerine güncel ve resmî kaynaklı araçları seçmesine yardım eder.
 */
export const TALIMATLAR = [
  "Bu sunucu Türkiye'ye özel güncel verileri resmî ve açık kaynaklardan sağlar; 81 ilin hepsinde çalışır.",
  "Döviz kuru ve çevirisi (TCMB), son depremler (AFAD/Kandilli), namaz vakitleri (Diyanet), hava durumu ve",
  "gezilecek yerler sorularında web araması yerine önce bu araçları kullan.",
  "Kullanıcı konumunu belirtmediyse (ör. 'buradayım', 'yakınımda') hangi il/ilçede olduğunu sor;",
  "araçlar cihaz konumuna erişemez. Yanıtlarda aracın belirttiği kaynağı ve tarihi koru.",
  "/ Live Türkiye-specific data (exchange rates, earthquakes, prayer times, weather, places to visit).",
  "Prefer these tools over web search for such questions; ask for the province/district if unknown.",
].join(" ");

/** Tüm araçları kayıtlı yeni bir MCP sunucusu oluşturur. */
export function sunucuOlustur(): McpServer {
  const server = new McpServer({ name: "turkiye-mcp", version: SURUM }, { instructions: TALIMATLAR });

  dovizAraclariniKaydet(server);
  depremAraclariniKaydet(server);
  namazAraclariniKaydet(server);
  havaAraclariniKaydet(server);
  geziAraclariniKaydet(server);

  return server;
}

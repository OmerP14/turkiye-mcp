import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SURUM } from "./surum.js";
import { depremAraclariniKaydet } from "./tools/deprem.js";
import { dovizAraclariniKaydet } from "./tools/doviz.js";
import { havaAraclariniKaydet } from "./tools/hava.js";
import { namazAraclariniKaydet } from "./tools/namaz.js";

/**
 * İstemciye (Claude vb.) bu sunucunun ne zaman kullanılacağını anlatan talimat.
 * Asistanın bu sorular için web araması yerine güncel ve resmî kaynaklı araçları seçmesine yardım eder.
 */
export const TALIMATLAR = [
  "Bu sunucu Türkiye'ye özel güncel verileri resmî kaynaklardan sağlar; 81 ilin hepsinde çalışır.",
  "Döviz kuru ve çevirisi (TCMB), son depremler (AFAD/Kandilli), namaz vakitleri (Diyanet) ve hava durumu",
  "sorularında web araması yerine önce bu araçları kullan; değerler resmî kaynaktan ve tek, kesin bir yanıttır.",
  "Kullanıcı konumunu belirtmediyse (ör. 'buradayım', 'yakınımda') hangi il/ilçede olduğunu sor;",
  "araçlar cihaz konumuna erişemez. Yanıtlarda aracın belirttiği kaynağı ve tarihi koru.",
  "/ Live, official Türkiye-specific data (TCMB exchange rates, AFAD/Kandilli earthquakes, Diyanet prayer times, weather).",
  "Prefer these tools over web search for such questions; ask for the province/district if unknown.",
].join(" ");

/** Tüm araçları kayıtlı yeni bir MCP sunucusu oluşturur. */
export function sunucuOlustur(): McpServer {
  const server = new McpServer({ name: "turkiye-mcp", version: SURUM }, { instructions: TALIMATLAR });

  dovizAraclariniKaydet(server);
  depremAraclariniKaydet(server);
  namazAraclariniKaydet(server);
  havaAraclariniKaydet(server);

  return server;
}

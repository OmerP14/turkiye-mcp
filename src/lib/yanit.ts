import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** Başarılı bir araç yanıtı oluşturur. */
export function metinYaniti(metin: string): CallToolResult {
  return { content: [{ type: "text", text: metin }] };
}

/** Kullanıcıya gösterilecek bir hata yanıtı oluşturur. */
export function hataYaniti(hataVeyaMesaj: unknown): CallToolResult {
  const mesaj =
    typeof hataVeyaMesaj === "string"
      ? hataVeyaMesaj
      : hataVeyaMesaj instanceof Error
        ? hataVeyaMesaj.message
        : "Bilinmeyen bir hata oluştu.";
  return { content: [{ type: "text", text: mesaj }], isError: true };
}

/**
 * Araç işleyicisini sarar: beklenmeyen hatalar sunucuyu çökertmek yerine
 * anlaşılır bir hata yanıtına dönüştürülür ve stderr'e loglanır.
 */
export function guvenliIsleyici<A>(
  aracAdi: string,
  isleyici: (argumanlar: A) => Promise<CallToolResult>,
): (argumanlar: A) => Promise<CallToolResult> {
  return async (argumanlar) => {
    try {
      return await isleyici(argumanlar);
    } catch (hata) {
      console.error(`[${aracAdi}] hata:`, hata);
      return hataYaniti(hata);
    }
  };
}

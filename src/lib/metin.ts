const TURKCE_HARFLER: Record<string, string> = {
  Ç: "C",
  Ğ: "G",
  İ: "I",
  Ö: "O",
  Ş: "S",
  Ü: "U",
  Â: "A",
  Î: "I",
  Û: "U",
};

/**
 * Yer adlarını karşılaştırmak için normalleştirir:
 * "istanbul", "İSTANBUL", "Istanbul" -> "ISTANBUL"; "Kadıköy" -> "KADIKOY".
 */
export function adNormallestir(ad: string): string {
  return ad
    .trim()
    .toLocaleUpperCase("tr-TR")
    .replace(/[ÇĞİÖŞÜÂÎÛ]/g, (harf) => TURKCE_HARFLER[harf] ?? harf)
    .replace(/\s+/g, " ");
}

/** "KONYA" -> "Konya", "AFYONKARAHİSAR" -> "Afyonkarahisar", "ŞANLIURFA" -> "Şanlıurfa" */
export function basHarfleriBuyut(ad: string): string {
  return ad
    .toLocaleLowerCase("tr-TR")
    .replace(/(^|[\s(/-])(\p{L})/gu, (_, ayrac: string, harf: string) => ayrac + harf.toLocaleUpperCase("tr-TR"));
}

/** İki yer adı, Türkçe karakter ve büyük/küçük harf farkı gözetmeksizin aynı mı? */
export function adlarEsit(a: string, b: string): boolean {
  return adNormallestir(a) === adNormallestir(b);
}

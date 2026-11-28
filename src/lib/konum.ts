import { jsonGetir } from "./http.js";
import { adlarEsit, adNormallestir } from "./metin.js";
import { Onbellek } from "./onbellek.js";

/** Open-Meteo geocoding (GeoNames tabanlı, ücretsiz, anahtarsız). */
export const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";

export type Konum = { ad: string; il: string | null; enlem: number; boylam: number };

export type GeocodingSonucu = {
  name: string;
  latitude: number;
  longitude: number;
  feature_code?: string;
  /** İl */
  admin1?: string;
  /** İlçe */
  admin2?: string;
};

/**
 * Geocoding sonuçlarından en uygun Türkiye konumunu seçer.
 * - İl verilmişse yalnızca o ildeki sonuçlar değerlendirilir.
 * - İlçe verilmişse önce ilçenin kendisi (adı ve bağlı olduğu ilçe aynı olan kayıt) seçilir. Böylece
 *   İstanbul'da birden fazla "Kadıköy" varken Silivri'deki köy yerine Kadıköy ilçesi bulunur.
 * - Aksi hâlde il merkezi/başkent (PPLA, PPLC), sonra diğer idari merkezler tercih edilir.
 */
export function konumSec(sonuclar: GeocodingSonucu[], il?: string, ilce?: string): GeocodingSonucu | undefined {
  const adaylar = il ? sonuclar.filter((s) => s.admin1 && adlarEsit(s.admin1, il)) : sonuclar;
  const ilceKendisi = ilce
    ? adaylar.filter((s) => s.admin2 && adlarEsit(s.admin2, ilce) && adlarEsit(s.name, ilce))
    : [];
  return (
    ilceKendisi.find((s) => s.feature_code?.startsWith("PPLA")) ??
    ilceKendisi[0] ??
    adaylar.find((s) => s.feature_code === "PPLC" || s.feature_code === "PPLA") ??
    adaylar.find((s) => s.feature_code?.startsWith("PPLA")) ??
    adaylar[0]
  );
}

const konumOnbellegi = new Onbellek<Konum>(24 * 60 * 60 * 1000);

/** İl (ve isteğe bağlı ilçe) adını koordinata çevirir. Aynı ada sahip yerler arasından verilen ildekini seçer. */
export function konumBul(il: string, ilce?: string): Promise<Konum> {
  const aranan = ilce ?? il;
  // "konya" ile "Konya" aynı kayıttır; önbellek anahtarı normalleştirilir.
  return konumOnbellegi.al(`${adNormallestir(il)}|${adNormallestir(ilce ?? "")}`, async () => {
    // Aynı adı taşıyan çok sayıda köy olabildiğinden geniş bir liste istenir (ör. 53 ayrı "Kadıköy").
    const parametreler = new URLSearchParams({ name: aranan, count: "100", language: "tr", countryCode: "TR" });
    const veri = await jsonGetir<{ results?: GeocodingSonucu[] }>(`${GEOCODING_URL}?${parametreler}`, {
      kaynak: "Open-Meteo (konum)",
    });
    const secilen = konumSec(veri.results ?? [], ilce ? il : undefined, ilce);
    if (!secilen) {
      const ne = ilce ? `"${ilce}" (${il})` : `"${il}"`;
      throw new Error(`${ne} için Türkiye'de bir konum bulunamadı. Yer adını kontrol edin.`);
    }
    return { ad: secilen.name, il: secilen.admin1 ?? null, enlem: secilen.latitude, boylam: secilen.longitude };
  });
}

/** İki nokta arasındaki kuş uçuşu mesafe (km, haversine formülü). */
export function mesafeKm(enlem1: number, boylam1: number, enlem2: number, boylam2: number): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dEnlem = rad(enlem2 - enlem1);
  const dBoylam = rad(boylam2 - boylam1);
  const a = Math.sin(dEnlem / 2) ** 2 + Math.cos(rad(enlem1)) * Math.cos(rad(enlem2)) * Math.sin(dBoylam / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

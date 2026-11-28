import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { jsonGetir } from "../lib/http.js";
import { adlarEsit } from "../lib/metin.js";
import { Onbellek } from "../lib/onbellek.js";
import { guvenliIsleyici, metinYaniti } from "../lib/yanit.js";
import { noktaliTarih } from "../lib/zaman.js";

export const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
export const TAHMIN_URL = "https://api.open-meteo.com/v1/forecast";

/** WMO hava durumu kodlarının Türkçe karşılıkları. */
export const HAVA_KODLARI: Record<number, string> = {
  0: "Açık",
  1: "Çoğunlukla açık",
  2: "Parçalı bulutlu",
  3: "Kapalı",
  45: "Sisli",
  48: "Kırağılı sis",
  51: "Hafif çisenti",
  53: "Çisenti",
  55: "Yoğun çisenti",
  56: "Hafif dondurucu çisenti",
  57: "Dondurucu çisenti",
  61: "Hafif yağmurlu",
  63: "Yağmurlu",
  65: "Şiddetli yağmurlu",
  66: "Hafif dondurucu yağmur",
  67: "Dondurucu yağmur",
  71: "Hafif kar yağışlı",
  73: "Kar yağışlı",
  75: "Yoğun kar yağışlı",
  77: "Kar taneli",
  80: "Hafif sağanak",
  81: "Sağanak yağışlı",
  82: "Şiddetli sağanak",
  85: "Hafif kar sağanağı",
  86: "Yoğun kar sağanağı",
  95: "Gök gürültülü fırtına",
  96: "Hafif dolulu gök gürültülü fırtına",
  99: "Şiddetli dolulu gök gürültülü fırtına",
};

export function havaKoduAciklama(kod: number): string {
  return HAVA_KODLARI[kod] ?? `Bilinmeyen (${kod})`;
}

export type Konum = { ad: string; il: string | null; enlem: number; boylam: number };

type GeocodingSonucu = {
  name: string;
  latitude: number;
  longitude: number;
  feature_code?: string;
  admin1?: string;
};

/**
 * Geocoding sonuçlarından en uygun Türkiye konumunu seçer.
 * İl verilmişse o ildeki sonuç; değilse il merkezi/başkent (PPLA, PPLC) tercih edilir.
 */
export function konumSec(sonuclar: GeocodingSonucu[], il?: string): GeocodingSonucu | undefined {
  const adaylar = il ? sonuclar.filter((s) => s.admin1 && adlarEsit(s.admin1, il)) : sonuclar;
  return (
    adaylar.find((s) => s.feature_code === "PPLC" || s.feature_code === "PPLA") ??
    adaylar.find((s) => s.feature_code?.startsWith("PPLA")) ??
    adaylar[0]
  );
}

const konumOnbellegi = new Onbellek<Konum>(24 * 60 * 60 * 1000);

async function konumBul(il: string, ilce?: string): Promise<Konum> {
  const aranan = ilce ?? il;
  return konumOnbellegi.al(`${il}|${ilce ?? ""}`, async () => {
    const parametreler = new URLSearchParams({ name: aranan, count: "20", language: "tr", countryCode: "TR" });
    const veri = await jsonGetir<{ results?: GeocodingSonucu[] }>(`${GEOCODING_URL}?${parametreler}`, {
      kaynak: "Open-Meteo (konum)",
    });
    const secilen = konumSec(veri.results ?? [], ilce ? il : undefined);
    if (!secilen) {
      const ne = ilce ? `"${ilce}" (${il})` : `"${il}"`;
      throw new Error(`${ne} için Türkiye'de bir konum bulunamadı. Yer adını kontrol edin.`);
    }
    return { ad: secilen.name, il: secilen.admin1 ?? null, enlem: secilen.latitude, boylam: secilen.longitude };
  });
}

export type TahminYaniti = {
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: (number | null)[];
    precipitation_sum: number[];
  };
};

async function tahminGetir(konum: Konum, gun: number): Promise<TahminYaniti> {
  const parametreler = new URLSearchParams({
    latitude: String(konum.enlem),
    longitude: String(konum.boylam),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum",
    timezone: "Europe/Istanbul",
    forecast_days: String(gun),
  });
  return jsonGetir<TahminYaniti>(`${TAHMIN_URL}?${parametreler}`, { kaynak: "Open-Meteo" });
}

const yuvarla = (d: number) => Math.round(d);

export function havaBicimlendir(konum: Konum, t: TahminYaniti): string {
  if (!t?.current || !t?.daily?.time) throw new Error("Open-Meteo verisi beklenen biçimde değil.");
  const c = t.current;
  const yer = konum.il && !adlarEsit(konum.il, konum.ad) ? `${konum.ad} / ${konum.il}` : konum.ad;

  const satirlar = [
    `${yer} hava durumu`,
    `Şu an (${c.time.replace("T", " ")}): ${havaKoduAciklama(c.weather_code)}, ${yuvarla(c.temperature_2m)}°C ` +
      `(hissedilen ${yuvarla(c.apparent_temperature)}°C), nem %${c.relative_humidity_2m}, ` +
      `rüzgâr ${yuvarla(c.wind_speed_10m)} km/sa, yağış ${c.precipitation} mm`,
    "",
    "Günlük tahmin:",
  ];

  const d = t.daily;
  d.time.forEach((tarih, i) => {
    const olasilik = d.precipitation_probability_max[i];
    satirlar.push(
      `${noktaliTarih(tarih)}: ${havaKoduAciklama(d.weather_code[i]!)}, ` +
        `${yuvarla(d.temperature_2m_min[i]!)}°C / ${yuvarla(d.temperature_2m_max[i]!)}°C, ` +
        `yağış olasılığı ${olasilik === null || olasilik === undefined ? "-" : `%${olasilik}`}, ` +
        `toplam yağış ${d.precipitation_sum[i]} mm`,
    );
  });

  satirlar.push("", "Kaynak: Open-Meteo.com (CC BY 4.0)");
  return satirlar.join("\n");
}

export function havaAraclariniKaydet(server: McpServer): void {
  server.registerTool(
    "hava_durumu",
    {
      title: "Hava Durumu",
      description:
        "Türkiye'deki bir il veya ilçe için anlık hava durumu ve günlük tahmin (sıcaklık, yağış, rüzgâr) getirir. " +
        "/ Current weather and daily forecast for a Turkish province or district (Open-Meteo).",
      inputSchema: {
        il: z.string().min(2).describe("İl adı, ör. 'İzmir' / Province"),
        ilce: z.string().optional().describe("İlçe adı, ör. 'Bornova' / District"),
        gun: z.number().int().min(1).max(7).default(3).describe("Kaç günlük tahmin (1-7) / Forecast days"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    guvenliIsleyici("hava_durumu", async ({ il, ilce, gun }) => {
      const konum = await konumBul(il.trim(), ilce?.trim() || undefined);
      return metinYaniti(havaBicimlendir(konum, await tahminGetir(konum, gun)));
    }),
  );
}

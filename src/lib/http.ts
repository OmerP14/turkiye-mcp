import { SURUM } from "../surum.js";

/**
 * Kamu servislerine kendini tanıtan, iletişim adresi içeren bir User-Agent göndermek iyi bir uygulamadır
 * (bazı servisler, ör. Wikimedia, bunu zorunlu tutar).
 */
export const KULLANICI_AJANI = `turkiye-mcp/${SURUM} (+https://github.com/OmerP14/turkiye-mcp)`;

/** Varsayılan istek zaman aşımı (milisaniye). */
export const VARSAYILAN_ZAMAN_ASIMI_MS = 10_000;

export type IstekSecenekleri = {
  /** Hata mesajlarında görünecek kaynak adı, ör. "TCMB". */
  kaynak: string;
  /** İsteğin en fazla ne kadar süreceği (ms). */
  zamanAsimiMs?: number;
  /** Ek HTTP başlıkları. */
  basliklar?: Record<string, string>;
  /** Yanıtın karakter kodlaması (varsayılan UTF-8), ör. "windows-1254". */
  kodlama?: string;
};

/** Dış bir veri kaynağına yapılan istek başarısız olduğunda fırlatılır. */
export class HttpHatasi extends Error {
  constructor(
    message: string,
    public readonly durumKodu?: number,
  ) {
    super(message);
    this.name = "HttpHatasi";
  }
}

async function istekGonder(url: string, secenekler: IstekSecenekleri): Promise<Response> {
  const { kaynak, zamanAsimiMs = VARSAYILAN_ZAMAN_ASIMI_MS, basliklar } = secenekler;

  let yanit: Response;
  try {
    yanit = await fetch(url, {
      signal: AbortSignal.timeout(zamanAsimiMs),
      headers: { "User-Agent": KULLANICI_AJANI, ...basliklar },
    });
  } catch (hata) {
    if (hata instanceof Error && (hata.name === "TimeoutError" || hata.name === "AbortError")) {
      throw new HttpHatasi(
        `${kaynak} ${Math.round(zamanAsimiMs / 1000)} saniye içinde yanıt vermedi (zaman aşımı). Lütfen biraz sonra tekrar deneyin.`,
      );
    }
    throw new HttpHatasi(
      `${kaynak} sunucusuna bağlanılamadı. İnternet bağlantınızı kontrol edin veya biraz sonra tekrar deneyin.`,
    );
  }

  if (!yanit.ok) {
    throw new HttpHatasi(durumMesaji(kaynak, yanit.status), yanit.status);
  }
  return yanit;
}

/** HTTP durum kodunu kullanıcıya gösterilecek Türkçe bir mesaja çevirir. */
function durumMesaji(kaynak: string, durum: number): string {
  const ek = `(HTTP ${durum})`;
  if (durum === 404) {
    return `${kaynak} istenen veriyi bulamadı ${ek}.`;
  }
  if (durum === 429) {
    return `${kaynak} çok fazla istek nedeniyle yanıt vermedi ${ek}. Biraz bekleyip tekrar deneyin.`;
  }
  if (durum >= 500) {
    return `${kaynak} şu anda hizmet veremiyor ${ek}. Biraz sonra tekrar deneyin.`;
  }
  return `${kaynak} isteği reddetti ${ek}.`;
}

/** URL'den metin (HTML, XML vb.) indirir. */
export async function metinGetir(url: string, secenekler: IstekSecenekleri): Promise<string> {
  const yanit = await istekGonder(url, secenekler);
  if (!secenekler.kodlama) return yanit.text();
  return new TextDecoder(secenekler.kodlama).decode(await yanit.arrayBuffer());
}

/** URL'den JSON indirip ayrıştırır. */
export async function jsonGetir<T = unknown>(url: string, secenekler: IstekSecenekleri): Promise<T> {
  const yanit = await istekGonder(url, secenekler);
  try {
    return (await yanit.json()) as T;
  } catch {
    throw new HttpHatasi(`${secenekler.kaynak} beklenmeyen biçimde veri döndürdü (geçersiz JSON).`);
  }
}

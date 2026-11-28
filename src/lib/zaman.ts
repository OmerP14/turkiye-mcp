const ISTANBUL = "Europe/Istanbul";

// "sv-SE" yerel ayarı tarihleri "YYYY-AA-GG SS:DD:ss" biçiminde verir.
const tarihSaatBicimi = new Intl.DateTimeFormat("sv-SE", {
  timeZone: ISTANBUL,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Verilen anı Türkiye saatiyle "YYYY-AA-GG SS:DD:ss" olarak biçimlendirir. */
export function turkiyeSaati(an: Date): string {
  return tarihSaatBicimi.format(an);
}

/** Türkiye saatine göre bugünün tarihini "YYYY-AA-GG" olarak döndürür. */
export function turkiyeBugun(simdi: Date = new Date()): string {
  return turkiyeSaati(simdi).slice(0, 10);
}

/** "YYYY-AA-GG" -> "GG.AA.YYYY" */
export function noktaliTarih(isoTarih: string): string {
  const [yil, ay, gun] = isoTarih.split("-");
  return `${gun}.${ay}.${yil}`;
}

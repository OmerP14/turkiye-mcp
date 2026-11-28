type Kayit<T> = { deger: Promise<T>; bitis: number };

const tumOnbellekler = new Set<{ temizle(): void }>();

/** Tüm önbellekleri boşaltır (testlerde her testin temiz başlaması için). */
export function tumOnbellekleriTemizle(): void {
  for (const onbellek of tumOnbellekler) onbellek.temizle();
}

/**
 * Basit, süreli bellek içi önbellek. Aynı veriyi kısa sürede tekrar tekrar
 * indirmemek ve veri kaynaklarını gereksiz yere yormamak için kullanılır.
 * Başarısız istekler önbelleğe alınmaz.
 */
export class Onbellek<T> {
  private readonly kayitlar = new Map<string, Kayit<T>>();

  constructor(private readonly sureMs: number) {
    tumOnbellekler.add(this);
  }

  al(anahtar: string, uret: () => Promise<T>): Promise<T> {
    const simdi = Date.now();
    const mevcut = this.kayitlar.get(anahtar);
    if (mevcut && mevcut.bitis > simdi) return mevcut.deger;

    const deger = uret();
    const kayit: Kayit<T> = { deger, bitis: simdi + this.sureMs };
    this.kayitlar.set(anahtar, kayit);
    deger.catch(() => {
      if (this.kayitlar.get(anahtar) === kayit) this.kayitlar.delete(anahtar);
    });
    return deger;
  }

  temizle(): void {
    this.kayitlar.clear();
  }
}

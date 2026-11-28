type Kayit<T> = { deger: Promise<T>; bitis: number };

/**
 * Basit, süreli bellek içi önbellek. Aynı veriyi kısa sürede tekrar tekrar
 * indirmemek ve veri kaynaklarını gereksiz yere yormamak için kullanılır.
 * Başarısız istekler önbelleğe alınmaz.
 */
export class Onbellek<T> {
  private readonly kayitlar = new Map<string, Kayit<T>>();

  constructor(private readonly sureMs: number) {}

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

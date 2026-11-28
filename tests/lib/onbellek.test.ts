import { describe, expect, it, vi } from "vitest";
import { Onbellek, tumOnbellekleriTemizle } from "../../src/lib/onbellek.js";

describe("Onbellek", () => {
  it("süre dolana kadar aynı değeri tekrar üretmez", async () => {
    vi.useFakeTimers();
    const onbellek = new Onbellek<number>(1000);
    const uret = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    expect(await onbellek.al("a", uret)).toBe(1);
    expect(await onbellek.al("a", uret)).toBe(1);
    expect(uret).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1001);
    expect(await onbellek.al("a", uret)).toBe(2);
    expect(uret).toHaveBeenCalledTimes(2);
  });

  it("farklı anahtarları ayrı tutar", async () => {
    const onbellek = new Onbellek<string>(1000);

    expect(await onbellek.al("a", async () => "A")).toBe("A");
    expect(await onbellek.al("b", async () => "B")).toBe("B");
  });

  it("başarısız sonuçları önbelleğe almaz", async () => {
    const onbellek = new Onbellek<number>(60_000);
    const uret = vi.fn().mockRejectedValueOnce(new Error("ağ hatası")).mockResolvedValueOnce(42);

    await expect(onbellek.al("a", uret)).rejects.toThrow("ağ hatası");
    await expect(onbellek.al("a", uret)).resolves.toBe(42);
  });

  it("tumOnbellekleriTemizle tüm önbellekleri boşaltır", async () => {
    const onbellek = new Onbellek<number>(60_000);
    const uret = vi.fn().mockResolvedValue(1);

    await onbellek.al("a", uret);
    tumOnbellekleriTemizle();
    await onbellek.al("a", uret);

    expect(uret).toHaveBeenCalledTimes(2);
  });
});

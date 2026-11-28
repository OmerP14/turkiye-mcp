import { afterEach, beforeEach, vi } from "vitest";
import { tumOnbellekleriTemizle } from "../src/lib/onbellek.js";

beforeEach(() => {
  tumOnbellekleriTemizle();
  // Testler loglarla kirlenmesin; araçlar hataları console.error ile yazar.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

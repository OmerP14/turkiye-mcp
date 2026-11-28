import { createRequire } from "node:module";

// Sürüm numarası tek bir yerde (package.json) tutulur.
const require = createRequire(import.meta.url);
const paket = require("../package.json") as { version: string };

export const SURUM: string = paket.version;

# Contributing to turkiye-mcp

Thanks for your interest! Bug reports, new data sources and new tools are all welcome.
_Türkçe özet aşağıda: [Türkçe](#türkçe)._

## Getting started

```bash
git clone https://github.com/OmerP14/turkiye-mcp.git
cd turkiye-mcp
npm install
npm run build
npm test
```

Requires Node.js 22 or newer. Try your changes interactively with `npm run build && npm run inspector`.

## Ground rules

1. **No API keys, no paid services.** Every data source must be free and public. Check that the source works and that its terms allow this use before you open a PR.
2. **stdout belongs to MCP.** Never use `console.log`. Log with `console.error` only. ESLint enforces this.
3. **Naming.** Tool names and parameters are Turkish and `snake_case` (e.g. `son_depremler`, `min_buyukluk`). Descriptions are Turkish, followed by `/` and a short English summary.
4. **Friendly errors.** Use the helpers in `src/lib/http.ts`. They add timeouts and turn network failures into clear Turkish messages. Wrap handlers with `guvenliIsleyici` so that errors never crash the server.
5. **Tests must not hit the network.** Mock `fetch` with `fetchSahtesi` and use fixtures.
6. **Whole Türkiye.** A tool should work for all 81 provinces. Avoid sources that only cover one city.

## Shared helpers (`src/lib/`)

| File          | Use it for                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `http.ts`     | `metinGetir` / `jsonGetir`: timeouts, Turkish error messages, `User-Agent`, non-UTF-8 pages           |
| `konum.ts`    | `konumBul(il, ilce?)`: province/district name → coordinates (handles same-named villages); `mesafeKm` |
| `onbellek.ts` | `Onbellek`: in-memory cache with expiry; failed requests are not cached                               |
| `metin.ts`    | `adlarEsit` / `adNormallestir`: compare place names ignoring case and Turkish characters              |
| `zaman.ts`    | Dates and times in Türkiye time                                                                       |
| `yanit.ts`    | `metinYaniti`, `hataYaniti`, `guvenliIsleyici` for tool results                                       |

## Adding a new tool

1. **Create `src/tools/<name>.ts`** and split it into small, exported, testable parts:
   - a **pure parser** (e.g. `xyzAyristir(raw)`) that turns the raw response into typed data,
   - a **fetch function** that uses `metinGetir` / `jsonGetir` (and `Onbellek` for caching if the data changes rarely),
   - a **formatter** that produces the text the assistant will read,
   - an **`xyzAraclariniKaydet(server)`** function that calls `server.registerTool(...)` with a zod `inputSchema` and `annotations: { readOnlyHint: true, openWorldHint: true }`.
2. **Register it** in `src/server.ts`.
3. **Add a fixture** to `tests/fixtures/`: a real response from the source, trimmed to a few records.
4. **Write tests** in `tests/tools/<name>.test.ts`:
   - parser tests against the fixture, including edge cases (empty fields, odd formats),
   - at least one end-to-end test through `istemciOlustur()` + `aracCagir()`,
   - an error case (e.g. HTTP 503) that checks the user-facing message.
5. **Update the docs**: the README's tool table, data sources table and roadmap (both the English and Turkish sections), the list of topics in `TALIMATLAR` (`src/server.ts`), and `CHANGELOG.md`.

Look at `src/tools/doviz.ts` and `tests/tools/doviz.test.ts` for a compact example, or `src/tools/gezi.ts` for a tool with a primary and a fallback source.

## Before you open a pull request

```bash
npm run lint
npm run format:check   # or: npm run format
npm run typecheck
npm test
npm run build
```

CI runs the same checks on Node 22 and 24 (Ubuntu) and on Node 24 (Windows).

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org):
`feat: ...`, `fix: ...`, `test: ...`, `docs: ...`, `refactor: ...`, `chore: ...`, `ci: ...`.
Commit messages may be in Turkish or English.

## Reporting bugs

Please include the tool name, the arguments you used, the full response, and your MCP client (Claude Desktop, Cursor, etc.).
If a data source has changed its format, a sample of the new response is very helpful.

---

## Türkçe

Katkın için teşekkürler! Kısaca:

- **Kurulum:** `npm install`, `npm run build`, `npm test`. Node.js 22+ gerekir. Denemek için `npm run inspector`.
- **Kurallar:**
  - API anahtarı isteyen ya da ücretli kaynak kullanma.
  - `console.log` kullanma, yalnızca `console.error` kullan (stdout MCP'ye ayrılmış).
  - Araç ve parametre adları Türkçe ve `snake_case` olsun.
  - Açıklamalar Türkçe olsun, ardından `/` ve kısa bir İngilizce özet gelsin.
- **Yeni araç eklemek için:**
  1. `src/tools/<ad>.ts` dosyasını oluştur. İçinde ayrıştırıcı, veri çekme, biçimlendirme ve kayıt fonksiyonları olsun.
  2. Aracı `src/server.ts` dosyasına kaydet.
  3. `tests/fixtures/` klasörüne gerçek ama küçültülmüş bir örnek yanıt koy.
  4. Testleri yaz. Testler ağa çıkmamalı; `fetchSahtesi` kullan.
  5. README'yi (İngilizce ve Türkçe bölümler), `src/server.ts` içindeki `TALIMATLAR` metnini ve `CHANGELOG.md` dosyasını güncelle.
- **Ortak yardımcılar** (`src/lib/`): HTTP (`metinGetir`/`jsonGetir`), konum bulma (`konumBul`), önbellek (`Onbellek`), Türkçe ad karşılaştırma (`adlarEsit`). Tekerleği yeniden icat etme.
- **Kapsam:** Araçlar 81 ilin hepsinde çalışmalı; tek şehre özel kaynaklardan kaçın.
- **PR açmadan önce:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`.
- **Commit mesajları:** Conventional Commits biçiminde (`feat:`, `fix:`, `docs:` ...), Türkçe veya İngilizce olabilir.

# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/).

## 0.2.0 - 2026-11-28

### Added

- `gezilecek_yerler` tool: places to visit around any province or district (museums, historic sites, places of worship, nature), ranked by how well known they are, with Wikipedia and map links. Data comes from Wikidata, with Wikipedia geosearch as a fallback.
  - Covers hot springs, valleys, fairy chimneys and underground cities too, so places such as Pamukkale, Ihlara Valley and Derinkuyu are found.
  - Keeps the list varied: in `hepsi` mode, at most a quarter of the results (minimum 2) share the same type, so a town's small mosques don't crowd out everything else.
- Server instructions that tell MCP clients when to prefer these tools over web search, and to ask for the province/district when the user's location is unknown.
- Troubleshooting section in the README (Microsoft Store version of Claude Desktop, fully quitting the app, absolute path to Node.js).

### Fixed

- Geocoding now picks the district itself when several places share a name. For example, `il: İstanbul, ilce: Kadıköy` returned a village in Silivri, so `hava_durumu` showed the wrong place's weather.
- Location lookups are cached case- and diacritic-insensitively (`konya` and `KONYA` share one cache entry).
- TCMB requests get a 15-second timeout (the service occasionally takes close to 10 seconds).

### Changed

- The on-duty pharmacy tool was removed from the roadmap: no free, reliable, nationwide source exists. Public transport (nearest stops and lines) was added to the roadmap instead.
- The User-Agent header now includes the project URL, as required by the Wikimedia User-Agent policy.

## 0.1.0 - 2026-11-28

### Added

- `doviz_kurlari` and `doviz_cevir`: official TCMB exchange rates and currency conversion (TRY included).
- `son_depremler`: recent earthquakes from AFAD, with Kandilli Observatory as a fallback.
- `namaz_vakitleri`: Diyanet prayer times by province/district, with Aladhan (Diyanet method) as a fallback.
- `hava_durumu`: current weather and forecast from Open-Meteo.
- Shared HTTP helper with timeouts and clear Turkish error messages, in-memory caching, tests with mocked network calls, CI on Linux and Windows.

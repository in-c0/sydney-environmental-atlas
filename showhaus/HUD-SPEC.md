# SHOWHAUS homepage — map + data HUD (2026-12-02)

Ji's brief (verbatim, 2026-12-02): "랜딩 = 풀스크린 맵 + 데이터 애널리틱스 HUD. 첫 화면은 주소/링크 검색 하나. 아무 건물 탭 → 즉시 HUD(소음 ANEF·도로, 일조 10초 일출~일몰, 최근 거래가, 임대 중위가, 통근 isochrone, 침수/산불/용도지역, 학군). 렌즈 토글: Fits my life / Quiet / Sunny / Hidden potential. Walk·Furnish·매도 제안서는 다음 단계 CTA. My Hunt(로그인 없이 저장·비교)." Agent Studio v1 = Listing Winner only.

## Ambition (be-ambitious)
- Goal beyond the goal: a renter or buyer never signs for a home without knowing how loud, how sunny and how risky it is — and the agent selling it wants that page in the vendor's hands.
- Altitude: (1) every Sydney building answers in one tap; (2) My Hunt turns answers into a decision (side-by-side, best value lit); (3) Listing Winner turns the same facts into the agent's listing pitch, so agents bring the vendors and buyers to SHOWHAUS.
- Depth: raw government layers (Planning Portal, ANEF 2039 via relay, DoE shapefiles, BOCSAR unit counts, bond unit records), not summaries; mid-winter 9–3 sun = the NSW Apartment Design Guide test, not "sunny"; every estimate labelled EST; outside judge = `scripts/showhaus-hud-judge.mjs` recounting tile numbers from the same map features at three viewports.
- Range: acoustic engineer (line-source attenuation, energy sum), surveyor (register point → footprint → north face probe), agent (the proposal that wins a listing).

## Acts
1. **Search** — one box over the map ("Paste an address or a listing link"), cue "…or tap any building". Lens dock already live (lenses are the Discover).
2. **Tap** — camera settles, the footprint lights amber, HUD tiles assemble one by one: Noise · Sun today (10 s sunrise→sunset sweep drives the map light and shadows) · Rent & sales · On foot (5/10/15 min streets drawn on the map) · Flood·fire·zoning · School zones · Recorded crime.
3. **Decide** — Save to My Hunt (compare up to four, best value lit), Walk it, Furnish, Sell it (Listing Winner).

## Data
| Tile | Source | Kind |
|---|---|---|
| Aircraft | Sydney Airport ANEF 2039 (Randwick GIS via AuRelay) + NSW Planning airport maps — answered per point only, contours never sent | counted |
| Road noise | OSM road class → reference LAeq at 10 m, −3 dB/doubling, energy sum (lib/hud-core.js) | est. |
| Sun | NOAA position + OSM building heights, ground probe 3 m outside the north face | est. |
| Rent | NSW Fair Trading bond unit records, median/IQR by postcode × beds, n<10 suppressed | counted |
| Sales | NSW Valuer General PSI — **not connected** (Cloudflare challenge; commercial licence) | unknown |
| On foot | Dijkstra over OSM streets from the map tiles, 80 m/min | est. |
| Hazards/zoning/canopy | NSW Planning Portal point queries | counted |
| Schools | DoE 2026 intake zones (data/schools-syd.json) | counted |
| Crime | BOCSAR suburb counts, 12 months vs 2 years earlier (data/crime-suburb.json) | counted |
| Transit isochrone | TfNSW GTFS — collector ready, needs TFNSW_API_KEY on an AU connection | pending |

## Lenses
Fits my life (postcode median vs budget × beds) · Quiet (55/60 dB road-noise footprint) · Sunny (shadow sweep) · Hidden potential (NSW zoning raster + ≤ 2-storey buildings).

## Failure list
Short input → "keep typing"; listing link without street (realestate.com.au) → asks for the street; tap on ground → point HUD; address point in a front yard → nearest footprint; few mapped neighbours → sun line says real sun is likely less and the pitch drops the ADG claim; ANEF relay down → "could not check", never "outside"; n<10 bonds → suppressed; overlapping requests → sequence guard.

## Collectors
`node scripts/collect/run.mjs [schools crime rents gtfs psi listings]` — PC first, progress to the CVF Bus when `CVF_DIR` is set and to `.cache/collect/status.json`.

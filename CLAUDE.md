# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Personal finance dashboard: a local Python pipeline parses bank statement PDFs, normalizes and
categorizes transactions, and syncs only the normalized data (never the PDF or its raw text) to
Supabase, which a React frontend reads directly (protected by Row Level Security).

The original spec — architecture, exact DB schema, folder layout — lives in
[prompt-claude-code.md](prompt-claude-code.md). Read it before making structural changes; where it
differs from this file, this file wins (known differences: the Tkinter app replaces the folder
watcher — see Architecture; "gasto por comercio" replaced "tendencia de saldo" — see "Removed, then
reintroduced: filtering by `cuenta`" under Frontend).

Long decision histories that no longer change day-to-day live in `docs/decisiones/` (so far:
[parsers.md](docs/decisiones/parsers.md), the bank-parser lessons); this file keeps the rules in force.

## Non-negotiable constraints

- PDFs and their raw text never leave the laptop — only normalized transactions sync to the cloud.
- Everything must fit in free tiers (Supabase free, Cloudflare Pages free, Cloudflare Access free). Budget: $0.
- Monetary amounts are `Decimal`/`numeric`, never `float`.
- Account numbers are masked to the last 4 digits before any data leaves the laptop.
- Every transaction must be auditable back to its exact source line (PDF page + masked raw text).
- Re-importing the same PDF must never duplicate transactions (idempotent upsert).
- No hardcoded Supabase credentials — environment variables only (`.env`, gitignored).
- No custom auth — Supabase Auth only.

**Known, accepted deviation (user's explicit decision, 2026-09-26)**: the "account numbers masked to
the last 4 digits" rule is only enforced for `cuentas.ultimos_4_digitos`. The original spec also
asked the Transformer to mask account numbers inside the audit text ("texto crudo de esa línea, ya
enmascarado"), but that was never implemented: `descripcion` and `linea_cruda` reach Supabase exactly
as the PDF prints them — e.g. Banamex checking SPEI blocks can carry a CLABE or destination account
number. A code review surfaced this and the user chose to leave it as is (not masking going forward,
not backfilling). Don't "fix" it silently: masking changes `linea_cruda`, which is part of the
upsert key, so re-syncing would duplicate every affected row unless stale rows are also deleted
(see "Stale rows" under Sincronizador) — it has to be a deliberate, coordinated change.

## Architecture

**Ordena tu Lana moved to its own repo (2026-11-15, Mario: "separar también los repositorios de github")**: the customer
product now lives in the PRIVATE repo `ordena-tu-lana/ordenatulana` (GitHub org `ordena-tu-lana`, clean history). Its workflows
(deploy-producto, funciones-producto, correos-producto, verificar-instancia-clientes, the `migrate-producto` job and the customer half
of mantener-activo) were REMOVED from this repo, and the `PRODUCTO_*` secrets deleted here: this repo can no longer touch the customer
instance. The producto-edition code still in `frontend/` (landing, Mercado Pago, Administración, `VITE_EDICION`) is now dead weight
here and can be removed. From now on the two codebases diverge: a fix wanted in both (incl. `supabase/migrations/`) is copied by hand.
Sections below about the producto edition, phases 1–3 and its workflows describe history; the live version is in the new repo's CLAUDE.md.

**Two editions, one codebase (2026-10-11, user's decision — plan de suscripciones)**: the personal
dashboard (this file's subject) and **FinanzasPersonales**, the paid product for customers, are built
from the same `frontend/` and the same `supabase/migrations/`, but deployed to **separate** Supabase
and Cloudflare Pages projects (the customer instance has no Cloudflare Access). `VITE_EDICION=producto`
(`src/lib/edicion.ts`, tested) hides QQQ/TQQQ + Macro (Yahoo data can't be resold), Shophunters and the
Wiki, and — until customers can connect their email (Gmail, phase 2) — the "Por correo" side of "Gastos recientes" (`FuncionPersonal` `"correo"`, 2026-10-13, user's request: the tab shows only "Por estado de cuenta", no selector, no correo matches/inheritance, and the notices aren't fetched; remove `"correo"` from `SOLO_PERSONAL` to bring it back), and names the app "Ordena tu Lana" (brand renamed 2026-10-11 with the domain ordenatulana.com, user's decision; "FinanzasPersonales" survives only in code comments and the `PRODUCTO_*` secret names); unset = personal, exactly as before. `deploy-producto.yml`
builds that edition (without `functions/`) to the Pages project `ordenatulana` (created by the workflow itself, `continue-on-error`; it replaced `finanzaspersonales` on 2026-10-11, user's request, so names don't cross), and
`db-migrate.yml`'s `migrate-producto` job applies the migrations there; both skip with a notice until
the `PRODUCTO_*` secrets exist (README, "Instancia de clientes"). The plan doc (tiers MXN 0/29/59,
Mercado Pago, phases) lives outside the repo; the desktop app keeps syncing only the personal instance.

**Brand identity, producto edition (2026-10-20, user's request "ajusta el sitio a esta nueva imagen corporativa"; brand manual v2 in the project files, `marca/`)**:
`components/Marca.tsx` (`SimboloMarca`, `LogoMarca`: the O + three cards symbol, halo = page background, and the two-line wordmark) replaces
the old blue "$" square in the landing header/footer, the dashboard header and the full-screen login (personal edition keeps its plain text title).
Colors: `--marca` is the UI accent (buttons, links, active tab, chips, borders) and `--series-1` stays the CHART blue; in personal `--marca` =
`--series-1`, in producto `:root[data-edicion="producto"]` sets #1073EE (#3D8FF2 dark), ink #020D21 text, Inter for everything and League Spartan
(`.titular-marca`) for the wordmark and the landing h1. Fonts are self-hosted (`@fontsource-variable/inter`, `@fontsource/league-spartan`, imported
in `main.tsx`). `vite.config.ts`'s `marcaProducto` plugin adds `data-edicion`, title, description, Open Graph tags (image
`https://ordenatulana.com/marca/compartir.png`), apple-touch-icon and manifest to `index.html` only when `VITE_EDICION=producto`. Brand images live in
`frontend/public/marca/` (favicon, 180/192/512 icons, 1200×630 share image, two email logos); emails (`supabase/correos/base.html`, `correosCobro.ts`)
load the logo from `https://ordenatulana.com/marca/…`, so it only shows once production is published. New UI code: accent = `var(--marca)`, never
`--series-1` (that one is for data).
**Dark by default (2026-10-21, user's request)**: the producto edition opens in dark mode unless the visitor chose otherwise
(`lib/tema.ts` `temaDeInicio`, mirrored in `index.html`'s pre-paint script, which also sets the `theme-color` meta); the toggle is
`BotonTema` (dashboard header + icon-only in the landing header), saved in `localStorage["tema"]`. Personal edition still follows the system.
**Phones (2026-10-26, user's request "optimiza la experiencia para dispositivos móviles" without changing desktop)**: audited every
screen at 390/360 px with mocked Supabase; desktop screenshots at 1280 px were compared pixel by pixel before/after (identical). Rules:
mobile-only tweaks use base classes + `sm:` to restore the desktop value (e.g. `py-2 sm:py-1`); `index.css` sets inputs/selects to 16 px
below 640 px (iPhone Safari zooms in on smaller fields) and bigger checkboxes on `pointer: coarse`. The dashboard header puts its actions
in their own full-width row on phones (theme icon-only, "Salir", h-9 targets); the tab row hides its scrollbar (`.sin-barra`) and scrolls the
active tab into view. `TarjetaFlotante` only closes on a WIDTH resize (iOS fires resize when the keyboard/toolbar appears). Effects must
not return a call's value: recent Chromium's `window.scrollTo` returns a Promise, and `useEffect(() => window.scrollTo(0, 0))` blanked
the Términos/Privacidad pages ("destroy is not a function").

**Home page with categories, personal edition (2026-11-08, Mario: "evolucionar el dashboard financiero a un dashboard
personal")**: after login `App` shows `Inicio.tsx` ("Mi dashboard", one card per `ESPACIOS` entry in `lib/espacios.ts`):
Finanzas (= the whole existing `Dashboard`) and one card per espacio (a manifest without `cargar` shows under
"Próximamente"). The "Pendientes" placeholder was replaced by the Tareas espacio on 2026-12-04. No router: the hash picks the espacio (`espacioDeHash`: `#finanzas`, `#viajes`,
`#tareas`; `#wiki-…` counts as finanzas; anything else = inicio), so Back works. `Dashboard` gets `onIrAInicio`
(header "← Inicio", title "Finanzas", also on its loading/error screens) and, when leaving the Wiki, rewrites the hash to
`#finanzas` instead of clearing it. Once opened, the Dashboard stays mounted (`hidden`) while on the home page, so
tab/filters/data survive. Producto edition unchanged (straight to `Dashboard`, no `onIrAInicio`). Tested in
`espacios.test.ts`; checked in the browser with a mocked Supabase (desktop, 375 px, dark/light).

**Each espacio is a separate app in Supabase (2026-11-08, Mario: "dentro de supabase vivirán varias aplicaciones
dependiendo de la categoría del dashboard personal")**: Finanzas stays in `public` with `supabase/migrations/` (applied to
BOTH instances). Every other espacio gets its own Postgres schema named like the espacio and its own folder
`supabase/espacios/<espacio>/migraciones/AAAAMMDDHHMMSS_nombre.sql`, applied ONLY to the personal instance by
`supabase/espacios/aplicar.sh` (step "Migraciones de espacios" of `db-migrate.yml`'s personal job; `migrate-producto` never
sees them, so nothing reaches Ordena tu Lana). The script uses the Management API SQL endpoint, records applied files in
`control_espacios.migraciones` (not exposed), runs each new file in one transaction with its record (write migrations
WITHOUT begin/commit), then adds the espacio schemas to PostgREST's `db_schema` (GET/PATCH `/v1/projects/{ref}/postgrest`,
never removing existing ones). Frontend: `supabase.schema("<espacio>").from(...)`; code per espacio in `lib/<espacio>.ts` +
`components/<Espacio>.tsx` (lazy in `App`). Rules for espacio tables: explicit `grant` to authenticated/service_role, RLS on,
policies `user_id = (select auth.uid())`, FK to `auth.users on delete cascade`; personal data like health uses `auth.uid()`,
NOT `usuario_efectivo()` (guests of the shared access don't see it). Checked: `aplicar.sh` dry-run against a fake curl/jq.
**Salud (first espacio, 2026-11-08)**: Oura ring data read on the laptop with `oura.exe` (open_health, built in the private
repo `romezamario/oura`; local folder `C:\Users\le_po\Downloads\OURA`). Schema `salud`: `resumen_diario (user_id, fecha,
fuente, datos jsonb)` (flexible until real data shapes the dashboards), `oura_anillos`, `oura_sincronizaciones` (`oura_eventos`, a mirror of every decoded event, was DROPPED on
2026-11-14 by `20261114160000_quitar_oura_eventos.sql`: ~31k rows/day nobody read, would fill the 500 MB free plan shared
with Finanzas; events stay only in the laptop's oura.db — never upload raw events again, compute on the laptop into
`resumen_diario`). Uploader: `colector/subir_oura.py` in that repo
(`resumen_diario.datos` = `{noche, deuda_sueno, actividad, hr_horas}` per day, from `oura.exe dashboard` /api/summary +
/api/hourly-hr; days without real data are not uploaded).
**Salud charts (2026-11-09, Mario: "desarrolla todas las gráficas")**: everything in `src/espacios/salud/` — `salud.ts`
(read + pure functions, tested in `salud.test.ts`), `GraficasSalud.tsx` (drawing), `Vista.tsx` (`MarcoEspacio` page).
Today cards (vs. mean of the 7 previous days with data), hypnogram (stage codes 1 deep, 2 light, 3 REM, 4 awake, as in
open_health; cells spread evenly start→end), night HR/HRV (`series_t`), sleep calendar (own grid with `semanasDelMes`, color by
efficiency; NOT `CalendarioMensual`, which is money/meta-diaria specific), and with a 7/30/90 selector: stacked phases + 8 h goal
+ cumulative debt, HRV/RHR with a normal band (mean ± 1 sd of the previous 30 days, ≥ 3 nights), temperature deviation vs. that
baseline, sleep schedule (range bars, minutes since 18:00), activity (steps, active kcal), HR by hour + day×hour heatmap
(last 14 days), Salud × Finanzas scatter (hours slept vs. `gastos_correo` sum per day). Stage palette validated with the
dataviz script (light+dark): deep `--series-1`, light `--series-3`, REM `--series-4`, awake `--text-muted`; never
pink next to green (fails CVD in dark). Every chart has an explicit empty state. Checked in the in-app browser against a
local harness with mocked Supabase (real data: 1 night; synthetic 30 days): renders, no horizontal overflow at 390 px.
Screenshots could not be captured (pane did not render while hidden).
**Salud additions (2026-11-09)**: (1) Night HR min / HRV max (`extremoNoche`): searched on the median of each reading with
its neighbors (window 3 ≈ 15 min; at the edges the less extreme of the two) so a single sensor artifact never becomes the
extreme; drawn as `ReferenceDot` + dashed `ReferenceLine` with a direct label, and in the header with the night average.
(2) Ring battery: migration `20261109150000_bateria_anillo.sql` adds `bateria_pct`, `bateria_leida_en`, `cargando` to
`oura_anillos` and `oura_sincronizaciones` (+ `origen` 'laptop'|'navegador'; "Última subida" counts only 'laptop'). The
uploader reads it with `oura.exe info` after each hourly sync (Windows scheduled task "Oura - lectura cada hora" in the oura
repo); the old Bluefy test inserted 'navegador' rows (still shown as "desde el navegador" if they are the latest). `TarjetaBateria`: last %, "hace X", charging, warning badge
with text (< 20% `#fab219` + dark text — no shared warning token and a subproject must not edit index.css; < 10%
`--status-critical`), drawn as a battery icon that empties with the level (green / yellow / red, bolt when charging; replaced the 48 h line on 2026-11-13, Mario: "déjala como una batería que se va vaciando"). (3) The Bluefy (Web Bluetooth) proof of concept — `anilloBle.ts`, `LeerAnillo.tsx` and its collapsible section — was removed on 2026-11-13 (Mario: "quita esta sección" / "quita también el código"); it lives in git history (commit before 2026-11-13 20:47 UTC) if it is ever wanted back.

**Salud indicators (2026-11-13, Mario approved the whole proposal: "Todos")**: the collector (oura repo, `colector/oura_local.py`)
now adds per day `periodos` (every sleep period ending that day; `noche` = the LONGEST — before, a nap could overwrite the main
night), `temp_horas` (hourly median skin temp from `temp_event`, 30–38.5 °C only) and `apagones` (ring off/no battery, from
`time_sync` gaps), shows a Windows toast below 25% and 10% battery and re-enables SpO2/daytime HR when `feature_modes.json` says
they're off. Front: pure functions in `espacios/salud/indicadores.ts` (tested), drawing in `IndicadoresSalud.tsx`, shared
formatters in `formatoSalud.ts`: "Recuperación de hoy" (own traffic light: HRV/RHR/temp/breath vs. mean of the previous 30 days,
≥ 3 nights, + sleep vs. 8 h; NOT Oura's Readiness), sleep blocks/naps of the chosen day, awakenings/latency/WASO in the hypnogram,
SpO2 and breathing trends, schedule consistency, 24 h skin temperature vs. your hourly normal, calendar marks "🔋 apagado" /
"sin datos". Battery "baja" is now < 25%. `real_steps` stays OFF: this oura.exe doesn't use those events for steps yet.
**Twin nights (2026-11-14, Mario: "ahora no carga esto")**: oura.exe often reports one sleep as two overlapping windows and only
one carries HRV/RHR/temp; the collector picked the longer (vitals-less) one and "Recuperación de hoy" vanished. Fixed in the
collector (oura repo, `_sin_duplicados`; see its CLAUDE.md — since 2026-11-14 the laptop pulls new collector versions from that
repo's `main` by itself). Front: `nocheSinSenales` makes the empty state say the last night has no signals instead of "faltan noches".
**Daytime stress (2026-11-13, Mario: "¿Puedes hacer cálculos de estrés?")**: the collector adds per day `estres_ventanas` (15-min
windows with ≥ 30 quality-1 beats of `green_ibi_quality_event`: median HR, RMSSD of consecutive beats changing ≤ 20%, mean MET,
motion seconds). `estresDiurno` (indicadores.ts) drops windows inside any sleep period, skips moving ones (MET ≥ 1.6; no MET →
motion ≥ 600 s), and scores the rest against YOUR daytime-at-rest normal (median of the 14 days up to that day, ≥ 30 windows;
sd floors 4 bpm / 0.15 ln ms): score = mean of z(HR) and −z(ln RMSSD); ≥ 0.75 estrés, ≤ −0.75 recuperación. `EstresDelDia`
draws minutes per state, the day's bars (orange stress / blue recovery / muted normal) and a 7-day split. Own calculation, not
Oura's Daytime stress; thresholds are a first guess to tune with Mario's feedback.
**Salud tabs (2026-11-13, Mario: "el dashboard se está haciendo muy grande… clasificaciones de indicadores por pestaña")**: `Vista.tsx`
shows a `Segmentado` (horizontal scroll on phones) with Hoy (recuperación, today cards, battery) · Noche (sleep calendar → that
night's hypnogram, blocks, night HR/HRV) · Sueño (phases per night + debt, schedule/consistency) · Corazón y estrés (daytime stress,
HRV/RHR trends, HR by hour) · Temperatura y respiración (temp vs. baseline, 24 h temp, SpO2, breathing) · Actividad. The 7/30/90
selector only shows on trend tabs; the chosen tab is kept in `sessionStorage["salud:pestana"]`. New Salud panels go in one of these tabs.
**Semana, Relaciones, Viajes and the collector notice (2026-11-14, Mario approved: aviso "solo si el colector está desactualizado",
colector que se actualiza solo, resumen semanal, relaciones, vista de viaje)**: three more tabs (Hoy · **Semana** · Noche · … ·
Actividad · **Relaciones** · **Viajes**), no 7/30/90 selector on them. Pure logic + tests: `colector.ts`, `semanal.ts`,
`relaciones.ts`, `viajes.ts` (`semanal.test.ts`); drawing in `SemanaViajesRelaciones.tsx`. Migration
`20261114170000_version_colector_y_viajes.sql`: `oura_sincronizaciones` gets `version_colector`, `colector_commit`,
`colector_al_dia`, `actualizacion_error`, `utc_offset_min` (sent by the oura repo's collector v2, which now updates itself from
`main` via `colector/actualizar_colector.py`), and table `salud.viajes (lugar, desde, hasta null = ongoing, utc_offset_min)`.
(1) `AvisoColector` above the tabs ONLY when the last laptop upload has `version_colector` < `VERSION_COLECTOR_ESPERADA`
(colector.ts; null = v1) or `colector_al_dia = false` — never for hours without data. **Bump `VERSION_COLECTOR_ESPERADA` together
with `VERSION_COLECTOR` in the oura repo when a panel needs a new collector field.** (2) Semana: Monday–Sunday, default = the week
ending today on Sundays, else last week (‹ › to browse); per-day averages of sleep, bedtime, HRV, RHR, recuperación score,
daytime stress % (stress minutes / judged resting minutes, days with ≥ 2 h judged) vs. the previous week, ≥ 3 days each;
"igual" below `UMBRAL_CAMBIO` (15 min, 30 min, 3 ms, 2 lpm, 5 pts, 5 pts); bedtime is never graded. Hoy shows "Ver resumen"
on Sundays and Mondays. (3) Relaciones: 4 scatters (stress day D → sleep/HRV of the night ending D+1, bedtime → HRV, sleep →
next-day stress) with Pearson r, a dashed least-squares line and a sentence comparing the top vs. bottom half of x ON THE TREND
LINE (median split with many 0% ties gave a sentence with the opposite sign of r); ≥ 5 pairs, "pocos días" under 14; optional
"Quitar días de viaje". (4) Viajes: manual trips + days the laptop was in a zone ≠ CDMX (UTC−6, `UTC_OFFSET_CASA`) offered as
"¿Fue un viaje?"; per trip a before (14 days) / during / after (3 days) table and a sleep-bars + HRV-line chart with the trip
shaded. Bedtimes used to come in the laptop's CURRENT zone (older nights shifted after a zone change); fixed by the audit below. Checked in Playwright with mocked Supabase (1280 light / 390 dark, no overflow, marking a trip).

**Salud audit fixes (2026-11-14/15, Mario: "implementa todas las mejoras")**: (A2) every day carries `utcOffset` (`datos.utc_offset_min`,
sent by collector v3, which also re-dates nights/hours with the zone the laptop had at that moment — oura repo `zonas.py`), and
`horaDe(unix, offset)` / `horaDecimal` (formatoSalud.ts, tested) print unix times in THAT zone, not the browser's (hypnogram, night HR/HRV,
sleep blocks and their 18:00 band, stress chart); no offset = browser zone. `VERSION_COLECTOR_ESPERADA` ≥ 3 (4 since the exercise sessions). (M1/M2) `obtenerDiasSalud`
pages with `obtenerTodasLasPaginas` (no more 1,000-row cap): the last `DIAS_COMPLETOS` = 120 days full from `resumen_diario`, older ones
from the view `salud.resumen_ligero` (`20261115120000_resumen_ligero.sql`, `security_invoker`, drops `noche.stages`/`series_t`, marked
`ligero`); opening an old night fetches its full row (`obtenerDiaCompleto`, "Cargando el detalle…"); if the view is missing it falls back
to the full table. (M7) `ventanasDespierto` only checks sleep periods of the same and adjacent days, and `EstresDelDia` receives the
Vista's memoized `estres` instead of recomputing it. (A4) "Última subida" also shows on phones, with ⚠ after 6 h (`HORAS_SUBIDA_VIEJA`;
still no banner for hours without data). (B1/B3) battery = only the latest laptop reading (`obtenerBateria` → one row; `origen` 'navegador'
gone from the UI). (B4) `siestasDelDia` removed. (M9) the manifest is `soloDueno`. (M4) `supabase/tests/correr.sh` also applies
`supabase/espacios/*/migraciones/*.sql` and runs `aislamiento_salud.sql` (another user and anon see nothing in `salud.*`, incl. the view).

**Exercise sessions (2026-11-15, Mario: "¿puedes detectar cuando hago ejercicio?")**: the oura collector v4
(`oura_local.sesiones_ejercicio`) adds per day `ejercicio`: sessions of ≥ 10 min with MET ≥ 3 (gaps ≤ 3 min joined), each with
`inicio`/`fin` unix, `hora` + `utc_offset_min` of THAT moment, duration, MET avg/max, moderate (3–6) and vigorous (≥ 6) minutes,
`intensidad`, `kcal` and, when the ring got ≥ 20 good beats, `lpm_mediana`/`lpm_max` (p95). Own heuristic, not Oura's model: it
doesn't know the sport and a brisk 10-min walk counts. Front: `ejercicio.ts` (tested, `ejercicio.test.ts`) + `EjercicioSalud.tsx`,
first panel of the Actividad tab (7/30/90): sessions, total time, minutes/week vs. the WHO 150 (vigorous ×2), active kcal,
stacked moderate (`--series-1`) / vigorous (`--series-2`) minutes per day and the session list (times shown in each session's own
zone). `VERSION_COLECTOR_ESPERADA` = 4. A new collector version uploads the whole history once (oura repo, `subida_completa.json`).
Checked in Playwright with synthetic sessions (1100 light / 390 dark, no overflow).
**Exercise by day + activity type (2026-11-17, Mario: "muéstrame la actividad agrupada por día y permite que agregue alguna descripción
como caminata, correr, nadar… después se clasifiquen automáticamente y yo solo confirme")**: the session list is now one row per local day
(the `fecha` the collector gave it; "Ver sesiones" expands). Table `salud.ejercicio_etiquetas` (`20261117040000_ejercicio_etiquetas.sql`:
`inicio`/`fin` unix + `fecha`, `tipo` free text `^[a-z_]{2,30}$`, `estado` sugerida|confirmada, `origen` dashboard|colector, `confianza`;
unique `(user_id, inicio)`, RLS own rows, in `aislamiento_salud.sql`). A label matches a session by `inicio` or, if the collector moved it,
by ≥ 50 % overlap (`etiquetaDeSesion`); saving deletes the stale row. Unconfirmed sessions show a SUGGESTION computed in the browser
(`sugerirTipo`, ejercicio.ts, tested), never saved until confirmed: rules (`MET_CORRER` 6, or FC ≥ 135 with MET ≥ 4.5 → correr, else
caminata) until there are `MINIMO_EJEMPLOS` = 3 confirmed sessions in the loaded history, then the majority of the 3 nearest confirmed ones
(MET/1.5, lpm/15). A collector-written `estado = 'sugerida'` row (not written yet) is shown as the suggestion. Types `TIPOS_ACTIVIDAD`
incl. `no_ejercicio`, which removes the session from the summary tiles and chart (`sinDescartadas`). Per day: "Confirmar las N
sugerencias" and "Todo el día como…"; per session: "Sí, <tipo>" / "Otra…". No collector change. Checked in Playwright with mocked Supabase (390 dark).

**Entreno vs. caminata (2026-11-19, validated with Mario's real data: a ~30-min run on Nov 11 morning, lots of walking Nov 12/14)**:
collector v5 joins pauses ≤ 10 min (the run had a 4-min pause and came out split; walks came out in 6–8 pieces) and sends
`clase` "entreno" | "actividad" per session (≥ 10 vigorous minutes that are ≥ 30 % of the active ones). `esEntreno` (ejercicio.ts,
same rule as fallback for older rows) feeds `sugerirTipo` (entreno → correr) and `resumenEjercicio(dias, etiquetas)`.entrenos: a
confirmed type wins (caminata/no_ejercicio = not entreno). The first tile is "Entrenos" with "+ N de caminata o actividad";
walks still count toward the WHO minutes. `VERSION_COLECTOR_ESPERADA` = 5. (2026-11-19, Mario: idea 3 "puntuaciones propias de sueño, recuperación y actividad")**: `puntuaciones.ts`
(tested, `puntuaciones.test.ts`) computes in the browser, no collector change: `puntuacionSueno` (duration vs `META_SUENO_MIN` 480 30%,
efficiency 15%, deep vs 90 min 12.5%, REM vs 100 min 12.5% — minutes = in-bed × pct —, latency `sol_min` 7.5%, WASO 7.5%, bedtime vs
YOUR median of the previous 14 nights 15%) and `puntuacionActividad` (steps vs `META_PASOS` 8,000 30%, active kcal vs your 30-day median
20%, days with `ejercicio` in 7 days 25%, moderate + 2×vigorous minutes in 7 days vs 150 25%; exercise parts only when the collector
sends `ejercicio`). `recuperacion` (indicadores.ts) now weights HRV .25, RHR .20, sleep score .15, temp .12, sleep balance (7-night
average vs 8 h) .12, breathing .08, yesterday's active kcal vs 14-day median .08 (replaced the old "slept vs 8 h" factor; still needs
a vital sign). Missing components drop out and their weight is redistributed; levels ≥ 70 / 50–69 / < 50. The weights/rules shown in
"¿Cómo se calculan?" are `FORMULA_SUENO`/`FORMULA_ACTIVIDAD`/`FORMULA_RECUPERACION`: change them together with the code. UI:
`PuntuacionesSalud.tsx` (Hoy tab, replaced `TarjetaRecuperacion`; 30-day line chart series-1/2/3 with a dashed 70). Labels from kcal-based
exercise ignore `ejercicio_etiquetas` (a `no_ejercicio` session still counts). Checked in Playwright with mocked Supabase (1280 light / 390 dark).

**Weekly report in the Semana tab (2026-11-19, Mario: "reporte semanal automático cada lunes", then "no quiero el reporte a
gmail, lo quiero directo en el dashboard")**: a weekly email (GitHub Actions + Gmail SMTP) shipped in faf16df and was REMOVED the same
day at his request — don't bring email back. `reporteSemanal.ts` (pure, tested in `reporteSemanal.test.ts`) = `armarReporte(dias,
estres, etiquetas, lunes)`: the Semana comparison (`resumenSemanal`; its `formato`/`diferencia` live in `semanal.ts`) + steps and active
kcal per day (`UMBRAL_REPORTE` 1000 / 50) + the week's exercise totals (sessions, OMS minutes = moderate + 2×vigorous vs 150, with
`sinDescartadas`, thresholds 20 min / 1 session), and `frasesReporte` (exercise vs goal, nights with data). `ResumenSemanal`
(SemanaViajesRelaciones.tsx) draws it: mejoró/empeoró lists, those sentences, and the table grouped Sueño · Recuperación · Estrés ·
Actividad · Ejercicio; it loads `ejercicio_etiquetas` itself (failure = every session counts). Computed on open; "Hoy" still offers
"Ver resumen" on Sundays and Mondays.

**Salud "Colector" tab (2026-11-19, Mario: panel with the laptop collector's health)**: last tab of Salud. Since oura collector v6
EVERY hourly run (also failed ones) inserts an `oura_sincronizaciones` row with `resultado` ok|sin_anillo|conexion_cortada|error,
`codigo`, `mensaje`, `eventos_nuevos`, `ultimo_evento_unix`, `duracion_s` (migration `20261119030000_bitacora_colector.sql`; old rows
have `resultado` null = ok), and each day of `resumen_diario` carries `eventos_horas` (24 event counts per local hour).
`obtenerUltimaSubida` now counts only good runs (`resultado` null or ok). Logic in `lecturas.ts` (tested, `lecturas.test.ts`):
status (bien < 2 h since the last good reading, atrasado < 6 h, sin_lecturas; the sentence says whether the laptop didn't run at all,
can't find the ring, Bluetooth cut, or the collector errors with its message), recent failures grouped when consecutive and equal,
a 7-day day×hour grid of runs (best result per hour, in the laptop's zone; dashed = laptop didn't run) and a 14-day day×hour grid of
ring data (puesto = events + skin temp, quitado = events without skin temp, apagado = ≥ 30 min of an apagón, dashed = no events =
gap, pendiente = after `ultimo_evento_unix`, sin_info = day uploaded by a pre-v6 collector) with gaps ≥ 2 h listed.
Drawing in `PanelColector.tsx` (+ battery card). `VERSION_COLECTOR_ESPERADA` = 6. Checked in Playwright with mocked Supabase
(1200 light / 390 dark, no overflow).

**SpO2 on the Gen3 (2026-12-15, Mario: "el dato de SpO2 sigue sin aparecer")**: the ring was measuring it all along, but
oura.exe's summary only reads the Gen4 event, so `noche.spo2_mean` came empty for ring nights (app-history nights had it). Oura collector
v7 computes it from `spo2_event` (+ `spo2_min`, p5); `VERSION_COLECTOR_ESPERADA` = 7. No front change: Temperatura y respiración
already draws `noche.spo2_mean`.
**Oura app history (2026-11-19, Mario: "la data para el 4 está en la carpeta de dataoura")**: the oura repo's
`colector/importar_oura_app.py` turns the Oura app's CSV export (2025-01-31 → 2026-11-08, before the ring was read by
Bluetooth) into `resumen_diario` rows with **`fuente = 'oura_app'`**, same `datos` shape as the collector plus
`datos.oura_app` (Oura's own sleep/readiness scores, day stress, resilience, VO2 max, cardiovascular age). `obtenerDiasSalud`/`obtenerDiaCompleto` read both `FUENTES_SALUD` ordered by (fecha, fuente) and `unirFuentes` merges
a date's two rows field by field, the ring (`'oura'`) winning (empty lists don't override); `DiaSalud.origen` =
anillo|app|ambos. Trend selector adds "1 año" and "Todo" plus a muted "Historial desde … · app de Oura hasta …" line
(`textoHistorial`). Workouts from the app carry `tipo`/`tipo_oura`/`origen 'oura_app'`: `diasConEjercicio` shows them as
confirmed ("registrada en la app de Oura", a saved label still wins) and `ejemplosConfirmados` uses them (except "otro") to
train the suggestions. `conZonasDeLaApp` (colector.ts) adds the app days' zones so old trips show as "¿Fue un viaje?". No
migration: same table, new fuente value. Tests in `salud.test.ts`, `ejercicio.test.ts`, `semanal.test.ts`.
**Oura's own scores drawn (2026-11-19, Mario: "sí guarda los puntajes en el dashboard")**: Hoy tab, panel "Puntajes de la app de Oura"
(only when some day has `ouraApp`), `PuntajesOuraApp.tsx` + `puntajesOura.ts` (tested): own 3 meses/1 año/Todo selector counted back from the
last app day; average sleep/readiness/activity score, last VO2 máx. and cardiovascular age with their change; weekly averages line chart
(series-1/2/3, dashed 70); Oura day-stress days per month stacked (recuperado series-1 / normal muted / estresante series-2); weekly VO2 máx. and
cardiovascular-age step lines. Kept apart from our own `puntuaciones.ts` scores on purpose (different models).

**Installable app, personal edition (2026-11-28, Mario: "transformar la página en una aplicación movil … con la función de
agregar a inicio de pantalla")**: `vite.config.ts`'s `appPersonal` plugin adds (only when NOT producto) the manifest
`public/app/manifest.webmanifest` ("Mi dashboard", standalone, start_url `/`), icons in `public/app/` (blue bars on `--series-1`;
`icono.svg` is the source, also copied to `public/favicon.svg`; PNGs 180 apple-touch / 192 / 512 / 512 maskable rendered from it with
Playwright), `apple-mobile-web-app-*` metas (status bar `default`; the viewport meta has `viewport-fit=cover` so `env(safe-area-inset-bottom)` is real — without it it was 0 and Salud's bottom tab bar sat on the iPhone home indicator, where tapping it switched apps, Mario 2026-11-29) and `theme-color` per scheme.
**The manifest link carries `crossorigin="use-credentials"`**: the site is behind Cloudflare Access and a manifest fetched without
the Access cookie gets the login redirect instead of the JSON. `public/sw.js` (registered by `main.tsx` in production, personal only):
navigations network-first with the last `/` as offline fallback, `/assets/*` cache-first (hashed, capped at 120); never touches
`/api`, `/viajes`, `/macro.json` or other origins, and never caches redirects/non-OK (an expired Access session passes through to its
login). Bump its `VERSION` to drop old caches. Installed (standalone) there is no reload button, so `lib/appInstalada.ts` (tested)
reloads the app when it comes back after ≥ 30 min in the background (hash + sessionStorage keep the espacio/tab). **Stale version after closing the app (2026-12-04, Mario: "cuando cierro y vuelvo a abrir, la app se vuelve a una versión anterior")**:
each build stamps `__VERSION_APP__` (build time; `vite.config.ts` plugin `versionApp` also writes `<meta name="version-app">` in every HTML and `dist/version.json`).
`lib/versionApp.ts` (tested) fetches `/version.json` with `no-store` on open and whenever the app comes back to the foreground, and if it differs reloads ONCE per
published version (`sessionStorage["version-app:recargada"]`, so a cached HTML can't loop). `sw.js` v2 fetches navigations with `cache: "no-store"` and caches each
app's own page (`/tareas/`, `/salud/`) under its own path instead of all under `/`. Tareas shows the loaded version in its ⋯ menu. Checked in
Playwright (iPhone 13 viewport): manifest loads, SW active, offline reload opens the app. Not yet on a real iPhone.

**Salud looks like a phone app (2026-11-29, Mario: "a la sección de salud dale el look and feel de una aplicación móvil")**:
below 640 px only (sm+ unchanged, checked at 1280): `espacios/salud/AppMovil.tsx` — `MarcoSalud` replaces `MarcoEspacio` for this espacio
(phone: sticky translucent bar "‹ Inicio" / title that appears on scroll / theme, iOS-style large title "Salud" + last upload; sm+: the same
header as `MarcoEspacio`), `BarraInferior` (fixed tab bar, 5 groups with icons: Hoy · Sueño · Corazón · Actividad · Más), `SubPestanas`
(segmented control with the group's views) and `JalarParaActualizar` (pull to refresh at the top: re-reads days, battery, collector, trips).
The 10 pestañas and their grouping live in `navegacion.ts` (tested): Hoy = Hoy+Semana, Sueño = Noche+Tendencias, Corazón =
Corazón y estrés+Temp. y respiración, Actividad, Más = Relaciones+Viajes+Colector; a group reopens its last view. `Panel` is rounded-2xl
with a bigger dark title on phones. A new Salud pestaña must be added to a group in `navegacion.ts`. Checked in Playwright with mocked
Supabase (iPhone 13 light/dark, no overflow).
**Salud UX/UI pass (2026-11-29, Mario approved all 7 proposals: "Todas")**: phone-first, rules in `espacios/salud/experiencia.ts` (tested).
(1) Hoy opens with "Tu día": three score RINGS (Sueño/Recuperación/Actividad, `PuntuacionesHoy` now takes `fecha`) + a sentence (slept h ·
recovery · steps); tapping a ring opens its component card. (2) `SelectorDia` (AppMovil.tsx): "‹ fecha ›" + swipe left/right
(`useDeslizar`, horizontal ≥ 60 px and 1.5× the vertical) on Hoy and on the night panels of Noche; the sleep calendar follows the night's month.
(3) Sleep calendar: 3 efficiency levels (≥ 85 / 75–84 / < 75, status tokens + `AMARILLO_AVISO` at 32 %) with chip legend, days without
a night = faint number only, 🔋 only for battery gaps, today in a `--marca` pill. (4) Header: big title and `EstadoSubida` on one row —
dot green < 2 h / yellow < 6 h / red, "Actualizado hace X" (exact time in `title`). (5) Every Salud Recharts `Tooltip` has
`trigger={DISPARO_TOOLTIP}` ("click" on touch screens, so the value stays) and trends start at 7 days on phones (30 on sm+).
(6) `Siluetas` (pulse skeletons) replace "Cargando…". (7) `Panel` notes are folded behind an "i" button below 640 px (always shown on sm+).
Checked in Playwright with mocked Supabase (iPhone 13 dark/light, swipe, no overflow).
**Salud UX/UI pass 2 (2026-12-08, Mario approved all 12 proposals: "Aplica todas las mejoras")**: proposal doc https://claude.ai/artifact/B7KeZWiRJG5yS2EPLCWHZ6.
Hoy: rings first, `AvisoResumenListo` is a small pill, battery is `PildoraBateria` in the top bar (`MarcoSalud` `derecha`; the full battery card
lives only in Colector), `ParaHoy` (rules in `consejo.ts` `paraHoy`: HRV < band / RHR > band / temp ≥ +0.5 °C → "descansa"; ≥ 2 of the last 3
nights < 7 h → sleep early with `horaSugeridaDormir` = median bedtime of 14 days − 30 min; yesterday's stress ≥ 30 % mentioned) and `VsNormal`
(`vsNormal`, same bands as `tendencia`) replaced `TarjetasHoy` (deleted). Noche: `SemanaNoches` (7 nights around the chosen one, `ventanaNoches`),
`ResumenNoche`, panels without data are hidden and one line says why (`avisoNoche` in Vista), the month calendar is inside "Ver el mes completo".
`BloquesSueno` places blocks without unix times from "HH:MM" (`posicionHora18`). Dates via `fechaHumana` ("Hoy", "Ayer", "Anoche", "sáb 28 nov").
`EstadoSubida` and the battery pill open Colector. Corazón/Temperatura/Actividad metrics are `TarjetaTendencia` (value + band + mini line; tap
opens the full chart; open by default on sm+). Period = `Segmentado` (7 d … Todo). Desktop uses the same 5 groups (`GruposEscritorio`) + `SubPestanas`
instead of the 10-tab row. "Más" is a list (`MenuMas`, new Pestana `"mas"`; its views show "‹ Más"; tapping Más inside one returns to the list);
the theme button moved there on phones. All in `HoySalud.tsx`, `consejo.ts` (tested in `consejo.test.ts`), `AppMovil.tsx`. Checked in Playwright
with mocked Supabase (iPhone 13 dark/light, 1280 light; no overflow, no console errors).
**Salud UX/UI pass 3 (2026-12-08, Mario approved all 10 proposals: "Aplica todas")**: proposal doc https://claude.ai/artifact/X9WB9aTcygQjp2TDQTJubz.
(1) `TarjetaTendencia` formats with `entero`/`decimalFijo1/2` (pasos printed "5000"). (2) `vsNormal` (consejo.ts) adds `nivel` dentro|poco|fuera
(`nivelContraBanda`: "fuera" = past the band edge by ≥ max(½ sd, a per-metric minimum: HRV 3 ms, RHR 2 lpm, temp 0.3 °C, resp 0.5, sleep 30 min)),
`malSi`/`bienSi` per metric (LOW temp/breathing = neutral), rows sorted out-of-range first, and `banda` for a range bar; "poco" is grey text.
(3) "¿Cómo te sientes?" under the rings (`SensacionesSalud.tsx`, `sensaciones.ts`, tested): table `salud.sensaciones` (`20261208190000_sensaciones.sql`,
PK (user_id, fecha), sensacion energia|normal|cansado, nota ≤ 280, RLS own rows, in `aislamiento_salud.sql`); tapping the chosen one again deletes it.
Relaciones opens with `ComparativaSensaciones` (`compararSensaciones`: avg recovery/sleep per sensación, % of days whose recovery level matches,
≥ `MINIMO_POR_SENSACION` = 3 days each before a sentence) — the data to tune the score weights with Mario. (4) New Pestana `historial` in group Hoy
(Hoy · Semana · Historial) holds `HistorialPuntuaciones` + `PuntajesOuraApp`. (5) Corazón/Temperatura panels without data become one grey line
(`SinDatos` in Vista). (6) Actividad opens with `ActividadHoy` (`actividadDelDia`, ejercicio.ts: steps vs 8,000, active kcal, exercise minutes, OMS
minutes Monday→day; ignores `no_ejercicio` labels). (7) Colector: status + battery on top, the rest inside "Ver detalle" (`<details>`, open when
something is wrong). (8) `MarcoSalud` `tituloCompacto`: the sticky bar says the view ("Noche · Anoche", "Corazón y estrés · 30 d"). (9) Period
"Historial desde…" behind an "i" on phones. (10) 30-day chart: Y from 40 (`ejeHistorial`, puntuaciones.ts), legend chips with the last value that
highlight a line. Checked in Playwright with mocked Supabase (iPhone 13 dark/light, 1280; no overflow, no console errors); RLS test run locally.
**Salud UX/UI pass 4 (2026-12-12, Mario approved all 10 proposals: "aplica todas")**: proposal doc https://claude.ai/artifact/TXC9Z64mpn9sN1sibsQbud.
(1) `ParaHoy` takes `onPorque`: when `contarFueraDeNormal` (consejo.ts) > 0 it shows "Por qué: N valores fuera de tu normal ↓" (scrolls to `#vs-normal`)
instead of repeating the motives; on lg it renders full width above the two columns (`className` hidden/lg:hidden). (2) Exercise days are one line
(`FilaDia`): ✓ confirms the suggestion, ✎ opens "Todo el día como…" + the sessions; "Confirmar las N sugerencias" over the list confirms every pending
one of the visible days. (3) Semana: `titularSemana` (reporteSemanal.ts) opens with one sentence, mejoró/empeoró in one card, each row has
`serie` (7 values Mon→Sun, from `CambioSemana.serie` in semanal.ts / `fechasDeSemana`) drawn as `MiniBarras`; rows with no data are hidden; the rules
moved to the Panel "i". (4) Actividad: the Pasos card is `TarjetaTendencia promedio` (period average); the OMS tile is hidden on 7 d (`sinMetaSemanal`).
(5) `ComoTeSientes` shows `textoProgreso` ("Llevas N de `DIAS_PARA_AFINAR` = 21 días…") and "¿Y ayer?" (`diaSinAnotar`, sensaciones.ts). (6) Relaciones
draws only definitions with ≥ `MINIMO_PARES` pairs; the rest in one "Faltan datos para" line. (7) `HistorialPuntuaciones`: 30 d / 90 d / 1 año
(≥ 90 d → `promedioPorSemana`, puntuaciones.ts), tapping a point offers "Ver … en Hoy" (`onAbrirDia` sets the Hoy day), hollow recovery dot on days
noted "Cansado". (8) Sueño: "8 h" label on the goal line; debt as a number + chart only when > 0; `HorarioSueno` shades `horarioHabitual` (salud.ts,
median of 14 nights, needs `historia`) and paints nights ≥ `MINUTOS_NOCHE_TARDE` = 45 min later orange (`--series-2`). (9) `PildoraBateria` nowrap;
`MarcoSalud` overrides `--text-muted` inside Salud with `color-mix(secondary 82%, surface-1)` (4.8:1 light / 6.9:1 dark; the shared one is 3.5:1 in
light); Panel notes 13 px on phones, 11 px texts → 12, period/sub-tab buttons 44 px tall on phones, "i" buttons 28 px. (10) `Entrada` (AppMovil.tsx)
fades/slides each view in 0.2 s on tab change and the rings fill in 0.4 s (Web Animations API), both skipped when `movimientoReducido()` (experiencia.ts).
Checked in Playwright with mocked Supabase (iPhone 13 dark/light, 1280; no overflow, no console errors).
**Salud UX/UI pass 5 (2026-12-14, Mario approved all 5 proposals: "aplica todas")**: migration `20261215030000_etiquetas_consejos_metas.sql`
(3 tables, RLS own rows, in `aislamiento_salud.sql`). (1) Day tags: `EtiquetasDelDia` chips under "¿Cómo te sientes?" (`etiquetas.ts`:
alcohol, cena_tarde, cafe_tarde, enfermo, entreno_fuerte, estres_trabajo → `salud.etiquetas_dia (fecha, etiquetas text[])`, empty = row deleted);
Relaciones "Lo que anotas vs. tu noche siguiente" (`efectosEtiquetas`: the night ENDING D+1 of tagged days vs. untagged days of the last 90,
≥ `MINIMO_DIAS_ETIQUETA` = 3 tagged / 5 untagged; "casi igual" under `UMBRAL_EFECTO`). (2) "¿Te sirvió?" (`TeSirvio`, ParaHoy's new `pie` prop) →
`salud.consejos_respuesta (fecha, tono, texto shown, sirvio)`; Relaciones "¿Para hoy te sirvió?" (`resumirRespuestas`, respuestasConsejo.ts) flags a
tono with ≥ 3 answers and < 50 % yes. (3) Goals: `salud.metas (sueno_min 300–720, pasos 1000–40000)`, edited in "Tus metas" (Más). `metas.ts` keeps the
goals IN USE in a module variable (`metas()` / `fijarMetas`, set by Vista before `setDias`; changing them re-sets `dias` to a new array so every memo
recomputes): sleep score "Duración", recovery "Balance de sueño", vs. tu normal / ActividadHoy pasos, Para hoy (short night = goal − 1 h,
`nocheCortaMin`), the phases chart line and `formulaSueno/Actividad/Recuperacion()` (were the `FORMULA_*` constants). `META_SUENO_MIN`/`META_PASOS`
are only the defaults. The sleep DEBT still comes from oura.exe vs 8 h. (4) Records/streaks (`logros.ts`): best HRV / lowest RHR in 90 days (≥ 30
nights), best sleep score in 30 (≥ 14), most steps in 30 (only if ≥ goal), streaks ≥ 3 of nights ≥ goal − 1 h and days ≥ step goal (today doesn't
break it while in progress); `LineaLogros` under the rings and in Semana (`logrosDeSemana`). (5) `nocheEnCamino` (experiencia.ts): between 4 and 14 h
local, with no night for today, Hoy says "Tu noche aún no llega" + next reading (~60 min after the last good one) or that the laptop hasn't read
for X h, with "Ver la noche anterior". UI in `AnotacionesSalud.tsx`; tests in `ronda5.test.ts`. Checked in Playwright with mocked Supabase
(iPhone 13 dark, 1280 light; no overflow, no console errors; saving goals sends the upsert) and the RLS suite locally.
**Last ring charge (2026-12-15, Mario: "un indicador de cuándo fue la última vez que cargué el anillo para saber cuánto está durando la batería")**:
`obtenerLecturasBateria` (salud.ts) reads the last `DIAS_LECTURAS_BATERIA` = 40 days of laptop battery readings (replaced `obtenerBateria`; the
pill/card use the last one). `bateria.ts` (tested, `bateria.test.ts`): a charge = consecutive readings with `cargando` or a rise ≥ `SUBIDA_CARGA` = 5
points; it ends at its fullest reading (a still-full reading ≤ 3 h after leaving the base extends it). Since then: points dropped, %/day (≥ 6 h and
≥ 3 points), days left and days per full charge at that pace; past cycles (charge end → next charge start, ≥ 12 h) averaged over the last 5. UI:
`UltimaCarga` (PanelColector.tsx, under the battery card) and "· 3 d" in `PildoraBateria`. No collector change. Checked in Playwright with mocked
Supabase (390 light).
**Salud as its own home-screen app (2026-11-29, Mario: "agregarlo directamente para la sección de salud como aplicación de inicio",
like Viajes at /viajes/)**: `vite.config.ts`'s `appPersonal` writes `dist/salud/index.html` (a copy of index.html with the Salud manifest, icon, title) — **Safari reads the manifest from the HTML at load; swapping the link with JS later left the app with start_url `/`, so it opened Inicio** (Mario 2026-11-29). The login screen there says "Salud". `main.tsx` calls `prepararAppDeEspacio`
(`lib/appInstalada.ts`, tested; `APPS_DE_ESPACIO`) which, on that path, starts with `#salud` when there is no hash and swaps the
manifest link to `public/app/salud.webmanifest` (id/start_url/scope `/salud/`), the apple-touch-icon (heart + pulse,
`salud.svg` → PNGs) and `apple-mobile-web-app-title` "Salud". "‹ Inicio" inside it shows the home page (hash `#`); reopening the
app goes back to Salud. **The iPhone fetches the apple-touch-icon WITHOUT the Access cookie** (it got the login page and showed a letter "M", 2026-11-29), so `incrustarIconoApple` (main.tsx, personal) fetches it with the page's credentials and swaps the link to a `data:` URL. To add another espacio app, add an entry there plus its manifest/icons.

**Subprojects publish as espacios (2026-11-08, Mario: Trading automatizado, OURA and Viajes "son otros proyectos que
estarán trabajándose en paralelo, pero publicarán en la misma página")**: each subproject owns ONE folder,
`frontend/src/espacios/<id>/`, and nothing else in the shell has to change to add it. Contract:
- `espacio.ts` — default export `ManifiestoEspacio` (`lib/espacios.ts`): `id` (= folder name = hash `#<id>`, lowercase
  `[a-z][a-z0-9-]*`, not `finanzas`/`inicio`), `nombre`, `descripcion` (one line), `orden` (Finanzas 0, Trading 10, Salud 20,
  Viajes 30, Tareas 40 — leave gaps), `icono` (SVG path `d` strings, 24×24 box, 1.75 stroke, no fill), `soloDueno`
  (hidden for shared-access guests), `cargar: () => import("./Vista")`. Keep it light (no heavy imports): `lib/espacios.ts`
  loads every manifest eagerly with `import.meta.glob("../espacios/*/espacio.ts")`; the view is its own lazy chunk. No
  `cargar` = card under "Próximamente" and its hash opens the home page. Invalid/duplicate ids are skipped with a warning.
- `Vista.tsx` — default export, receives `PropsEspacio` (`onIrAInicio`), draws its whole page; use `components/MarcoEspacio`
  for the common header ("← Inicio", title, theme, sign out) + `main`. `App` wraps it in `LimiteDeError` (an error in one
  subproject never blanks another) and `Suspense`.
- Everything else of the subproject (components, `lib` helpers, tests `*.test.ts`) goes INSIDE its folder; reuse shared
  pieces (`formato.ts`, `.tarjeta`, `--marca`/`--series-*` tokens, `Segmentado`, `IndicadoresUI`) but don't edit them for one
  subproject. Data: its own Supabase schema under `supabase/espacios/<id>/migraciones/` (see "Each espacio is a separate app
  in Supabase" above); Pages Functions under `frontend/functions/api/<id>/…` (`/api` is behind the owner-only middleware).
- Shared files a subproject must NOT need to touch: `App.tsx`, `Inicio.tsx`, `lib/espacios.ts`, `Dashboard.tsx`. If one
  needs a change there, it's a shell change: make it on its own.
- Producto edition never shows espacios (it goes straight to `Dashboard`).
Current state: `trading/` (Vista = `MarcoEspacio` + the existing `components/AnalisisTecnicoTab.tsx`, `soloDueno`; the Trading
tab was REMOVED from Finanzas when `onIrAInicio` is set — i.e. always in personal; its components/lib files still live in
`components/`/`lib/` and can move into the folder later), `salud/` (everything in the folder: `Vista.tsx`, `salud.ts`, charts and indicators),
`viajes/` (below) and `tareas/` (copied from its repo at deploy, below; NOT in git here). Tested in `lib/espacios.test.ts` (ordering, invalid ids, every folder registers, hash rules).

**Viajes espacio (2026-11-24, Mario: "conéctalo a mi Dashboard personal" + "no quiero tener 2 direcciones. Todo queda en
Dashboard personal")**: the trips live in the separate app `romezamario/GestionViajes` ("Bitácora de viajes", static page + Pages
Functions, Pages project `gestion-viajes`, https://gestion-viajes-7wo.pages.dev, Workers KV `viajes`). The full bitácora is used
INSIDE this site at `/viajes/`: `functions/viajes/[[ruta]].ts` proxies every `/viajes/<ruta>` request (page, `api/trips`
GET/PUT/DELETE, `api/maps/resolve`) to `<VIAJES_URL>/<ruta>` without copying its code (optional Access service token
`VIAJES_ACCESS_CLIENT_ID/SECRET`), behind this site's Cloudflare Access. The bitácora uses RELATIVE API paths (`api/trips`) for this
to work, and shows "← Dashboard" (`/`) when its path starts with `/viajes`. The espacio's `Vista.tsx` only does
`location.replace("/viajes/")`, so the home card opens the bitácora directly. A read-only summary screen + `/api/viajes` existed
the same day and were REMOVED (Mario: "¿por qué existe esta pantalla?" — it duplicated the bitácora's own "Hoy"); don't bring it
back. `soloDueno`. Edit trips in the bitácora (repo GestionViajes), never here.
**Served from this project (2026-11-26, Mario: "Ok muévelo a Dashboard entonces" — to retire gestion-viajes-7wo)**: like Trading, the
code stays in its own repo, but `deploy.yml` now checks out `romezamario/gestionviajes` (private; secret `TOKEN_VIAJES`) right before
"Deploy a dashboard-personal" and `.github/scripts/incluir-viajes.sh` copies `public/` → `dist/viajes/`, `functions/` →
`functions/viajes/` (replacing the proxy for that deploy only), `lib/` → `frontend/viajes-lib/` (imports rewritten), downloads the ATAC
maps and binds the same KV namespace as `TRIPS` to dashboard-personal (read from the gestion-viajes project; no data moved).  Verified by Mario
2026-11-26 ("sale mi viaje de roma"); then the proxy `[[ruta]].ts` was REMOVED and the Pages project `gestion-viajes` (7wo) DELETED
(the KV namespace `viajes` was kept: it is the TRIPS bound here). Now a missing token, missing TRIPS binding or any copy failure
fails the job BEFORE "Deploy a dashboard-personal", so the previous deployment (with Viajes) stays live. GestionViajes' own workflow
dispatches this deploy after each push (same token, Actions write) and puts `FLIGHTS_KEY` on dashboard-personal. Never edit the copied
files here.
**Owner-only /viajes/* (2026-11-26 audit)**: Access also lets shared-access guests in, and `soloDueno` only hid the card, so a guest
could open `/viajes/api/trips` (all trips, passport docs, tickets) directly. `incluir-viajes.sh` now copies
`.github/scripts/viajes-middleware.ts` to `functions/viajes/_middleware.ts`: the owner list (`CORREOS_TRADING`, else its default) PLUS
`CORREOS_VIAJES` (extra people who view AND edit Viajes; GitHub secret → Pages secret via deploy.yml's secrets loop; Mario 2026-11-27) pass; no Access header = 403 except on localhost; `/viajes/compartir/*` (public share link, Bypass in Access) is skipped.
GestionViajes must not ship its own `functions/_middleware.*` (the script fails if it does).
**Tareas espacio (2026-12-04, Mario: "este proyecto será otra integración"; decisions: code in its own repo, data in
Supabase, owner only, secciones + etiquetas, no subtareas, no reminders, own iPhone app)**: the code lives in the PRIVATE
repo `romezamario/Tareas` (its CLAUDE.md + `docs/integracion-dashboard.md` are the contract). Hybrid of Viajes and Salud:
`deploy.yml` checks Tareas out with `TOKEN_AGENTE` (Mario's read-only token over all his repos, the same one Trading uses)
BEFORE "Build" and `.github/scripts/incluir-tareas.sh frontend` copies `espacio/` → `frontend/src/espacios/tareas/` (compiled
with the shell, uses `MarcoEspacio`, `supabase.schema("tareas")`, `soloDueno`) and `app/tareas*` → `frontend/public/app/`;
`db-migrate.yml` does the same with `incluir-tareas.sh migraciones` (`supabase/migraciones/` → `supabase/espacios/tareas/migraciones/`)
right before `aplicar.sh`, so schema `tareas` is applied like any espacio (RLS `auth.uid()`; its isolation test
`aislamiento_tareas.sql` runs in the Tareas repo's CI, which also builds this whole frontend with the espacio inside and runs
every test here). The copied paths are in `.gitignore`: **never edit or commit them here**; edit in the Tareas repo. A missing
token or a failed copy fails the job before "Build" (previous deployment stays live). The Tareas repo's `publicar.yml` dispatches
`db-migrate.yml` (when its migrations change) and `deploy.yml` after each push with ITS secret `TOKEN_TAREAS` (Actions write
here). iPhone app `/tareas/`: second entry of `APPS_DE_ESPACIO`, and `vite.config.ts`'s `appPersonal` now writes one
`<carpeta>/index.html` per app (Salud, Tareas; skipped when its manifest isn't in `dist/app/`, e.g. local without the copy).
**Tareas iCloud calendar (2026-12-04, Mario: see his iCloud events next to his tasks in Hoy/Próximas, via CalDAV with an
app-specific password)**: `incluir-tareas.sh frontend` also copies the Tareas repo's `funciones/*.ts` → `frontend/functions/api/tareas/`
(gitignored): `GET /api/tareas/calendario?desde&hasta&zona` reads caldav.icloud.com with the Pages secrets `ICLOUD_USUARIO` /
`ICLOUD_CONTRASENA_APP`, which the TAREAS repo puts on dashboard-personal itself (its workflow "Calendario de iCloud en el
Dashboard"; never add them here). Behind `/api`'s owner-only middleware.

**Shared access, personal edition (2026-10-17, user's request: a second user "con las mismas funcionalidades, con excepción de trading y wiki")**:
the guest signs in with their OWN Supabase Auth user and works on the OWNER's data (read + write). Migration
`20261017170000_acceso_compartido.sql`: table `accesos_compartidos (correo_invitado, correo_dueno)` (no API access) and
`usuario_efectivo()` (privado definer + public invoker wrapper) = the owner's id when the caller's CONFIRMED email is a
guest, else `auth.uid()`. Every policy of cuentas/categorias/documentos/transacciones/eventos/gastos_correo/preferencias
was rewritten from pg_policies replacing `auth.uid()` with it (now `to authenticated`), and their `user_id` defaults to
it, so what a guest creates belongs to the owner. **Write new policies on those tables with `usuario_efectivo()`, not
`auth.uid()`.** The table is empty in every instance; only `db-migrate.yml`'s personal job fills it from the secret
`CORREOS_INVITADOS` (via the Management API SQL endpoint; the repo is public, so guest emails never go in it). The
frontend hides Trading and Wiki when RPC `soy_invitado()` is true (`lib/accesoCompartido.ts`; hidden until known, an
RPC error counts as owner; since 2026-11-12 the answer is asked once per user per browser tab — Inicio and Dashboard share it — and cached in `localStorage["soy_invitado:<uid>"]`, so the home page shows the Trading card at once and the RPC only refreshes it; Mario's report: the Trading card took seconds to appear. Home cards also preload their view chunk on hover/focus/touch); `functions/api/_middleware.ts` (all of `/api` is Trading) returns 403 unless the
`Cf-Access-Authenticated-User-Email` is in the Pages env `CORREOS_TRADING` (default `romezamario@gmail.com`; no header =
not blocked). Not hidden: the Wiki's text ships in the JS bundle, and `/macro.json` (public FRED data) is a static file.
Manual setup (README "Acceso compartido"): the secret, a Supabase Auth invite, and the email in the Cloudflare Access policy.
Covered by `aislamiento.sql` (guest sees/edits the owner's rows and creates categories for them, unconfirmed email
gets nothing, others unaffected) and `accesoCompartido.test.ts`.

**Accounts, phase 1 (2026-10-11, user's "arranca la fase 1")** — producto edition only; the personal one
still goes straight to the plain `Login`. No router: the URL hash picks the public screen
(`rutaDeHash` in `lib/cuentaUsuario.ts`: `#entrar`, `#registro`, `#recuperar`, `#terminos`, `#privacidad`;
anything else, incl. the landing's `#precios` anchors and Supabase's token hashes, is the landing).
`Registro.tsx` → `supabase.auth.signUp` with `options.data = {nombre, terminos_version}` and
`emailRedirectTo = origin`; email confirmation is required (Supabase's "Confirm email"), so there is no
session at sign-up and the profile is written by the trigger `crear_perfil_de_usuario` on `auth.users`
(migration `20261011220000_perfiles_y_borrar_cuenta.sql`, table `perfiles`: nombre, terminos_version,
terminos_aceptados_en). Password reset: `RecuperarContrasena` → `resetPasswordForEmail(redirectTo:
origin)`; Supabase comes back with `#…type=recovery`, which `lib/supabase.ts` reads into `ENLACE_INICIAL`
**before** `createClient` (the client strips the hash and its PASSWORD_RECOVERY event can fire before React
subscribes) → `NuevaContrasena`. An expired link (`#error_code=otp_expired`) opens `#entrar` with a
message. Auth errors are translated by `traducirErrorAuth`; "Email not confirmed" offers "Reenviar".
**Mi cuenta** (`MiCuenta.tsx`, header button, rendered before the "no transactions" check so a new
customer sees it): name, accepted terms version, plan (beta text until phase 3), change password,
"Exportar mis datos" (CSV of all transactions, `lib/exportarDatos.ts`: BOM + CRLF, formula-injection
guard) and "Borrar mi cuenta" (type BORRAR → RPC `borrar_mi_cuenta()`, security definer, deletes only
`auth.uid()` from `auth.users`; everything cascades; anon can't execute it; then local sign-out).
`Legal.tsx` holds the terms and privacy notice — a **draft without legal review**; responsible party and contact email are
filled in (contact contacto@ordenatulana.com since 2026-10-11, forwarded to the owner's Gmail by Cloudflare Email Routing), the address is only the city during the beta (owner's choice, 2026-10-11 — full address before launch); bump `VERSION_TERMINOS` when the text changes. Checked in a Playwright harness with mocked Supabase endpoints (sign-up payload,
unconfirmed login + resend, reset, recovery link → new password → dashboard, Mi cuenta save/delete,
390 px, dark); not yet against the real customer project. Not done: Google sign-in, CAPTCHA (Turnstile),
custom SMTP sender (needs a domain; see below).
**Branded auth emails (2026-10-11, user's request: "el usuario no debe percibir que hay piezas sueltas")**:
`supabase/correos/` holds the Spanish templates (confirmation, recovery, email change: content files +
shared `base.html`/`boton.html`; `aplicar.mjs` assembles them) and `correos-producto.yml` PATCHes them into
the customer project's auth config via the Management API (`/v1/projects/{ref}/config/auth`), so they're
versioned — never edit them in the Supabase panel. Links point to the SITE, not supabase.co:
`{{ .SiteURL }}/?token_hash=…&type=email|recovery|email_change`; `lib/supabase.ts` reads that into
`VERIFICACION_INICIAL` before creating the client and strips it from the URL, and `App` calls
`verifyOtp` once (module-level promise: the token is single-use and StrictMode runs effects twice);
recovery → `NuevaContrasena`, failure → `#entrar` with `mensajeVerificacionFallida`. The old hash flow
(`ENLACE_INICIAL`) stays for links sent before. **Nothing applies without SMTP**: the free plan answers 400 "Email template modification is not
available for free tier projects using the default email provider" (seen 2026-10-11), so `aplicar.mjs`
skips with a notice until the secrets `PRODUCTO_SMTP_PASS` +
`PRODUCTO_SMTP_REMITENTE` exist (Resend defaults host `smtp.resend.com`, user `resend`, port 465; override with
`PRODUCTO_SMTP_HOST/USUARIO/PUERTO`, e.g. Gmail) — Resend only delivers to anyone from a verified
domain, and `*.pages.dev` can't be verified. Checked: Vitest for the URL helpers, Playwright against a
mocked `/auth/v1/verify` (confirm → dashboard, recovery → new password, expired → login message, one
verify call), templates rendered at 700/390 px. Not yet against the real project.
**Upload statements in the browser, phase 2 (2026-10-11, user's request: "enfoquémonos en los PDFs, antes que CSV o Excel")** — producto
edition only: header "Subir estado de cuenta" (`VISTA_SUBIR` in `Dashboard`; the empty dashboard shows the same button) opens
`SubirEstadoCuenta.tsx` (lazy). pdf.js (`pdfjs-dist`, **its `legacy` build** — the modern one calls `Map.prototype.getOrInsertComputed`, missing in the Chromium used for testing and older browsers, so `getOperatorList` failed; its own lazy chunk + worker) extracts each page's text items and
`lib/importar/lineas.ts` regroups them into lines like pdfplumber's `extract_text()` (same baseline ±3 pt, gap >1.5 pt → space;
checked: identical lines on reportlab test PDFs). `lib/importar/{banamex,banamexTdc,invexTdc}.ts` are TS ports of the three
Python parsers (same regexes and sign rules; amounts as integer cents, never float) **without** the owner-only bits (tiers by
last 4, `ROLES_TARJETA_CONOCIDOS` — V2 Invex cards stay as their last 4). **Glyph decoding ported (2026-10-12, user's request
"replicar el funcionamiento de la app de escritorio para las imágenes")**: `lib/importar/glifos.ts` = `parsers/glifos.py` (same
`GLIFOS` table — keep both in sync when a glyph is added — same block/header algorithm). A lector opts in with `imagenes`
(`esIncompleta`/`esEncabezado`; only Banamex TDC); then `leerPaginasPdf(datos, quiereDetalle)` also returns `detalles` (line boxes
+ words from `agruparEnLineasConPosicion`, and every 1-bit image mask from `getOperatorList` — single, Group and Repeat ops, CTM
tracked — with `getDocument({isOffscreenCanvasSupported: false})` so masks arrive as bytes). Fingerprint = sha1("WxH"+bytes)[:16]
like `_huella`, tried also on the inverted bytes (pdf.js inverts `/Decode [1 0]` masks, pdfminer doesn't). Checked against Python
on a generated PDF (raw, Flate and inverted masks): same fingerprints and same completed lines; **not yet on a real Banamex TDC
statement in the browser**. `procesar.ts`: exactly one lector must `reconoce` (else unknown), `normalizar` = the transformer (ISO date, unsigned
monto + tipo, " (2)" suffix for repeated (página, línea)). `guardar.ts` writes with the customer's session: find-or-create
`bancos` (same names as the desktop `PARSERS` keys) / `cuentas` (alias: last write wins) / `documentos` (hash = sha256 of the
file, same as `hash_pdf`, so desktop and browser agree; `ruta_local` null — a file name can carry the customer's name), then
upsert `transacciones` on `(documento_id, pagina, linea_cruda)` sending only PDF columns (categoría/evento are kept). The raw
page text (may include the full account number) is dropped once processed. **Password-protected PDFs (2026-10-26, user's request)**: pdf.js's PasswordException becomes
`PdfConContrasena(incorrecta)`; the card asks for the password (`PedirContrasena`) and `leerPaginasPdf(..., contrasena)` decrypts
it in the browser. The password lives only in that input's state and the call (cleared on submit, `autoComplete="off"`, never in
storage, logs, the DB or any request — checked in Playwright with a pypdf AES-256 PDF: wrong → "no es correcta", right → read). **Unreadable PDFs (user's decision 2026-10-11,
"Muestra a revisión" over a paid live API call)**: no text → "escaneado" message; unknown bank, no movements, or the customer's
"¿Faltan movimientos?" → they see `anonimizar.ts` (port of `parsers/_anonimizador.py`, same vocabulary) of every page and can
send it to `muestras_estados_cuenta` (migration `20261012000000_…`: insert/select/delete own, only `estado='nueva'`, no update;
size-capped; in `aislamiento.sql`). Those samples are for Claude to propose a new lector (structure only: anonymized amounts are
all 0), reviewed by the owner — the repo is public, so samples must never be copied into issues, logs or artifacts.
**Reward for anonymized samples (2026-10-15, user's request; design in /mnt/project-files/notas/recompensa-por-muestras.md)**: migration
`20261015060000_recompensa_por_muestras.sql`. The admin resolves a sample in Administración (`ResolverMuestra`): resultado
lector-nuevo | arreglo (with `clave_cambio`, `banco_lector` = `bancos.nombre` of the lector, `recompensa`, `mensaje_cliente`) → estado
`lista-para-probar`; repetida → same, no reward; ya-se-leia | no-sirve → descartada. The customer sees `AvisoMuestraLista` (dashboard +
Subir); after saving a PDF of that bank `ConfirmarMuestra` asks "¿Ya ves todos?": yes → RPC `confirmar_muestra()` (privado, definer;
requires a saved documento of `banco_lector`) grants a row in `bonificaciones`; no → a feedback sample with `muestra_origen_id` (origin →
`con-retro`). Amounts: paid Pro → 1 month Pro, paid Básico → 2 months Básico, none → 1 month Pro from today; stacked. **A live
(activa/pausada) subscription gets it as "saldo a favor"** (desde/hasta null), activated by trigger `activar_saldo_a_favor` when it is
cancelled — Mercado Pago is never touched (user's decision 2026-10-16, over pausing MP to skip a charge). Anti-abuse, all in the DB: each
`clave_cambio` pays once (unique in `bonificaciones`); customers can only insert their own columns (column grants); insert trigger:
≤3 samples/day, no identical pending sample, 3 "ya-se-leia" in 30 days block "faltan-movimientos". `mi_plan()` returns origen
`bonificacion`. "¿No ves todos tus movimientos?" asks for TYPES of missing movements (`TIPOS_FALTANTES`, `pareceDatoReal` blocks
amounts/accounts/emails) and sends `movimientos_leidos`. Covered by `aislamiento.sql`, `lib/muestras.test.ts`, `administracion.test.ts`
and a Playwright harness with mocked Supabase (confirm → reward → Mi cuenta; feedback; 1280 light / 390 dark). Not done: email notice.
Original (non-anonymized) statements are NOT collected (recommendation in the design doc; legal review needed first).
**Excel template upload (2026-10-12, user's request: "una plantilla de excel que permita cargar transacciones")** — producto
edition, same screen and same file input as the PDFs (`SubirEstadoCuenta` routes `.xlsx`/`.csv` to `SubirExcel.tsx`; the screen is two cards side by side, "Estado de cuenta en PDF" and "Plantilla de Excel", each with its own drop zone — `OpcionesSubida.tsx`, user's request 2026-10-12 "como dos secciones diferentes"; header button "Subir movimientos"; shared
`Boton`/`Nota` in `SubirPiezas.tsx`). "Descarga la plantilla de Excel" builds `plantilla-ordena-tu-lana.xlsx` in the browser
(`lib/importar/plantillaExcel.ts`, `write-excel-file/universal`, lazy): sheet *Movimientos* (headers only: Fecha,
Descripción, Monto, Tipo (Gasto o Ingreso), Categoría/Comercio opcionales — ONE unsigned amount column + a Tipo
dropdown, user's decision 2026-10-12: separate Cargo/Abono columns invited filling everything in one; the dropdown and
"Monto > 0" are Excel data validations injected by the `validacionesMovimientos` write-excel-file Feature, checked with
openpyxl and LibreOffice; an empty/unknown Tipo is a row error, never guessed — only a negative Monto without Tipo
counts as gasto; the old Cargo/Abono columns are still read) + *Instrucciones* with an example. Reading
(`lib/importar/excel.ts`, dependency `read-excel-file`, its `/universal` build loaded lazily — no web worker): columns found
by header (accent/case-insensitive synonyms, within the first 20 rows), so the "Exportar mis datos" CSV (monto + tipo) and
bank exports with Cargo/Abono or a signed Monto/Importe also work; dates = Excel dates, serial numbers or text
DD/MM/AAAA (day first) / AAAA-MM-DD; amounts rounded to cents right away. Bad rows are listed with their row number
and not saved. Saving (`guardarExcel.ts`): the customer picks one of their accounts or a new one (alias, optional last 4,
"Es tarjeta de crédito" → bank `Archivo Excel TDC`, else `Archivo Excel`, so `esTarjetaCredito` works); the document is
the ACCOUNT, not the file (`hash = "excel:<cuenta_id>"`, period widened on each upload) and `linea_cruda` = `"(excel)
fecha | descripción | monto | tipo"` (+ " (2)" for identical rows, `pagina` 0) — no row number, so re-uploading the file
with new rows only adds those. Categoría/comercio typed in the Excel are always applied; empty → base rules only on rows
with neither. Tested in `excel.test.ts` (template round-trip, dates, amounts, CSV, errors, category precedence) and in
Playwright against mocked Supabase (download, upload, preview, save payload).
**Manual entry (2026-10-14, user's request "ofrecer también subir las transacciones de manera manual")**: a third card
under the PDF/Excel ones, "Capturar a mano" (`CapturaManual.tsx`, rendered by `SubirEstadoCuenta`, which now gets
`transacciones` for the categoría/comercio datalists): tipo Gasto|Ingreso, fecha (≤ today), monto, descripción,
categoría/comercio optional (empty categoría → `REGLAS_BASE`, shown as "Sugerida"), and the account through
`ElegirCuenta` (`SubirPiezas.tsx`, now shared with the Excel preview; its state helpers in `lib/importar/cuentaElegida.ts`).
Validation in `lib/importar/manual.ts` (tested). `guardarManual` (guardarExcel.ts) stores it in the account's
`excel:<cuenta_id>` document with `linea_cruda` = `"(manual) fecha | descripción | monto | tipo"`, and always ADDS: an
identical existing line gets " (2)", " (3)"… (`lineaLibre`) — unlike the Excel upsert. Rows captured in that visit can be
undone (`borrarMovimiento`, RLS delete). Checked in Playwright with mocked Supabase (save, ingreso, bad amount, undo; 1280 px
light, 390 px dark). Plan limits don't apply yet (not enforced anywhere).
**Base categorization rules (2026-10-12, user's request "toma mis reglas de categorización y haz una base general")**:
`lib/importar/reglasBase.ts` (`REGLAS_BASE`, ~230 rules, same semantics as `categorizar()`: case-insensitive substring, first match
wins) was curated from the owner's 872 desktop rules keeping only chains, services and bank terms — no local businesses, trips,
doctors, employer, card numbers (public repo) — plus a few national chains (Coppel, Suburbia, Bodega Aurrera, Spotify, Pemex…);
Starbucks moved from Ocio to Restaurantes. `reglasBase.test.ts` fails if a rule is shadowed by an earlier, more generic one. The
upload preview shows each row's category; `guardar.ts` upserts, gets back the rows with `categoria_id` AND `comercio` both null
(so a re-upload never overwrites a customer's edit), find-or-creates the categories in one upsert and PATCHes ids in batches.
**Admin screen (2026-10-12, user's request)**: migration `20261012010000_administradores.sql` — table `administradores (correo)`
(RLS, no API grants; seeded with the owner's email; add admins with a migration) and `es_administrador()` (security definer: the
caller's CONFIRMED email is in that table; callable by anon too, returns false, because the policies evaluate it for every role);
`muestras_estados_cuenta` gets admin select/update/delete policies and `grant update (estado)`. `Dashboard` asks the RPC once
(producto edition) and shows "Administración" (`VISTA_ADMIN`, lazy `AdministracionMuestras.tsx`, `lib/administracion.ts`): list
without the text (loaded on demand), filter (pendientes = nueva + en-revisión), "Copiar para Claude" (context + text; marks a
"nueva" as "en-revisión"), view, download .txt, change estado, delete with confirmation. Covered by `aislamiento.sql` (confirmed
admin sees/updates/deletes B's sample, unconfirmed same email and B don't, `administradores` unreadable, anon gets 0 rows). **"Empezar desde cero" (2026-10-12, owner's request: wipe what he loaded without deleting and re-creating his account)**: last card of the admin screen; typing BORRAR calls RPC `reiniciar_mis_datos()` (migration `20261012030000_…`, **security invoker** so RLS still applies, raises 42501 unless `es_administrador()`), which deletes in one transaction the CALLER's transacciones, gastos_correo, documentos, cuentas, categorias and eventos (keeps perfil, preferencias, muestras) and returns how many movements went; then `Dashboard` reloads. Covered by `aislamiento.sql` (B and anon refused, admin's rows gone, profile kept, B's rows untouched). Tested in `lib/importar/procesar.test.ts` and in
Playwright with generated PDFs (Banamex cheques, Invex V2, unknown bank, scanned) against mocked Supabase endpoints; not yet
with real statements in the browser.
**Plans and payments, phase 3 (2026-10-13, user's "si, arranca la fase 3") — Mercado Pago in TEST mode**: migration
`20261013010000_planes_y_suscripciones.sql`: `planes` (gratis/basico/pro, prices = `lib/planes.ts`, checked by
`supabase/functions/_compartido/precios.test.ts`; limits `max_cuentas`/`meses_historial`/`max_reglas` stored but **NOT enforced
yet** — enforcing them in RLS must not hit the personal instance, where nobody subscribes), `suscripciones` (plan_id, periodo
mensual|anual, monto, estado pendiente|activa|pausada|cancelada, `proveedor` default 'mercadopago' + `proveedor_id` unique, so
Stripe stays possible; `periodo_fin` = next charge, kept on cancel = paid-through date; customers can only SELECT their rows,
writes are service_role only) and `avisos_pago` (webhook log, no API access). `mi_plan()` (security definer) decides the
effective plan: live subscription (active, or paused/cancelled before `periodo_fin`; highest plan wins) → else a **14-day
Básico trial from `auth.users.created_at`, ours, no card** (not Mercado Pago's free_trial) → else gratis. `borrar_mi_cuenta()`
now refuses while a subscription is active/paused (Mi cuenta cancels it first). Edge Functions (Deno, `supabase/functions/`,
pure helpers in `_compartido/mercadopago.ts` tested by Vitest — `vitest.config.ts` includes that folder; CI also runs
`deno check`): `crear-suscripcion` (JWT; price from `planes`; POST `/preapproval` without plan, `external_reference` =
user_id, status pending, `back_url` = `<origin>/?pago=mercadopago` only for `SITIOS_PERMITIDOS`; inserts a pendiente row;
returns `init_point`; `MP_CORREO_COMPRADOR_PRUEBA` overrides `payer_email` because test credentials only accept a test buyer),
`cancelar-suscripcion` (cancels every live one in MP, then marks cancelada) and `webhook-mercadopago` (`verify_jwt = false`
in config.toml + `--no-verify-jwt`; checks `x-signature` HMAC with `MP_WEBHOOK_SECRET`, then ALWAYS re-fetches the
preapproval / authorized_payment; unknown user → cancels it in MP; on activa cancels the user's other live subscriptions =
plan change; MP 404 → 200, other errors → 500 so MP retries). `funciones-producto.yml` deploys them to the customer project
(`--use-api`, no Docker) and sets `PRODUCTO_MP_ACCESS_TOKEN`/`_WEBHOOK_SECRET`/`_CORREO_COMPRADOR_PRUEBA` as function secrets
(skips with notices without them). Front: Mi cuenta → "Plan" (`lib/suscripcion.ts`; `PAGOS_EN_PRUEBA = true` shows the
"Modo de prueba" banner — flip it at launch): current plan line, next charge, cancel with inline confirm, Básico/Pro cards
with an Anual|Mensual toggle → `functions.invoke` → redirect to MP. Back from MP, `lib/supabase.ts` reads `?pago=mercadopago&preapproval_id=…`
into `REGRESO_DE_PAGO` (`lib/regresoPago.ts`) and strips it, the Dashboard opens Mi cuenta, and it polls every 3 s (20 tries)
until that subscription is activa. Checked: RLS test (customer can't insert/update a subscription or read the log, trial vs.
gratis, cancelled keeps the plan until `periodo_fin`, delete refused while active, cascade), Playwright with mocked
endpoints (subscribe → return → confirmed → cancel; 503 message; 390 px dark), and a Deno smoke test of the webhook with a fake
fetch (bad signature 401, activation cancels the old one, authorized payment recorded, unknown id → 200). **Embedded card payment + verify (2026-10-13, user's request "quiero que el pago sea embebido")**: with
`VITE_MP_PUBLIC_KEY` (secret `PRODUCTO_MP_PUBLIC_KEY`), "Suscribirme" opens `PagoConTarjeta.tsx` (lazy, `@mercadopago/sdk-react`
Card Payment Brick; every prop memoized or the Brick re-mounts on each render) and `crear-suscripcion` gets `tokenTarjeta` →
`card_token_id` + `status: authorized`, then syncs at once; without the key it falls back to the redirect. `verificar-suscripcion`
(JWT) re-reads the caller's pendiente rows of the last 7 days in MP when Mi cuenta opens — the first real test showed the webhook
alone didn't activate the plan (cause not yet known). Webhook and verify share `_compartido/sincronizar.ts`. Test-mode facts
(2026-10-13): the app's own "Credenciales de prueba" (APP_USR-…) work; `payer_email` must be the test buyer's REAL email (seen in
its MP profile) — a guessed one gives a bare 400 "User bad request". First subscription (Básico anual, redirect) authorized end to end. **Own billing emails (2026-10-13, user's request: MP's receipts go to the payer, i.e. the fake test buyer)**: `_compartido/correosCobro.ts`
(pure, Vitest; design chosen by the user 2026-10-13: blue header band + receipt box + 3 steps to start + daily-goal block with a week marked "Ejemplo" + a tip, all tables/inline styles) builds "Tu plan X está activo" (amount, next charge, "tu plan anterior ya no se cobrará" on a plan change) and "Cancelaste tu plan X"
(kept until `periodo_fin`); `avisarPorCorreo.ts` sends them through Resend's HTTP API to the customer's APP email (+ `perfiles.nombre`), best-effort
(missing config or a Resend error is only logged). Activation mails only from the call that flips the row to activa (`update … neq estado activa`, so
webhook + verify can't both send); cancellation from `cancelar-suscripcion`. `funciones-producto.yml` passes `RESEND_API_KEY` = `PRODUCTO_SMTP_PASS`
(Resend's SMTP password is its API key; skipped when `PRODUCTO_SMTP_HOST` is another provider) and `CORREO_REMITENTE` = `PRODUCTO_SMTP_REMITENTE`.
**MP sends no webhook notices for test-mode subscriptions** (panel showed 0 sent; "Simular notificación" reached the endpoint with 200), hence the verify. **Test vs. real credentials per site (2026-10-13, user's requirement: "para la liga de pruebas quiero mantener las pruebas de mercado pago y para producción las credenciales de producción")**: both sites share the customer Supabase (a separate staging project would not fit the free plan), so `suscripciones.entorno` (`prueba|produccion`, migration `20261013050000_…`) records which Mercado Pago credentials each subscription uses. `crear-suscripcion` picks the entorno from the request `Origin` (`entornoDeOrigen`: only `SITIOS_PRODUCCION` = ordenatulana.com/www/ordenatulana.pages.dev are production); every other call (verify, cancel, webhook, cancelling the others on a plan change) uses the row's `entorno`. Tokens: `MP_ACCESS_TOKEN` = test, `MP_ACCESS_TOKEN_PRODUCCION` = real (secrets `PRODUCTO_MP_*` and `PRODUCTO_MP_*_PRODUCCION`); a missing production token → 503 "Los pagos todavía no están disponibles". **Test-mode payments are admin-only** (`esAdministrador`): test cards are public and a test plan would also count on ordenatulana.com (same `mi_plan()`). Webhook: the test-mode URL carries `?entorno=prueba`; both modes are signed with ONE key, `MP_WEBHOOK_SECRET`, fed from the GitHub secret `PRODUCTO_MP_WEBHOOK_SECRET_PRODUCCION` (MP shares it between modes: regenerating it for production broke the test webhook, 2026-10-14; the unsuffixed `PRODUCTO_MP_WEBHOOK_SECRET` is no longer used — user's choice). Raw Mercado Pago errors only in prueba (replaces `MP_ERRORES_DETALLADOS`); `MP_CORREO_COMPRADOR_PRUEBA` only in prueba; emails link to the site of their entorno (`SITIO_DE_ENTORNO`). Front: `PAGOS_EN_PRUEBA = VITE_MP_MODO !== "produccion"`, set by `deploy-producto.yml` per destino together with the production Public Key. `reiniciar-pagos` only touches `entorno = 'prueba'` rows. **"Reiniciar pagos (modo de prueba)" (2026-10-13, owner's request: test the payment flow from a clean state)**: card in Administración, shown only
while `PAGOS_EN_PRUEBA`; typing BORRAR calls the Edge Function `reiniciar-pagos` (JWT; refuses unless the caller's CONFIRMED email is in
`administradores`), which cancels the CALLER's live subscriptions in MP (a live one that fails to cancel aborts, so nothing keeps charging unseen) and
deletes all their `suscripciones` rows; `mi_plan()` then falls back to the 14-day trial (if still within it) or Gratis.
**Landing page (2026-10-11, user's request)**: in the producto edition only, `App` shows `Landing.tsx` while
there's no session (personal still goes straight to `Login`); `#entrar` keeps the landing and opens `Login`
(`producto` prop → `PantallaCuenta flotante`) as a popover under the header's "Entrar" button (`VentanaEntrar`:
closes with Esc, ×, a click outside or clicking "Entrar" again, returning focus to it; no backdrop) — user's
request 2026-10-11, instead of a separate page; Back still works since it's the hash. Plans/prices shown come
from `lib/planes.ts` (tested; monthly shown first and selected, annual shows its total with the per-month equivalent and savings below — Mario, 2026-10-22, display only — the DB will decide the real plan).
Don't promise Gmail reading there (phase 2). The dashboard mock in the hero is HTML with fake numbers.

**Local pipeline** — entry point is a **Tkinter desktop app** (`app/main.py`), not a folder
watcher. The user explicitly redesigned this away from the original spec's automatic
watcher-on-`data/nuevos/` design, to get a manual review/validation step before anything is
considered final: load a PDF → see parsed transactions in a table → check the totals against the
statement → adjust categorization rules live → only then export.

Flow: user picks a bank + loads a PDF in the app → Extractor (`parsers/base.py`'s `BaseParser`,
one concrete implementation per bank — `RenglonCrudo.monto_texto` must carry sign: negative =
cargo) → `transform/transformador.py` (bank-agnostic: dates to ISO, amounts to signed-then-`Decimal`
split into `(monto, tipo)`, builds `TransaccionCanonica` with audit fields `pagina`/`linea_cruda`)
→ `transform/categorizador.py` (keyword rules loaded from `transform/reglas_categorizacion.json`,
gitignored — editable live from the app's "Reglas de categorización..." dialog, `VentanaReglas`)
→ user reviews the table and the "Totales de la tabla cargada" panel → "Guardar archivo procesado" (below). (`validar_contra_total` in `transform/transformador.py` is tested but no longer wired to the UI.)

Each `Regla` maps a `patron` to both a `categoria` (required) and an optional `comercio` (e.g.
pattern `"TELEVIA"` → categoria `"Transporte"`, comercio `"Televia"`) — `comercio` was added after
`categoria` existed, so it defaults to `None` and older rules in `reglas_categorizacion.json`
that predate it keep working unchanged. `categorizar()` returns `(categoria, comercio)` together
since one keyword match should set both at once; `TransaccionCanonica.comercio` and the
`transacciones.comercio` column follow the same "plain nullable text, no catalog/FK" pattern
(deliberately simpler than `categoria`, which resolves through the `categorias` table) — chosen
because merchant names don't need cross-account uniqueness or their own management UI the way
categories do. Requested specifically for credit-card statements, where the raw description
mixes merchant + reference number and a category alone ("Transporte") loses which specific
merchant it was.


"Guardar archivo procesado" writes `data/procesados/<sha256_del_pdf>.json` **and** moves the
source PDF itself into a `procesados/` subfolder of whatever folder it was loaded from (e.g.
`C:\...\00Estadosdecuenta\procesados\`, not the project's `data/procesados/` — that's only for
the JSON) via `mover_a_procesados_junto_al_pdf` (`app/logica.py`): reuses that subfolder if it already exists,
no-ops if the PDF is already inside a folder named `procesados` (avoids nesting
`procesados/procesados` on a reload-to-fix-something), and appends `" (1)"`, `" (2)"`, ... on a
same-name collision with an unrelated file rather than overwriting it silently.

That JSON is the handoff contract for `sync/sincronizador.py` (see its own section below): it
upserts those transactions to Supabase keyed by `documento_hash`, idempotently. Failed-to-parse
PDFs move to `data/errores/` with a `.log` of what went wrong (see `App._mover_a_errores` — a
different, project-local destination, for the "couldn't even extract" case rather than the
"successfully processed" case above).

When adding a real bank, register its `BaseParser` subclass in the `PARSERS` dict at the top of
`app/main.py` — that's what populates the "Banco" dropdown, used as a manual fallback. Some
parsers need extra context the PDF doesn't print (e.g. `BanamexParser` needs a year, since the
statement only prints "DD MES" per row) — `crear_parser` (`app/logica.py`) tries
`parser_cls(ano_estado_de_cuenta=anio_respaldo)` and falls back to `parser_cls()` on `TypeError`,
so a parser only needs that constructor param if it actually uses it. `BanamexParser.extraer()`
then tries to **self-correct** that year from the PDF's own cover page ("Fecha de corte" /
"Periodo" both print the full year in plain text) before processing any transaction lines — the
constructor value (`anio_respaldo`, the current year, computed with `datetime.now()`) is only the
fallback if detection fails.

There used to be a manual "Año" field in the UI for this fallback (added after a real bug: the
user was reusing the app across statements from different months without updating it, silently
mis-dating transactions — fixed at the time by adding the auto-detection above). Once
auto-detection made the field redundant in the common case, the user explicitly asked to remove
it from the UI (2026-09-20) **after being told the trade-off**: if `BanamexParser`'s cover-page
detection ever fails on a future PDF (unexpected formatting, unreadable page 1, or a bank whose
parser doesn't implement year auto-detection at all), there is no UI way to correct the year
anymore — it silently falls back to the current year, and the only fix is code-level (pass a
different `ano_estado_de_cuenta` explicitly, or debug why detection failed), not something the
user can type into the app. Known gap the field wouldn't have fixed anyway even when it existed:
if a statement's period crosses a calendar year boundary (e.g. Dec 15 – Jan 14), every transaction
gets the single detected year (the cutoff date's year) — December rows would be wrong. Not yet
seen in practice; if it comes up, detection needs to move from once-per-document to
per-transaction (using the month within the block to decide which side of the boundary it's on).

Similarly, the "Formato de fecha" UI field was removed in the same pass — `BaseParser` now
declares `formato_fecha: str = "%d/%m/%Y"` as a class attribute (overridable per subclass)
instead, since every extractor already needs to know its own bank's date format to write its
regex in the first place, so hardcoding it there is strictly more reliable than depending on the
user re-typing the right `strptime` format string per load. No known real bank needs to override
the default yet — both `BanamexParser` and `BanamexTdcParser` already normalize `fecha_texto` to
`DD/MM/AAAA` internally.

**Auto-detection, so the user doesn't have to pick the bank manually**: `BaseParser` has optional
hooks, all defaulting to "unsupported" so old/simple parsers (`EjemploParser`) don't need to
implement them (the three below, plus `sugerencias_renglon_manual` and
`descripcion_para_categorizar`, described under "Manual row entry"):
- `puede_procesar(ruta_pdf) -> bool` — a cheap, conservative check. `detectar_banco` (`app/logica.py`) tries
  every registered parser's `puede_procesar` against the loaded PDF; if exactly one matches, that
  bank is used and the dropdown is updated to show it. Zero or multiple matches fall back to
  whatever the dropdown is currently set to (ambiguity always degrades to manual, never guesses).
  **The bank name alone is not enough once an issuer has more than one document type**:
  `BanamexParser` (checking) originally matched on bare "BANAMEX" in the first 3 pages, which
  worked until `BanamexTdcParser` (credit card) was added — both documents say "BANAMEX"
  somewhere, so that check alone made every Banamex PDF match both parsers (ambiguous, silently
  losing auto-detection for both). Fixed by requiring a structural marker unique to each document
  *type*, not just the issuer: checking requires "BANAMEX" **and** the transaction table header
  "FECHA CONCEPTO RETIROS" (the TDC statement has no such column); TDC requires only "PAGO MÍNIMO"
  (checking has no minimum-payment concept; "BANAMEX" isn't selectable text on a TDC statement) and
  excludes INVEX. When adding a second product for a
  bank you've already written a parser for, go back and tighten that parser's `puede_procesar`
  the same way — don't assume the existing check is still selective enough.
- `extraer_info_cuenta(ruta_pdf) -> (alias, ultimos_4) | (None, None)` — reads the account alias
  and last-4-digits off the cover page so the user doesn't retype them per statement (see the
  "Account info" bullet under Sincronizador below for the hard rule on never keeping the full
  account number in memory past the `[-4:]` slice).
- `advertencias() -> list[str]` — non-fatal warnings about the *last* `extraer()` call, e.g. a
  line that structurally looks like a transaction (right position, right prefix) but whose
  content couldn't be read as text (see the "row rendered as an image" lesson in
  [docs/decisiones/parsers.md](docs/decisiones/parsers.md)). `App._al_leer_pdf` surfaces these in the load summary and a
  messagebox so the user knows to check that row by hand — it's a hint, not a recovery mechanism;
  nothing gets reconstructed automatically.

All the hooks are best-effort: on no match/exception they return the "unsupported"/empty
sentinel and the app silently falls back to whatever the user already has in the manual fields —
never a hard failure, never a silently wrong guess presented as certain.

**Desktop Gmail tab REMOVED (2026-11-27, Mario: Gmail is read in the cloud now, see "Gmail read in the cloud too")**: `app/pestana_gmail.py` and the "Gastos recientes (Gmail)" tab are gone; `sync/gmail_gastos.py` stays as a CLI (`python -m sync.gmail_gastos --dias 3 --subir`) and "Sincronizar a Supabase..." still uploads the rules/cities via `sync/gmail_nube.py`. The history below describes the old tab. **"Gastos recientes (Gmail)" tab (2026-10-04)**: `PestanaGastosGmail` in `app/pestana_gmail.py` drives
`sync.gmail_gastos.revisar_gmail()` (the CLI `main()` is now a thin wrapper over it; expected
problems are `ErrorGastosGmail` subclasses with Spanish messages). Its work runs in a background
thread via `correr_en_hilo` (`app/hilos.py`): the worker never touches widgets, it posts
progress/result/error to a `queue.Queue` that the UI drains with `after(100)` (Tkinter isn't
thread-safe), and `al_progresar`/`al_terminar`/`al_fallar` run on the UI thread. **Since
2026-10-08 "Cargar PDF..." and "Sincronizar a Supabase..." use the same helper** (they used to
freeze the window: glyph decoding, and network calls): `cargar_pdf` only does the file dialog and
then runs `leer_estado_de_cuenta` (`app/logica.py`: detect bank, extract, account info, warnings
→ suggestions, transform + categorize, recover manual rows/categories from the previous JSON —
no tkinter) in the thread; `_al_leer_pdf` fills the UI. `_marcar_ocupado` disables Cargar
PDF/Guardar/Sincronizar and shows "Leyendo …"/"Sincronizando…" meanwhile, restoring the previous
summary on failure. Use `correr_en_hilo` for any future long task. Google libraries are imported lazily inside
`crear_servicio_gmail`, so the app opens without them. "Revisar automáticamente al abrir" (off by
default, stored in `data/gastos_correo/preferencias.json`) passes `permitir_autorizar=False`: it
never opens a browser on startup, and shows problems in the tab instead of popups.
**Gmail quota (2026-10-04, real 403 "rateLimitExceeded" with a 90-day window)**: `revisar_gmail`
lists ids (`listar_ids`) and only downloads the ones not already in `data/gastos_correo/`
(`leer_mensajes`); saved ones are re-categorized locally from their stored `establecimiento`
(`recategorizar_guardados`), so a new rule still fixes old charges without re-fetching. Every Gmail
call uses `execute(num_retries=REINTENTOS_GMAIL)` (googleapiclient's exponential backoff on 429/403
rate limits). If it still fails mid-read, `LecturaInterrumpida` carries what was read, it is saved,
and the user sees `LimiteDeGmail` (Spanish) instead of a raw HttpError.
**One pass over the saved days (2026-10-10)**: `_recategorizar_y_leer` re-categorizes and returns
every saved charge in the same read, and `revisar_gmail` builds its summary from that (it used to
re-read every day file with `cargar_gastos_recientes(limite=10**9)`); `cargar_gastos_recientes`
reads newest-first and stops at `limite`.
**Full-history load (2026-10-07, user's request)**: the desktop tab's "Días hacia atrás" box was capped at 90
(now `MAXIMO_DIAS_GMAIL` = 3650) and there was a **"Cargar todo el historial..."** button (removed 2026-10-08 at the user's request once the initial load was done; the CLI below remains) that called
`revisar_gmail(None, subir=True)` — `dias=None` searches Gmail without `newer_than` (`consulta_gmail`; CLI:
`python -m sync.gmail_gastos --todo --subir`). Because it can be thousands of messages and minutes, `leer_mensajes` now
calls `guardar_lote` every `LOTE_GUARDADO` = 50 messages (days + debits written as it goes, so closing the app or a
quota error only loses the last batch; Gmail lists newest first, so a partial load fills recent months first) and just
running it again continues where it stopped (saved ids are never re-downloaded). **Upload is incremental**
(`subir_todos`): with years of history it used to re-send one upsert per day file on every check; it now skips files whose
sha256 equals the last *successful* upload (`data/gastos_correo/_estado_subida.json`, failed files are retried;
`forzar=True` / `python -m sync.gastos_correo --forzar` re-sends everything, e.g. after deleting rows in Supabase by
hand) and returns only the files it tried. **Changed days travel together (2026-10-08)**: they are
grouped into calls of up to `MAXIMO_POR_LLAMADA` = 500 rows without splitting a day across calls
(before: one call per day — hundreds on a full-history load); a failing call marks all its days
failed (retried next time), an invalid day fails alone without being sent, and a `mensaje_id`
repeated in one call is sent once (Postgres rejects the whole call otherwise, error 21000). The dashboard's `obtenerGastosCorreo` no longer limits to 60 days: it pages
1,000 rows at a time ordered by fecha, hora **and id** (PostgREST's per-query cap).
**Gmail read in the cloud too (2026-11-20, Mario: "desarrollar la conexión con gmail para que haga la extracción de correos que hace la
herramienta de escritorio")**: Supabase Edge Function `supabase/functions/revisar-gmail/` (deployed by `funciones.yml` to the PERSONAL
project, `--no-verify-jwt`; the service_role key is injected by Supabase). `avisos.ts` is a faithful TS port of `parsear_aviso` /
`parsear_debito` / `a_gasto` / `ciudad_de` / `categorizar` (tested in `avisos.test.ts` with the same synthetic HTML as the Python tests;
**change both when the notice format or a rule changes**). `index.ts` = `revisar_gmail(3, subir=True)`: refresh token → list
`newer_than:3d` → download only ids not in `gastos_correo`/`gmail_omitidos` (debit notices: id only) → upsert on (user_id, mensaje_id)
without `evento_id` → log a row in `gmail_revisiones` (30 days kept). When the rules hash changes it recategorizes every saved row
(like `recategorizar_guardados`). `comparar: true` re-reads the window and diffs it field by field without saving (verification).
Callers: pg_cron every 15 min (`privado.disparar_revision_gmail` → pg_net with `x-cron-secreto`, secret generated in the migration,
URL written by `db-migrate.yml` because it carries the project ref; the CI Postgres has no pg_cron, the migration skips it there) or a
user JWT (only that user's connection). Data: migration `20261120030000_gmail_en_la_nube.sql` — `privado.gmail_conexiones` (client
id/secret + refresh token, never readable through the API; RPCs `conectar_gmail`/`desconectar_gmail`/`estado_conexion_gmail` with
privado definer + public invoker wrappers, `conexiones_gmail`/`validar_cron_gmail` service_role only), `gmail_revisiones` (select
`usuario_efectivo()`), `gmail_omitidos` (service_role only); tested in `supabase/tests/aislamiento_gmail.sql`. Rules and city codes
live in `preferencias` (`reglas_categorizacion`, `ciudades_correo`), uploaded with the token by `sync/gmail_nube.py`, which the desktop
calls after every Gmail check with upload and every "Sincronizar a Supabase..." (best effort). Front: `EstadoGmail.tsx` at the top of
"Por correo" (`lib/gmailNube.ts`, tested): last check, failures (expired permission → reauthorize in the desktop app), pending
uncategorized/city codes, "Revisar ahora".
**Reconnect Gmail from the dashboard (2026-11-20, Mario: "no quiero que la autorización sea en desktop, también quiero que sea a través
del dashboard si es que expira")**: Edge Function `supabase/functions/gmail-oauth/` (pure helpers in `oauth.ts`, tested;
`verify_jwt = false` because Google comes back with a GET). POST with the user's JWT + `origen` → a one-use 15-min `state` in
`privado.gmail_oauth_estados` and Google's consent URL (gmail.readonly, offline, prompt=consent); GET ?code&state → exchanges it with a
**Google "Web application" OAuth client** (function secrets `GMAIL_WEB_CLIENT_ID`/`_SECRET`, set by `funciones.yml` from GitHub secrets;
missing → 503; redirect URI = the function URL, registered in Google Cloud) and saves the connection with origen 'dashboard', then
redirects to the dashboard `?gmail=conectado|cancelado|sin_permiso|error#finanzas`. Return origins are allowlisted (`sitioPermitido`:
the two Pages projects + their deploy subdomains + localhost; `GMAIL_SITIOS_PERMITIDOS` adds more). Migration
`20261120050000_gmail_autorizacion_web.sql`: `gmail_conexiones.invalida` (set by revisar-gmail on `permiso_invalido`, cleared on a
successful token or reconnect; the cron skips invalid ones) and `.origen`; `conectar_gmail` (desktop) now returns boolean and does NOT
replace a valid connection with another refresh token (the desktop uploads on every sync and could overwrite the dashboard's with a stale
one); `sync/gmail_nube.conectar_gmail_web` returns `ya_conectado`. Front: `EstadoGmail` shows "Conectar/Reconectar Gmail" (`necesitaConectar`) and reads
the `?gmail=` return once (`leerResultadoOauth`, then `replaceState`; on success it runs a revisión). Google's consent screen must be "In
production": in "Testing" refresh tokens expire after 7 days. Tested in `aislamiento_gmail.sql`, `oauth.test.ts`, `gmailNube.test.ts`.

**Debit notices are not expenses (2026-10-06, user's decision)**: "Retiro/Compra con cuenta
Banamex" notices from a debit account (`"Cheques M.N. ***123"`, `"CTA PRIORITY BNM M.N. ***123"`)
have amount/date but **no Establecimiento** — not even whether it was an ATM withdrawal or a purchase.
They used to be reported as "no se pudieron leer" (14 real ones). `parsear_debito` recognizes them
(account line `M.N. ***<digits>`, which card notices don't have); they're saved apart in
`data/gastos_correo/debitos.json` (never uploaded, never summed as gastos) so they aren't
re-downloaded, and the tab shows "N retiro(s)/compra(s) con tu cuenta de cheques (débito) por $X: no
se suman como gastos". `leer_mensajes` now returns `(avisos, ilegibles, debitos)`; `leer_avisos`
keeps its 2-tuple. City codes: the bank truncates the city to 3 letters (or sends the billing
city/phone for online charges, e.g. `+14`, `866`, `Ams`); the user confirmed 35 mappings in their
gitignored `ciudades.json`, online ones as "En línea".
**Upload uses the user's own session (user's decision, 2026-10-04)**: `sync/gastos_correo.py`
signs in with `SUPABASE_EMAIL`/`SUPABASE_PASSWORD` (`sincronizador.crear_cliente_autenticado`) and
upserts `gastos_correo` on `(user_id, mensaje_id)`, sending `user_id` explicitly. The original
design (anon key + `INGESTA_CORREO_SECRETO` + `ingestar_gastos_correo()`/`ingesta_correo`, meant for
a cloud scheduled task without the password) was dropped in
`20261004230000_gastos_correo_escritura_con_sesion.sql`, which adds the insert/update/delete RLS
policies and drops that function and table. If an unattended cloud uploader is ever wanted again,
it needs a new design — don't resurrect the anon-callable function without thinking it through.

**Dashboard "Gastos recientes" tab = month calendar (2026-10-04, user's request)**:
`GastosCorreoTab.tsx` used to be one collapsible `<details>` row per day; it is now `CalendarioGastos`
(a Sunday-first month grid, `semanasDelMes`/`desplazarMes`/`tituloMes` in `lib/gastosCorreo.ts`).
Each day with charges keeps exactly what its collapsed row showed — movimientos · tarjetas and the
day total (compact amount only on narrow screens) — and clicking it opens `PanelDia` (same header +
`TablaResumen` + `TablaDetalle`) *directly under that day's week row*; clicking the open day closes
it, only one day is open at a time, and the most recent day starts open (as the most recent row did
before). ‹ › move between months that have charges (the tab loads every `gastos_correo` row, paged; see "Full-history load" below). Selection survives month changes but its panel only shows in its own month. The phone
layout (cells collapse to number + compact total) was not verified in a real narrow viewport.
**Heat colors (user's request)**: each day's cell is tinted green → yellow → red by its total
(`colorCalor`: HSL hue 120 → 0, mixed 30% into `--surface-1` with `color-mix` so text stays readable in
light and dark; the amount is printed in every cell, color only reinforces). The scale is
`posicionEnEscala`: **logarithmic** between the cheapest and the most expensive day of *all* loaded
days (not just the visible month) — linear would paint everything green next to one $15k day — and all
days equal → 0.5. `LeyendaCalor` shows the gradient with those two amounts. **"Descargar Excel"** in
the day panel header (`lib/exportarGastosDia.ts`, dependency `write-excel-file`, loaded with a dynamic
`import()` so it's its own ~20 KB-gzip chunk) downloads `gastos-AAAA-MM-DD.xlsx` with three sheets:
*Resumen* and *Detalle* (what the screen shows, subtotals and styling included) and *Movimientos* (one
plain row per charge — the one to filter/pivot). Amounts are real numbers with a `"$"#,##0.00` format
(zeros left empty like on screen); the date column is ISO text so the browser time zone can't shift it.
`hojasDelDia()` builds the sheets without downloading, which is how it was checked (zip opened, sums
compared) — the actual "Guardar como" was not exercised.

**"Gastos recientes" has two sources (2026-10-07, user's request)**: `GastosRecientesTab.tsx` puts a
`Segmentado` ("Por correo | Por estado de cuenta", same pill as QQQ's; now its own file) over the
tab; it opens on "Por correo", which is exactly the view above (the calendar shell moved to
`CalendarioMensual.tsx` — generic over `ResumenDia`, with `renderPanel` — and the table pieces to
`TablasGastosDia.tsx`/`lib/gastosUI.ts`, no behavior change). **"Por estado de cuenta"**
(`GastosEstadoCuentaTab.tsx`, `lib/gastosEstadoCuenta.ts`) builds the same days from `transacciones`
(no new query; whole history, month `<select>` when >4 months, opens on the latest day). Differences,
all by the user's choice: columns are **cuentas** (`cuentas.alias`), not card endings; no hora/ciudad
(detail has descripción, tarjeta Titular/Adicional, evento); **only cargos of credit-card accounts whose
categoría is not hidden add up** to the day total, the heat color, the Resumen and Detalle tables —
abonos, **everything of the non-TDC account (Priority, `MovimientoDia.esDebito`; user's correction the
same day: its movements are shown but never counted)** and hidden categories (default:
`categoriasExcluidasPorDefecto`, i.e. Pago TDC/traspasos) go in a separate "No suman al total" table with the reason, and
the cell shows "+N sin sumar"; a day with only those has no heat color ("sin gasto"). **Own "Ocultar
categorías y eventos" row** (2026-10-08: events added at the user's request; a hidden event's cargos go to "No suman"
with the reason "Evento oculto", don't count in the day total/color/averages, and a refund of a hidden event doesn't mark the day
"Abono"; **hidden by default: ALL events** (user's request 2026-10-09; the pills only exist to bring one back).
The state stores what the user *re-showed* (`EstadoVista.eventosVisibles`, tab key `"gastos-correo"`), and
the hidden set is derived (`eventosOcultosPorDefecto(existentes, visibles)`), so an event created later is
hidden too; the collapsed summary shows them as a count ("· Pago TDC, 3 eventos") (collapsed disclosure, independent from the Resumen's; stored in
`estadosPorPestana["gastos-correo"].categoriasOcultas`, `null` = default). Cell badges: one per
non-TDC account with movements that day ("Priority", `nombreCorto`) and "Abono" when there are abonos
of non-hidden categories (a card payment is not income). `$0` cargos (Invex V2 echo lines) are
dropped. **The chosen month/day is shared between the two sources** (`VistaCalendario`, state lives in
`GastosRecientesTab`, `CalendarioMensual` is controlled): switching keeps the month, clamped for display
to the other source's range (correo may start later than the statements) without overwriting the choice, so going back
returns to it. The correo data is fetched **once per dashboard session by `Dashboard`** (`hooks/useGastosCorreo.ts`,
2026-10-11, user's report "la pestaña tarda en cargar"): it starts in the background as soon as the initial load finishes,
together with a prefetch of the tab's chunk, and is passed down as `filasCorreo`/`onCambiarFilasCorreo`. Before, the tab
itself fetched every notice (~3,800 rows, several pages) each time it was opened, since leaving the tab unmounts it;
measured in Playwright with mocked Supabase (300 ms latency): 1.4–1.9 s to see the calendar → ~0.4 s first time, ~0.1 s
after. New notices uploaded while the dashboard is open show after a page reload. The daily-goal provider
(`ProveedorMetaDiaria`) likewise wraps the Dashboard's tab area, so the goal is read once per session. A "Datos hasta:" line shows each cuenta's last date (⚠ after 45 days) because statements
arrive weeks late — an empty day after that date means "not loaded", not "no spending". The day panel
has **inline "Editar"** per movement (categoría/comercio/evento + "Quitar evento", same functions as the
bulk editor, then `recargarTransacciones`; same non-durable-against-reprocessing caveat) and its own
Excel (`lib/exportarGastosEstadoCuenta.ts`, `estado-de-cuenta-AAAA-MM-DD.xlsx`: Resumen, Detalle,
"No suman" when applicable, Movimientos with a "Suma al total" Sí/No column). Checked with a
throwaway harness and synthetic data (sums, hidden-category toggle, month select, editor, workbook
built); not checked in a real phone-width viewport. **Possible correo match (2026-10-08, user's request — a light version of the old "phase 2")**: clicking a movement row in the
statement view opens a floating, tooltip-style card (`CoincidenciaFlotante.tsx`, fixed-position next to the click, closes with
Esc / outside click / × / scroll or resize) with the correo notice that probably is the same charge, or says why there's none.
`lib/conciliarCorreo.ts` matches **exact amount to the cent and date ±1 day** (`TOLERANCIA_DIAS`); there is no shared id between
the two sources, so it's a hint ("posible coincidencia"), not a reconciliation. Rules: only TDC **cargos** (correo notices are
credit-card only; Priority/abonos get an explanatory message) and notices in MXN; **one-to-one** (a notice pairs with a single
charge — two identical charges and one notice don't both claim it; same-day pairs are assigned before ±1-day ones; ties by
fecha/hora/id) with `otrosCandidatos` shown as "hay N avisos más…"; computed over ALL transactions, not the visible days, so
hiding a category/event never changes which notice a charge gets. Rows with a match show a ✉ mark; unmatched rows still open the
card with the reason (no notice that amount/day, notices only start on <date> and the charge is older, still loading, load error).
The correo data is the one `GastosRecientesTab` already loads (passed down as `gastosCorreo`/`errorCorreo`); the row click is a
context (`ContextoCoincidencia`) so the description cell is a button (keyboard) and "Editar" stops propagation. **Still not
done on purpose**: a combined view that fills the days after the last cutoff with correo data, and persisting/confirming matches.

**Events on correo notices, inherited by the statement (2026-10-10, user's request: categorize as soon as the charge happens, reuse it when the statement arrives)**:
`gastos_correo.evento_id` (FK to the same `eventos` catalog; migration `20261010120000_gastos_correo_evento.sql`; the desktop upload upsert doesn't send it, so
re-uploading a day keeps it). In "Por correo" the day panel has checkboxes + an "Asignar evento" block (`AsignarEventoDia.tsx`, shared with "Por estado de cuenta": type/pick an event,
"Asignar a N", "Quitar evento", "Seleccionar todo el día") calling `asignarEventoAGastosCorreo` (queries.ts, same `buscarOCrearId("eventos")` + `porLotes`);
`GastosRecientesTab` keeps the raw rows and derives the notices with `useMemo`: `GastoCorreo.evento` is resolved by `filaAGastoCorreo(fila, eventos)` from
`evento_id` against the already-loaded `eventos` catalog (since 2026-10-10; it used to be a nested `eventos(nombre)` per row), so assigning first refreshes the
catalog (`onActualizado([])`, a brand-new event) and then patches `evento_id`. **Inheritance is manual and never overwrites**: `eventosHeredables` (conciliarCorreo.ts) lists statement
movements WITHOUT an event whose matched notice HAS one; `HerenciaDeEventos` (GastosEstadoCuentaTab) shows the counts per event, a list of each charge (date · descripción · cuenta · monto ← correo date/time/comercio · evento; added 2026-11-03, user's question "¿de qué día son estos cargos?") and a "Heredar eventos" button with
inline confirmation, the match card (`CoincidenciaFlotante`) offers it per movement, and event cells show a muted "↳ evento" hint. Events are hidden by default in this view,
so inherited cargos stop adding to the day until the event is re-shown (the success message says so). The match is still only a hint (amount + ±1 day), hence the confirmation.
Covered by `conciliarCorreo.test.ts` (`eventosHeredables`, `filaAGastoCorreo`); the UI was confirmed working by the user in the real dashboard (2026-10-11).
**Correo notices in Eventos + reverse match in "Por correo" (2026-11-19, Mario: "agrega con otro color los gastos … por correo que aún no tienen su confirmación con los gastos por estado de cuenta" and "en … por correo, también haz la validación de si ya fue aceptado el gasto en por estado de cuenta")**:
`avisosPendientes(transacciones, gastos)` (conciliarCorreo.ts, tested) runs the same one-to-one `conciliarConCorreo` over ALL transactions; a notice
WITH an event and no matched cargo is pending, unless its date is ≤ `corte` = the oldest last-movement date of the TDC accounts in use (cards
whose last movement is > `DIAS_TARJETA_INACTIVA` = 90 days behind the newest are ignored): those are `descartados` (the cargo most likely came with
another amount — FX, tip — so adding them would double count). Matched notices whose cargo has NO event are only counted as `porHeredar` (a note
points to "Heredar eventos"). `conPendientesPorEvento` adds `porCorreo` to the evento chart's points (an event with only notices appears too);
`IngresosGastosPorDimensionChart` `conPorCorreo` draws it in `--series-3` STACKED at the end of the orange gastos bar (Mario, same day: "que sea como columna apilada en la barra naranja"), one label "$gastos + $X = $total al día" (or "$X por correo"); category/comercio
click-filters apply to notices by their own names. The evento chart is ordered most recent → oldest by each event's LAST CARGO
(`ultimoCargoPorEvento`: statement cargos and pending notices; abonos only when there's no cargo; `ordenarPorUltimoCargo`) and pages 8 at a
time (`paginar` prop: "‹ Más recientes · 1–8 de N · Más antiguos ›"; Mario, same day: "paginación para ver todos los eventos"). `EventosTab` gets `gastosCorreo` from `Dashboard` (`useGastosCorreo` rows resolved with
`filaAGastoCorreo`) and lists the pending notices in a collapsible table. Reverse: `GastosCorreoTab` gets `transacciones`/`onActualizado`;
`cargosPorAviso` inverts the matching, the detail table has an "Estado de cuenta" column (✓ cuenta / Pendiente), the day header says
"N de M en estado de cuenta", and a row click opens `CargoFlotante` (CoincidenciaFlotante.tsx: the matched cargo, offering to pass the notice's
event to it; or why there is none, using `ultimoDiaTarjetas`). Checked in Playwright with synthetic data (1100 dark / 390 light, no overflow).
**Same bulk "Asignar evento" in "Por estado de cuenta" (2026-10-10, user's request)**: the block is the shared `AsignarEventoDia.tsx` (props: ids of the day, selection, count already
with event, existing events, `onAsignarEvento(ids, evento|null)`, `idLista`, `nota`), placed at the END of the day panel (below the detail and "No suman" tables, as in "Por correo").
Checkboxes (`CeldaSeleccion`, click doesn't open the match card) are in both tables; "Seleccionar todo el día" covers summed and non-summed movements. It saves with
`actualizarCategoriaComercioYEvento(ids, {evento})` / `quitarEventoDeTransacciones(ids)` then `onActualizado(ids)`; the note reminds that events start hidden (their cargos stop adding
to the day). Panels carry `key={fecha}` so the selection resets per day. Confirmed working by the user in the real dashboard (2026-10-11).

**Weekly daily-average vs. goal (2026-10-08, user's request: "el objetivo es tener un gasto diario de 1000")**: under each
week row of the calendar (both sources; `FranjaSemana` in `CalendarioMensual.tsx`, math in `lib/metaDiaria.ts`) a strip
shows the week's range (Sunday–Saturday, may cross months — the grid only draws the in-month days but the average uses all
7), the **average spend per day**, a bar filled to the goal (default `META_GASTO_DIARIO` = $1,000, user-editable — see below; tick at 100%, green below / red
above, up to 150%), the difference in words ("✓ $200 por debajo" / "▲ $143 sobre la meta" — never color alone) and the
week total. A day with no movements *inside the known range* counts as a $0 day; days outside it are not counted:
`resumenDeSemana(fecha, totales, primera, corte)` counts only days between the first loaded day and `fechaCorte`, so the
current week (or the one after the last statement) averages its known days and says "(N días)" instead of looking cheap.
`fechaCorte` is **today** for "Por correo" (notices arrive almost live: no notices = a real $0 day) and the **latest
loaded movement date** for "Por estado de cuenta" (statements arrive weeks late). "Spend" is exactly each day's total
shown in the cell (so for statements: TDC cargos of non-hidden categories only, Priority/abonos excluded). **The same strip also shows the whole
month's average** (2026-10-08, user's request; blue border, above the weekday header, for the month on screen, "(N días de M)"
while the month is still partial; `resumenDeMes`/`resumenDeDias`) — it counts the month's days within the same
first-day..`fechaCorte` range, so a month spanning the cutoff averages only its known days. The goal **is editable and saved (2026-10-11, user's request)**: "Meta: $X de gasto al día · Cambiar" above the strips (`MetaEditable`, shared by both sources through `ProveedorMetaDiaria`/`useMetaDiaria` — context in `hooks/metaDiariaContexto.ts`, loaded once per dashboard session) writes the row `meta_gasto_diario` of the new `preferencias` table (`user_id`, `clave`, `valor jsonb`, RLS own-rows, migration `20261011120000_preferencias.sql`, grants for `authenticated`/`service_role` per the 2026-10-30 rule; `lib/preferencias.ts`), so it survives sessions and is the same on phone and laptop. `META_GASTO_DIARIO` = $1,000 is now only the default (and what "Restablecer" returns to); `parsearMeta` accepts "$1,500"/"1 200.50", >0 and ≤ `META_MAXIMA` (tested). Until the saved goal is read the strips aren't drawn (a flash of the wrong green/red); if reading fails the default is used and a red note says so; a failed save keeps the old goal and shows the error. Confirmed working by the user in the real dashboard (2026-10-11). The goal is not a per-source setting. Covered by `lib/metaDiaria.test.ts` (Vitest: week boundaries, partial weeks, first week, no countable days)
and checked in the browser with synthetic data (cutoff per source, over/under).

**Main window layout (2026-10-04, user's request to improve look & usability)**: `_construir_ui`
packs the header (`_construir_encabezado`: bank → "Cargar PDF..." → "Inspeccionar PDF...", rules on
the right; account row below) and the footer (`_construir_pie`: summary, totals as three "cards" —
cargos, efectivo, abonos; "neto" was removed 2026-10-05, unused — and the Guardar/Sincronizar buttons) **before** the notebook, which
gets `expand=True`. Keep that order: when the notebook was packed first, a small window squeezed the
Guardar/Sincronizar buttons to empty slivers. The table has scrollbars, right-aligned amounts with
thousands separators, zebra rows (`_rayar_tabla`, recomputed after sorting), red text for
uncategorized rows, green text for abonos (2026-10-07; an uncategorized abono stays red), yellow background for manual rows, click-to-sort headers (`_ordenar_tabla` only
reorders the view; iids stay = index in `self.transacciones`), an empty-state label, and
"Agregar renglón manual..." next to Editar/Eliminar (enabled only when a manual row is selected).
Colors live in the `COLOR_*` constants at the top of `app/main.py`; the native "vista" theme is kept.
Compact sizing (2026-10-05, user's request): Segoe UI 9, row height 22. The "Estado de cuenta"
(`origen`) column is no longer shown (still saved in the JSON and synced) — the user doesn't use it.

**`app/` layout (split 2026-10-08; `main.py` was 2,200 lines)**: `main.py` = `App` (main window,
`PARSERS`, colors) + `main()`; `logica.py` = everything without widgets (`leer_estado_de_cuenta`,
`detectar_banco`, `crear_parser`, manual-row/category recovery, `mover_a_procesados_junto_al_pdf`,
`hash_pdf`, `PREFIJO_RENGLON_MANUAL`), tested in `tests/test_logica_app.py`; `ventanas.py` = the
dialogs (`VentanaReglas`, `VentanaInspeccion`, `VentanaRenglonManual`, `VentanaCategoriaManual`);
`hilos.py` = `correr_en_hilo`;
`sugerencias.py` = "Sugerir reglas con Claude..." (flow + window, split out 2026-10-10). Checked
by driving the real app under Xvfb (Python 3.12 + tkinter) with temp folders: a synthetic Invex PDF
with an artificially slow extraction (the window kept processing events), save, reload recovering
a manual category, sync against the in-memory fake client, bad login, unreadable PDF → `errores/`,
every dialog opening, and the Gmail tab with a fake `revisar_gmail` reporting progress.

**PDF read once per load (2026-10-08)**: `parsers/comun.py` holds what the parsers used to copy
(`MESES`, `PATRON_PAGO_MINIMO`, `PATRON_INVEX`) and `textos_iniciales(ruta, n)`: the text of the
first `PAGINAS_INICIALES` = 3 pages, extracted once and cached by (path, mtime, size). Bank
detection tries every parser's `puede_procesar` and then `extraer_info_cuenta` runs — before, each
opened the PDF and re-extracted the same pages (5–6 times per load); `puede_procesar` and
`extraer_info_cuenta` of the three real parsers now read through it (`extraer` still opens the PDF
itself, it needs the page objects). That text can include the full account number, so
`leer_estado_de_cuenta` calls `olvidar_textos_iniciales()` in a `finally` — nothing stays in
memory past the load (the "only the last 4 digits" rule).

**Manual category on PDF-extracted rows (2026-10-05, user's request)**: double-click / "Editar..." on
a row that came from the PDF opens `VentanaCategoriaManual` (several selected rows at once is fine):
it changes only categoría/comercio — fecha/monto/descripción stay as the PDF prints them — and
creates **no rule** (for one-offs like "CIERRE COMPRA DIF" = Apple, where a rule would catch every
deferred purchase). Overrides live in `App.categorias_manuales`, keyed by `(pagina, linea_cruda)` (the
upsert key, unique per document); `recategorizar()` re-applies them after the rules so "Recargar
reglas" never overwrites them; `guardar_procesado` marks those rows `"categoria_manual": true` in the
JSON (the sync ignores that key) and `recuperar_categorias_manuales` restores them when the same PDF
is reloaded. The table shows them as "✎ <categoría>"; "Volver a la regla" removes the override.
A typed manual row still opens its full `VentanaRenglonManual` form.

**Suggestions while typing categoría/comercio (2026-11-07, user's report: "no me salen las opciones conforme voy escribiendo")**:
every categoría/comercio field of the desktop app (`VentanaCategoriaManual`, `VentanaRenglonManual`, `VentanaReglas` — its two
fields became Comboboxes fed by rules + loaded transactions — and `VentanaSugerenciasIA`) calls `activar_autocompletado`
(`app/autocompletar.py`): a borderless list under the combo with the options that CONTAIN the typed text, case- and
accent-insensitive (`filtrar_opciones` in `app/logica.py`, tested; prefix matches first, max 10). Focus stays in the combo;
↑/↓ move, Enter/Tab/click choose (fires `<<ComboboxSelected>>`), Esc closes only the list; Enter with nothing highlighted keeps
the dialog's own Enter (Guardar). Options are read from the combo's `values` on each key, so later `configure(values=…)` works;
the arrow still shows the full list. Checked under Xvfb with Python 3.12 (filter, ↓↓+Enter, Esc, Enter saves); not yet on Windows.

**"Recargar reglas" button (2026-10-04, user's request)**: `App.recargar_reglas` re-reads `reglas_categorizacion.json` (e.g. after Claude or the user edits it outside the app) and, if a statement is loaded, runs `recategorizar()` and reports how many rows changed and the uncategorized count before → after — no restart needed. Refuses while `VentanaReglas` is open (that window works on its own copy and "Guardar y cerrar" would overwrite the reloaded file); an unreadable JSON keeps the previous rules.

**Categorization rule order matters — first match wins** (`categorizar()`): a more specific pattern
must come before a generic one that it contains (e.g. `"SU PAGO INTERBANCARIO"` before `"PAGO
INTERBANCARIO"`). `VentanaReglas` has "▲ Subir / ▼ Bajar" buttons (2026-09-26) because new rules are
appended at the end, where a specific rule would never win; before that, reordering meant editing
`reglas_categorizacion.json` by hand.

**Bank parsers — current rules** (the full history, with the real statements that forced each
detail, is in [docs/decisiones/parsers.md](docs/decisiones/parsers.md); read it before changing a
parser or writing a new one):
- **Writing a new parser**: `extract_tables()` often finds nothing (no vector gridlines) — be ready to
  use `extract_text()` + grouping by a leading date. Process the document as one flat stream of
  `(pagina, linea)` (transactions and sections cross page breaks). When the statement has a running
  balance, derive cargo/abono from the balance delta, never from the description. `puede_procesar`
  needs a marker unique to the *document type*, not just the bank name, and must be verified on the
  real anonymized dump ("Inspeccionar PDF..."); a selectable-looking bank name may be an image. A
  line that looks like a transaction but can't be read becomes an `advertencias()` entry plus a
  `sugerencias_renglon_manual()` entry — never a guess. Before blaming "rendered as an image", check
  whether a too-strict regex anchor is the cause (Banamex TDC anchors end with `[\s.]*$`).
- **`banamex.py` (checking)**: sign from the saldo delta; year from the cover ("Fecha de corte"/
  "Periodo", fallback = current year; a Dec→Jan period would mis-date December); detection =
  "BANAMEX" + "FECHA CONCEPTO RETIROS"; warns on blocks that never close, blocks before "SALDO
  ANTERIOR" and a block open at the end.
- **`banamex_tdc.py` (every tier: Platino, Beyond, Conquista)**: one class; printed `+` = cargo, `-` =
  abono; rows `DD-mon-AAAA DD-mon-AAAA CONCEPTO ±$monto` (own `MESES`, not locale `%b`), plus the
  older 2024 format (`procesar_linea_2024`: no year, no `+`, two-line foreign-currency rows, only the
  "Detalle de Operaciones" section). Multi-line `PAGO INTERBANCARIO` blocks become `"PAGO RECIBIDO
  <concepto>"` (so the generic outgoing-transfer rule doesn't win); the one-line `"SU PAGO
  INTERBANCARIO"` is handled by a rule placed before the generic one. Tier: keyword list
  `TIPOS_TARJETA_CONOCIDOS`, then last 4 in `TIPOS_POR_ULTIMOS_4` (statements since 2024-10 don't
  print the tier; this list and `ROLES_TARJETA_CONOCIDOS`, `CIUDADES_CONFIRMADAS`,
  `NOMBRES_TARJETA`/`ORDEN_TARJETAS` stay in the code — user's decision, 2026-10-09); an unknown card
  falls back to "TDC Mensual". The courtesy line `"SU ABONO...GRACIAS"` becomes `"PAGO TDC <TIER>"`,
  and **each tier needs its own rule** in `reglas_categorizacion.json`. `tarjeta` = Titular/Adicional/
  Digital from `PATRON_SECCION_TARJETA` section headers. Detection = "Pago mínimo" and **not** INVEX
  ("BANAMEX" isn't selectable text there). Image-rendered rows and headers are decoded by
  `parsers/glifos.py` (bitmap fingerprint → character, no OCR; an unknown glyph leaves the warning —
  label its `_huella()` to add it); `descartar_ya_capturadas_a_mano` keeps a previously typed manual
  row over the newly decoded duplicate.
- **`bbva_debito.py` (BBVA debit, e.g. Tarjeta Nómina; 2026-11-20, Mario sent an anonymized dump, no real PDF tested
  yet)**: rows `DD/MES DD/MES DESCRIPCION monto [saldo_oper saldo_liq]` + 0..N detail lines (reference, tracking key,
  CLABE, beneficiary) appended to the description until the next row; page headers/footers ("La GAT", "BBVA MEXICO,",
  "Av. ", "No. de Cuenta"…) skipped, "Total de Movimientos" ends the table. Year per row from "Periodo DEL … AL …"
  (handles Dec→Jan). Sign = delta of the operation saldo from "Saldo Anterior"; rows without saldo are grouped until
  the next one and the unique sign combination that explains the delta wins (else a keyword hint + warning). Checked
  against "TOTAL IMPORTE CARGOS/ABONOS" (warning if off). Detection = "BBVA" + "DESCRIPCION REFERENCIA CARGOS ABONOS";
  alias "BBVA Nómina"/"BBVA Débito", last 4 from "No. de Cuenta". Desktop only (the browser lector lives in the
  ordenatulana repo). Tests: `tests/test_bbva_debito.py`.
- **`invex_tdc.py`**: two formats for the same product, tried per line. V1 `DD-Mon-AAAA DD-Mon-AAAA
  CONCEPTO CIUDAD ±$MONTO` (`+` = cargo); V2 `DD/MM/AAAA CONCEPTO $MONTO[ CR]` — **a trailing "CR"
  = abono, no marker = cargo** (easy to invert). V2 `$0.00` echo lines are kept. Card sections: V1
  prints the role; V2 only `************1234 NAME`, so `ROLES_TARJETA_CONOCIDOS` maps last 4 → role
  (unknown → the last 4). Detection = "INVEX" + "Pago mínimo" (whether "INVEX" is always selectable
  text is still unconfirmed). Alias is the fixed `"Invex TDC"`; last 4 from the masked card line.

**Manual row entry** (`VentanaRenglonManual` in `app/ventanas.py`) is the other half of the
"transaction row rendered as an image" gap above — `advertencias()` only *flags* the unreadable
row, it can't recover it, so the "Agregar renglón manual..." button (next to "Inspeccionar
PDF...") lets the user type one in by hand: fecha, descripción, monto sin signo, tipo, and an
optional página (fill it in from the `advertencias()` message if you know which page it was on;
defaults to `0` otherwise). Requires a PDF already loaded — `App.ruta_pdf_actual` — because a
manual row still needs to belong to a document for `origen`/sync purposes; it does *not* require
that the extractor found any real transactions first. **Defaults come from the parser
(2026-10-02, user's request):** `BaseParser.sugerencias_renglon_manual()` (optional hook, default
`[]`, parallel to `advertencias()` — one `SugerenciaRenglonManual(fecha_texto, pagina, tarjeta)`
per warning that points at a missing transaction; `banamex.py`, `banamex_tdc.py` and `invex_tdc.py`
fill it next to each `_advertencias.append`) feeds `App.sugerencias_renglon_manual` (dates
converted to ISO with the parser's `formato_fecha` by `leer_estado_de_cuenta` in `app/logica.py`). The dialog's *Fecha* is an editable combo
listing those dates (first one preselected; today if the parser flagged nothing), choosing one
prefills *Página* and *Tarjeta*, and saving a row consumes its suggestion and jumps to the next.
*Tarjeta* is an editable combo (`(sin tarjeta)`, Titular, Adicional, Digital, plus any `tarjeta`
already in the load, e.g. Invex V2's last-4 fallback). **Categoría/comercio** are editable combos
(options from the load + the rules) pre-filled by `inferir_categoria_comercio()`
(`transform/categorizador.py`) every time the description changes: current rules first, then loaded
transactions with the same description, then loaded ones whose description *or `linea_cruda`*
contains the typed text (≥3 chars, case- and whitespace-insensitive), most frequent
`(categoria, comercio)` pair winning. The text first goes through the parser's
`descripcion_para_categorizar()` (optional `BaseParser` hook, identity by default): parsers that
rewrite a description *before* categorizing must do the same for typed rows, or what the PDF prints
never matches the rules — `BanamexTdcParser` maps the `"SU ABONO...GRACIAS"` courtesy line to
`"PAGO TDC <TIER>"` (tier stored in `_tipo_tarjeta_documento` by `extraer()`), which is exactly the
unreadable-image row this dialog exists for (typing it used to infer nothing, since the readable
equivalents in the load only carry the original text in `linea_cruda`); the dialog reaches the
parser through `App.parser_actual`; once the user edits either combo by hand it stops
being re-inferred, and leaving them empty saves the row uncategorized. Because the category of a
manual row is no longer purely rule-derived, `App.recategorizar()` and `recuperar_renglones_manuales`
keep a manual row's existing categoría/comercio when no rule matches it (a matching rule still wins;
extracted rows are unaffected and still go uncategorized when their rule disappears). (Before this,
the dialog only ever applied `categorizar()` with no way to choose — "add/edit a rule instead".) `pagina`
defaults to `0` and `linea_cruda` is built as `f"(manual) {fecha} | {descripcion} | {monto} |
{tipo}"` — distinct per entry so it can't collide with a real extracted line, and unique enough
across manual entries in the same document to not collide with each other on the sync upsert's
`(documento_id, pagina, linea_cruda)` constraint. The row is a plain `TransaccionCanonica`
appended to `self.transacciones`, so it flows through totals/validation/export/sync identically
to an extracted one — no special-casing anywhere downstream. Two rules added 2026-09-26: (1) two
*identical* manual rows (same fecha/descripción/monto/tipo, e.g. two unreadable identical tolls)
get `" (2)"`, `" (3)"`… appended to `linea_cruda`, same as `_desambiguar_renglones_duplicados` does
for extracted rows — otherwise the upsert rejects the whole document; (2) reloading a PDF recovers
its manual rows from its previous `data/procesados/<hash>.json` (`recuperar_renglones_manuales` in `app/logica.py`,
recognized by the `PREFIJO_RENGLON_MANUAL = "(manual) "` prefix, re-categorized with the current
rules) — before, reloading to recategorize and re-saving silently dropped every row the user had
typed in. **Editing/deleting manual rows (2026-10-02, user's request)**: manual rows show in yellow in the table (`manual` tag); double-click or "Editar renglón manual..." reopens `VentanaRenglonManual` with `editando=` (prefilled, "Guardar cambios" replaces the row in place, found by identity), and "Eliminar renglón manual" removes it after a confirmation. Extracted rows are refused (they come from the PDF — fix the rule instead). An edit **keeps the original `linea_cruda`** on purpose: with `pagina` it's the upsert key, so re-syncing updates the already-synced row instead of leaving the wrong one plus a new one (stale rows are never deleted); changing `pagina` does change the key, so that case warns. Deleting an already-synced manual row leaves it in Supabase — the confirmation says to remove it by hand there. Changes persist only after "Guardar archivo procesado".

**"Sin categorizar" tab (added 2026-09-26)** — the transaction table area is now a `ttk.Notebook`
with two tabs: "Transacciones" (the `Treeview` that always existed) and "Sin categorizar", a
plain read-only `tk.Text` listing the *unique* descriptions (not every occurrence — pasting the
same "UBER" fifty times over doesn't help) of transactions whose `categoria` is `None`, one per
line, plus a "Copiar todo" button (same `clipboard_clear`/`clipboard_append` pattern already used
by `VentanaInspeccion`). User's explicit request: they'd been taking screenshots of the table to
paste into a chat with Claude asking for a categorization proposal — this replaces that with a
plain-text list they can copy directly. `App._refrescar_sin_categorizar()` is called from inside
`_refrescar_tabla()`, so it's already implicitly kept in sync everywhere that method already runs
(after `cargar_pdf`, and after `recategorizar()` — which `VentanaReglas` calls on close) without
needing new call sites. Deliberately just descriptions, no categoria/comercio/monto columns — the
point is a minimal paste-ready list, not a second view of the table (that's what the other tab is
for).

**"Sugerir reglas con Claude..." (2026-10-08, user's request: stop pasting the list into a chat)**:
same tab. `transform/sugerencias_ia.py` (no tkinter, tested in `tests/test_sugerencias_ia.py`) runs
**Claude Code's CLI** headless (`claude -p --output-format json --tools "" --strict-mcp-config`,
prompt on stdin, `cwd` = a fresh empty `tempfile.TemporaryDirectory` so it loads no CLAUDE.md and has
nothing to read, `CREATE_NO_WINDOW`). **No tools (2026-10-10)**: `ARGUMENTOS_SIN_HERRAMIENTAS` —
verified against the real CLI that with `--tools ""` a "read this file" request comes back as plain
text in one turn, nothing runs; MCP servers from the user's config are ignored. Timeouts:
`TIEMPO_MAXIMO_SEGUNDOS` = 600 per request, `TIEMPO_MAXIMO_INSTALACION` = 900 for the install — the user chose it over the Anthropic API (per-use
cost, breaks the $0 budget) and Ollama (weak at Mexican merchants/RFCs): it uses their Claude
subscription. `buscar_claude` also checks `~/.local/bin` and `%APPDATA%\npm` because the app is
opened from a desktop shortcut (`pythonw -m app.main`) that may not inherit a console's PATH. What
leaves the laptop: the unique uncategorized descriptions + all current rules (as style examples) —
same as pasting into the chat — **with every run of 8+ digits masked to `****` + its last 4**
(`enmascarar_numeros`, `PATRON_NUMERO_LARGO`; SPEI descriptions can carry a CLABE or account number;
an RFC like `010927SA5` has only 6 digits in a row and is kept, since it's the best pattern). The
answer is matched back by the masked text, so each proposal keeps the real description. The prompt encodes the user's conventions (literal distinctive
pattern/RFC, existing categories, bank movements comercio = categoría except Domiciliación, GBM →
"GBM", **null when unsure instead of guessing**). Runs in `correr_en_hilo`; results open
`VentanaSugerenciasIA` (`app/sugerencias.py`, which also holds the whole flow,
`sugerir_reglas_con_ia(app)`; `App.sugerir_reglas_con_ia` only delegates): one row per description, preselected if acceptable and
confidence ≠ "baja"; `problema_de` greys out unknown merchant, pattern not literally in the
description, < `MINIMO_CARACTERES_PATRON` = 4 chars, or duplicate pattern; each row can be edited
below the table, which also shows the note and "también atraparía" (other pending descriptions the
pattern matches). `App.agregar_reglas` re-reads the rules file from disk, places each accepted
rule **right before the rule that currently catches its description** (`insertar_reglas`; none →
appended), saves, recategorizes, enables "Guardar". **Domiciliaciones without comercio count too
(2026-11-27, Mario's report: "TELMEX DOMICILIACION 2 TME 840315KT6MX" was never suggested)**: the
generic `DOMI` rule gives Domiciliación with comercio null, so those rows had a category, never reached
the list, and a `TELMEX` rule appended at the end never won. `falta_comercio` (categoría null, or in
`CATEGORIAS_QUE_PIDEN_COMERCIO` = {Domiciliación} without comercio) decides what goes to Claude; the
"Sin categorizar" text list still shows only uncategorized ones. A same-pattern rule that is shadowed
(`patrones_ocupados`) doesn't block a proposal: it is moved before the winner. Refuses while `VentanaReglas`
is open (same reason as "Recargar reglas"). Not done: the Gmail tab's uncategorized merchants.
**Setup is handled by the app (2026-10-09, user's request: "no que el usuario tenga que estar corriendo
comandos")**: `_ejecutar_claude` raises `FaltaClaudeCode` (not found) or `FaltaIniciarSesion` (CLI
output matches `PATRON_SIN_SESION`: login / API key / authenticat…). `App.sugerir_reglas_con_ia`
then asks and runs `instalar_claude()` in the thread (`npm install -g @anthropic-ai/claude-code` if
npm exists, else Anthropic's official `irm https://claude.ai/install.ps1 | iex`), then
`abrir_inicio_de_sesion()`: `claude` in its own console (`cmd /k`, `CREATE_NEW_CONSOLE`) where the
user logs in via the browser; the app polls the process every second (`after`) and, when that
window is closed, retries the request by itself. Login itself can't be automated (the user's own
credentials, in the browser). Checked with fakes driving the real window (install → login → proposals
→ rule saved); the real install/login was not run from here.

The app can be packaged as a standalone `.exe` via `DashboardFinanciero.spec` (PyInstaller,
`--windowed`, icon from `app/icono.ico` — see README's "Empaquetar como ejecutable"). Build deps
(pyinstaller, pillow) live in `requirements-dev.txt`, not `requirements.txt` — they're not needed
to just run `python -m app.main`. `build/` and `dist/` are gitignored; the `.spec` file is
versioned since it's the build's source of truth.

**Cloud**: Supabase (Postgres + Auth + RLS, sole remote source of truth) + Cloudflare Pages
(frontend hosting) + Cloudflare Access (network-level login gate in front of Pages, additive to
Supabase Auth, not a replacement for it).

**Frontend** (`frontend/`): React + Vite (TS) + Tailwind v4 + Recharts, talks to Supabase directly
via `supabase-js` — no backend server in between. `src/App.tsx` gates on `supabase.auth`
session state (`onAuthStateChange`) and renders `Login` or `Dashboard` — no routing library, just
that one conditional. Every query in `src/lib/queries.ts` (`transacciones` by foreign keys plus
the `categorias`/`eventos`/`documentos(cuentas(alias, bancos(nombre)))` catalogs, joined in the
browser — see "Data loading & writes") is deliberately **not** filtered by `user_id` in code — RLS is the only access boundary, by design, so a bug in
the frontend query can't leak another user's rows. Aggregation (by-month, by-category, running
balance per account) happens client-side in plain functions in `queries.ts`, kept separate from
the React components so they're unit-testable without rendering anything (and are: see Tests).
The README's "Qué muestra" section describes every tab for the user, in Spanish — **update it
when a tab is added, removed or changes what it shows**; it went stale once already (it described
the first dashboard until 2026-10-09).

**"Wiki" tab (2026-10-11, user's request: "una wiki del sitio en donde pueda consultar todo")**: the last tab,
`WikiTab.tsx` (lazy) — an in-app, Spanish, user-facing version of this file + the README: architecture,
security, data flow, data model, how every indicator/alert/tab is computed, editable things and their
durability, constants, deploy, limitations, glossary. Content is plain JSX in `src/wiki/contenido.tsx`
(`SECCIONES`: id, grupo, titulo, cuerpo) built from the small components in `src/wiki/piezas.tsx` and the
diagrams in `src/wiki/diagramas.tsx` (added 2026-10-11, user's request "más visual": `Flujo` steps,
`Ramas` one-to-many + optional join, `Decisiones` linear yes/no trees, `Capas` nested layers,
`DiagramaRelaciones` table cards with "→ tabla" FKs, `SemanaEjemplo`; all HTML boxes, horizontal from
`md` and vertical on phones, no fixed-coordinate SVG; the top border color says where a step runs —
laptop/nube/navegador/externo, always with its name written too, `LeyendaLugares`). Almost every
section opens with a diagram. The search box matches every word against each section's text extracted
with `textoDe` (accent- and case-insensitive, `normalizar`), which walks children **and every prop value**
(arrays/objects included, so diagram data is searchable) except `PROPS_SIN_TEXTO` (className, style, …). Each section has a link `#wiki-<id>`
(`replaceState`; opening the site with such a hash starts on this tab). **Keep it current like the README**:
when a tab, rule, formula or constant changes, update its section and `ULTIMA_REVISION`. Tested in
`src/wiki/contenido.test.ts` (unique ids, search sees tables/notes) and checked in a browser (desktop
light/dark, 390 px).

**Charts**: `IngresosGastosChart` (ingresos vs. gastos por mes) and "ingresos y gastos por
categoría / comercio / evento", which since 2026-10-08 are ONE component,
`IngresosGastosPorDimensionChart` (`dimension` prop; it replaced three near-identical
`GastoPor{Categoria,Comercio,Evento}Chart` files), fed by the generic `agruparPor(transacciones,
claveDe)` in `queries.ts` (`categoriaDe` / `comercioDe` / `eventoDe`). Top-8 horizontal bars,
cross-filter. Only categoría folds the rest into a non-clickable "Otros" (`plegarResto`);
comercio and evento have **no** "Sin comercio/evento" bucket and no fold: they are optional by
design (only rules that explicitly set a comercio populate it — see the `comercio` bullet earlier
in this doc), so `claveDe` returns null and those transactions are skipped rather than lumped
into a noisy catch-all the way `categoriaDe()`'s `SIN_CATEGORIA` fallback does for categories.
(The comercio chart was added 2026-09-20, replacing an earlier `TendenciaSaldoChart` — see below.)

**Resumen tab = former Resumen + former Indicadores, merged (2026-09-26, user's request)**:
`VistaResumen.tsx` is the single view for the "Resumen" tab *and* every non-credit-card account tab; the separate
"Indicadores" tab/`IndicadoresTab.tsx` is gone (its presentational pieces live in
`IndicadoresUI.tsx`: `Tile`, `Delta`, `Tabla`; calculations stay in `src/lib/indicadores.ts`).
Tabs: Resumen, Categorías y Comercios, Gastos recientes, then one per remaining account (e.g.
Priority), Trading, Wiki. **Tarjetas de crédito (all TDCs in one comparison tab), Eventos and
Shophunters are sections INSIDE the Resumen tab** (2026-10-11, user's request: "debajo y funcionando
como la pestaña de trading que tiene selectores"): a `Segmentado` "Resumen | Tarjetas de crédito |
Eventos | Shophunters" above the content (`seccionesResumen`/`seccionResumen` in `Dashboard`, kept
when switching tabs; an option disappears with its data and falls back to Resumen). Their ids and
per-tab `EstadoVista` keys didn't change (`vistaActiva` = the section while on Resumen). The merge unified three controls whose **scopes
differ on purpose** (user chose each one explicitly) — keep them this way:

- **Period (applies to everything)**: `rangoMeses` "Desde/Hasta" month `<select>`s over months with
  data → `resolverPeriodo` → a list of months (no filter = last 3 *complete* months; one side empty =
  that single month). There is no longer a `mes`/`anio` cross-filter: clicking a month bar in
  `IngresosGastosChart` sets the period to that month, clicking a year (Meses/Años toggle,
  `VistaTiempo`) sets it to that year's first..last month *with data* (`rangoDeAnio`, so missing
  months don't average in as $0); clicking the same bar again resets to the default. That chart is
  the one that *chooses* the period, so it highlights the period (`resaltados`, others dimmed)
  instead of being trimmed to it. Its toggle is "13 meses | Todo | Años" (`VistaTiempo` =
  `"recientes" | "meses" | "anios"`); **the default is "13 meses"** (2026-10-03, user's request):
  the current month plus the 12 before it, widened back to the period's first month if the chosen
  period starts earlier so the highlight never falls off the chart; "Todo" is the whole history. Indicators count only the period's
  months, average over the period's month count, and compare against the immediately preceding
  period of the same length (Aug vs. Jul). Deliberate exceptions that look outside the period:
  recurring expenses (6 months ending at the period's last month — needs history; charges with an
  `evento` are skipped, an event is a one-off by definition), the 12-month savings rate shown as
  long-run context, the "vs. your previous monthly average" reference (up to 12 months before the
  period, only months since the first statement), and `FlujoNetoChart` (≥12 months ending at the
  period, period highlighted). The old 3/12-month average KPI tiles (`StatTile`,
  `calcularPromedios`) were removed — the period-based tiles replace them.
- **Ocultar categorías (applies to everything)**: one pill row; `categoriasOcultas` is removed from
  the whole history *before* anything else (`ocultarCategorias`). Defaults to hiding transfers
  between the user's own accounts (`categoriasExcluidasPorDefecto`: names matching
  `pago tdc|entre cuentas|traspaso` — paying the card from checking would otherwise count as both
  expense and income). The default is stored as `null` in `EstadoVista` and resolved at render
  (`categoriasOcultas ?? categoriasOcultasPorDefecto` in `Dashboard`) — storing a copy at state
  creation caused a real bug twice (the first change to *another* field created the state from
  empty and silently re-counted "Pago TDC"). The pill list derives from the raw transactions so a
  hidden category never disappears from its own toggle. Hiding vs. click-isolating the same
  category cross-clears (`alternarCategoriaOculta`/`seleccionarCategoria`). The bulk editor's search
  is exempt from hiding.
- **The "Meses cubiertos con tu saldo" and "Categorías gastando más de lo normal" tiles were removed from `VistaResumen` (2026-10-11, user's request: not needed)** — in every tab; `calcularIndicadores` still computes `mesesDeCobertura` (unused by the UI now) and the "Categorías al alza" table below stays.
- **Click filters / cross-filter, Power BI style (detail only)**: `Filtros` = categoría, comercio,
  cuenta, tarjeta, evento (pill rows + chart clicks, chips to clear). They filter the *spending
  detail*: category/comercio charts, the transactions table, the Sankey, gasto hormiga
  (`calcularGastoHormiga`), categorías al alza (+ sparklines), and the income-vs-expenses chart.
  They do **not** filter the financial-health indicators (hero savings rate, net flow, average
  spend, recurring, `FlujoNetoChart`) — a savings rate of just "Comida" means
  nothing; `calcularIndicadores` gets the hidden-categories set but never `filtros` (a note under
  the chips says so). `aplicarFiltros(transacciones, filtros, excluir?)` — `excluir` (a key or an
  array) is the cross-filter trick: each chart is computed with every *other* active dimension but
  not its own, so it still shows the other options to click. Non-selected marks dim to ~0.3 via
  `<Cell fillOpacity>`. The "Otros" fold of the category chart is not clickable.

**"Shophunters" tab (2026-10-09, user's request)**: the same `VistaResumen` as the Resumen (same period /
hide-categories / click-filters / bulk editor, own per-tab state under key `"shophunters"`), fed only with
the transactions whose **event name contains "shophunters"** (`lib/shophunters.ts`, case-insensitive, so
"2026-08 Shophunters", "2026-09 Shophunters" and any future "2026-10 Shophunters" enter by themselves).
It is the last option of the Resumen selector (after "Eventos") and only appears when at least one such transaction exists. **It has no
"Tasa de ahorro" hero card** (user's request 2026-10-09: it's only an event's spending, savings makes no sense
there) — `VistaResumen` takes `sinTasaDeAhorro` and `Dashboard.renderVistaResumen` passes it for this tab only; the
indicator tiles were removed too (all of them, in this tab) (user's request 2026-10-10; `sinTarjetasIndicadores`, same pattern; the detail sections below stay). Because every
movement here has an event, the "recurring" block and the alert kinds that skip events (price changes, new
subscriptions, unusual charges) are naturally empty; the "Evento" pill row lists just the Shophunters events.

**The Shophunters bar chart carries the averages** (2026-10-09, user's request: the same three lines as the
Categorías y Comercios chart): `VistaResumen` takes `conPromediosEnGrafica` and passes it to `IngresosGastosChart`
(`conPromedios`), which becomes a `ComposedChart` and draws, over the *gastos*, the 3-month moving average and the
flat averages of the last 3 and last 12 months. Their name + value sit in a column on the right, like QQQ's level
labels, but inside the SVG: `EtiquetasPromedios` uses Recharts' `useYAxisScale` / `usePlotArea` hooks, so each label
lands exactly at its line's height with no hand-computed pixels (labels closer than 30 px are pushed apart with a
leader line); the chart reserves `ANCHO_COLUMNA` of right margin. On a phone there is no room, so the lines keep their
names in the legend instead. Only in the month views (not "Años"). **What counts** (`lib/promedios.ts`, tested): only
complete months (the current month is half-loaded and would drag the averages down) and **only months from the first
month with spending** (an event that started in August must not average ten empty months as $0); so with two months
of data both flat averages are the same and the 3-month moving average (and its label) appears from the third month.

**Same label style on the "Categorías y Comercios" chart** (2026-10-10, user's request: "homologa este estilo"):
`GastoConPromedioMovilChart` now writes its three lines' name + value in the right-hand column too, instead of the
bottom legend (which keeps only the bars). The column is one shared component, `EtiquetasPromedios.tsx` (Recharts
`useYAxisScale`/`usePlotArea`), with its measures in `lib/promedios.ts` (`ANCHO_COLUMNA_PROMEDIOS`,
`ALTO_ETIQUETA_PROMEDIO`), used by both this chart and the Shophunters bar chart. Phones keep the legend. **Same averages
rule too** (user's follow-up, 2026-10-10): both charts use `promediosDesdeElPrimerGasto` (`lib/promedios.ts`): months
*before the first month with spending* are ignored (a new category/comercio/event doesn't average empty months as $0 — the
12-month average of something that started 4 months ago is over 4 months), while a $0 month *after* the first spending
counts; the 3-month moving average starts once there are 3 months since that first spending. The chart no longer uses
`PuntoGastoConPromedioMovil.promedioMovil` from `indicadores.ts` (it recomputes its own line). The month click-filter
still works with the extra right margin (checked).
**The 3-month moving average has NO label in that column** (user's request 2026-10-10: its value equals "Promedio últimos 3 meses" at the last point, so it only repeated it) — its line stays on both charts; labels are only the 3-month and 12-month flat averages (phones still list all three in the legend).

**Filter layout (2026-10-03, user's request — "se ve amontonado")**: the Resumen's pill rows live in
one card, `PanelFiltros.tsx` (presentational only; every click handler stays in `VistaResumen`):
click filters (Cuenta/Tarjeta/Evento) as rows with an aligned label column (label above the pills on
a phone), then, below a divider, a collapsed-by-default "Excluir del análisis" disclosure whose
header lists what is currently excluded (hidden categories + discarded events, e.g. "· Pago TDC")
and expands to the Categorías/Eventos exclusion pills. Same behavior as the old separate rows —
only the layout changed. Active-filter chips stay above the card.

**"Categorías y Comercios" tab handles income-only selections (2026-10-02)**: its first chart
(`GastoConPromedioMovilChart`, monthly total + 3-month moving average) used to sum only cargos, so
picking a category that is all abonos — e.g. "Transferencia recibida" — showed $0 every month.
`ladoDominante(transacciones)` (in `indicadores.ts`) returns `"ingreso"` only when the filtered
selection has abonos and **no** cargo at all, otherwise `"gasto"` (so a mixed category, or no
filter, behaves exactly as before); that `lado` flips the series to ingresos (blue bars, "Ingreso
mensual", title "Ingreso mensual y promedio móvil de …") and also makes the "mayores" table list
the largest abonos instead of cargos. `PuntoGastoConPromedioMovil.gastos` was renamed `monto`
since it now holds either side. Not touched: the two "Ingresos y gastos por categoría/comercio"
charts, which already plot both series. Related latent bug fixed in the same pass: `Tabla`
(`IndicadoresUI.tsx`) keyed its rows by the first cell (the description), but this tab's top-10
list routinely repeats descriptions (several "UBER…"), so React logged duplicate-key errors and
left stale rows in the DOM when the filter changed — keys now include the row index.

**Click-a-month on that tab's first chart (2026-10-07, user's report: "el clic tipo Power BI no funciona")**: the
monthly bars of `GastoConPromedioMovilChart` are now a cross-filter like the other charts: a click anywhere on a month's
column (chart-level `onClick` + `activeLabel`, not just the thin bar) sets `mes` (local state in `DetalleDimensionTab`),
which narrows the category/comercio bar charts, the "mayores" table and the transactions table to that month; the monthly
chart itself is **not** trimmed (it excludes its own dimension, `transaccionesSinMes`) — the chosen month stays full and
the rest dim to 0.3. Same click again, the "Mes: AAAA-MM ×" chip or "Limpiar todos los filtros" clear it. `lado`
(ingreso vs gasto) is decided without the month so the chart doesn't flip labels.

**"Categorías y Comercios" tab: comercio options follow the category (2026-10-03, user's request)**:
with a category chosen (select or bar click), the "Filtrar por comercio" select in
`DetalleDimensionTab.tsx` lists only the comercios that have movements in that category
(`comerciosDeCategoria`); with no category, all of them. Choosing a category also clears an
already-chosen comercio that has no movements in it (`conCategoria`), so the pair never ends up
empty. The category select itself still lists every category.

**"Tarjetas de crédito" tab (2026-10-03, user's request — replaced the per-card tabs)**: the
credit cards (Invex TDC, TDC Beyond, TDC Conquista, TDC Platino) no longer get one tab each; they
share a single comparison tab, `TarjetasCreditoTab.tsx` (calculations in `src/lib/tarjetas.ts`,
charts in `ComparativoTarjetasCharts.tsx`). A card is an account whose bank name or alias contains
"TDC" (`esTarjetaCredito` — bank names come from the desktop app's `PARSERS` keys, "Banamex TDC"/
"Invex TDC"); the user explicitly asked to keep the checking account out ("no incluyas la
Priority"), so every non-TDC account still gets its own tab with the full `VistaResumen`. "Card"
here means the account/card product (`cuentas.alias`), *not* `transacciones.tarjeta`
(Titular/Adicional/Digital). Contents, all over the same period control as the Resumen
(`SelectorPeriodo`, now shared in `IndicadoresUI.tsx`; default last 3 complete months; stored in
`estadosPorPestana["tarjetas-credito"].rangoMeses`): a 100% bar of how spending splits across cards
with direct labels; a per-card table (spend, purchases, average ticket, change vs. the previous
period of the same length, payments/refunds, top category, 12-month sparkline in the card's color);
monthly spend stacked by card over 12 months with the period highlighted; and spend per category
stacked by card ("para qué usas cada tarjeta", top 8 + "Otras"). **"Gasto" = cargos only**; abonos
(card payments, refunds) are reported separately as "Pagos y abonos" — netting them would cancel
the spending. `$0.00` cargos are excluded from purchase counts (Invex V2 echo lines, see the Invex
parser notes). **Click-filters (added 2026-10-03, user's request —
the first version left them out)**, same Power BI cross-filter as the Resumen and stored the same
way (`estadosPorPestana["tarjetas-credito"].filtros`): clicking a card (distribution bar, table
row, either chart's legend) sets `filtros.cuenta`; clicking a category bar sets
`filtros.categoria` ("Otras" isn't clickable); clicking a monthly bar makes that month the period
(again = back to default), exactly like the Resumen's `IngresosGastosChart`; chips above clear
them. Each view excludes its own dimension (`aplicarFiltros(..., "cuenta" | "categoria")`): the
per-card views (distribution, table, monthly chart) are computed with the category filter but
not the card filter — so with "Comida" picked they compare the cards *on Comida only* — and dim
the non-selected cards; the category chart uses the card filter but not its own, so with a card
picked it shows only that card's categories, with the selected category dimming the rest. A
`TransaccionesTabla` at the bottom lists the period's movements with every filter applied (its
empty message says "nothing matches", not "nothing synced"). Still no category hiding here; for a
card's Sankey/indicators/bulk editor use the Resumen's "Cuenta" pill filter. **Card colors**: categorical
slots 1–4 of the dataviz palette (`--series-1..4`, `colorTarjeta` in `lib/tarjetas.ts`), assigned
by fixed alphabetical order of *all* cards so a card keeps its color across periods; validated with
`validate_palette.js` in both modes (passes adjacent-pair CVD/normal-vision; light-mode aqua/yellow
are below 3:1 contrast, hence the mandatory direct labels + table). A 5th card would fall back to
`--text-muted` — add and validate a `--series-5` rather than cycling hues. **Percentages (2026-10-03, user's
request)**: both bar charts' tooltips list each card's amount *and* its share of that row (month or
category) plus the row total (`TooltipPorTarjeta`); the monthly chart labels each segment's share of
its month *only* inside the highlighted period months and only when the segment is ≥12% and big
enough to fit (selective labels, per the dataviz skill — not a number on every bar; on a phone the
bars are too narrow, so the tooltip carries it); the category chart puts one "amount · % of the
period's card spend" label at the end of each bar. In-segment label text is near-black on every
fill — measured ≥4.5:1 against all four card colors in both modes, white dropped to 2.2:1 on light
yellow. **Recharts gotcha**: `<Bar>` drops zero-size bars *before* handing them to `<LabelList>`, so
the `index` a custom label `content` receives is the position in that filtered list, not in the
data array — one card at $0 in some month shifted every later label to the wrong row. Labels here
use `valueAccessor` to receive their row's `etiqueta` and look the row up by name; and the
category end-label hangs off the last card *with an amount* in that row (the last card in the list
may be $0 there and not drawn at all).

**Alertas automáticas (2026-10-03, user's request)**: `AlertasPanel.tsx` sits at the very end of
`VistaResumen`, after the bulk editor (moved there from above the hero savings rate at the user's
request, 2026-10-03) (so the Resumen and every non-TDC account tab get it); calculations are pure
functions in `src/lib/alertas.ts` (`calcularAlertas(visibles, periodo)`). Same scope as the health
indicators: period + hidden categories/discarded events, **never the click filters**. Five kinds,
phrased as sentences: (1) savings rate changed ≥2 pts vs. the previous period, explained by
whichever moved more — spending (naming the category with the biggest change) or income — always
listed first; (2) *possible* duplicate charge: same account + comercio (or description) + amount +
day — "possible" on purpose, identical Televia tolls are legitimate; (3) subscription price change:
per comercio, only months with exactly one charge (a supermarket with several charges a month has no
"price"), two equal previous charges (±2%) then one in the period that differs by ≥3% and ≥$10 but
≤50% (a bigger jump is a different purchase, not a price change); (4) new subscription: comercio
first seen in the last 3 months, ≥2 single monthly charges of the same amount; (5) unusual charge:
≥$1,000, ≥3× the category's median **and** above its max over the 12 months before the period, with
≥6 historical charges (top 3). Charges with an `evento` are skipped by 3–5 (one-offs by definition);
$0 cargos (Invex V2 echo lines) never alert. Rest sorted "revisar" → "favorable" → "info", then by
pesos at stake; 4 shown, "Ver N más". Tones carry icon + text label (⚠ Revisar / ✓ Buena noticia / ℹ
Para saber), never color alone. "Ver movimientos" sets the alert's comercio/categoría click filter.
Subscriptions/price changes only see what the rules tag with `comercio`, same as recurrentes.

**"QQQ / TQQQ" tab, renamed "Trading" on 2026-10-11 (2026-10-02, user's request)** — technical analysis for trading, unrelated to
the personal finances; it only lives in this dashboard to keep everything in one place, so it
doesn't touch Supabase or the transactions and shows even with no synced data. Daily candles (10
years) come from `frontend/functions/api/cotizaciones.ts`, a **Cloudflare Pages Function** (free,
same domain → behind the same Cloudflare Access, no CORS problem) that proxies Yahoo Finance's
public, unofficial chart endpoint — no API key; whitelisted to `SIMBOLOS_PERMITIDOS` so it isn't an
open proxy. The upstream fetch uses `cf: { cacheTtl: 300, cacheEverything: true }` (2026-10-08) so
Cloudflare's edge cache serves repeat requests for 5 minutes instead of hitting Yahoo every time
(public data, same for everyone; ignored in `npm run dev`). **Faster open (2026-11-12, Mario: "la opción de trading tarda unos segundos en cargar")**: the seconds were the two 10-year Yahoo downloads behind `/api/cotizaciones` (the indicators/patterns take ~35 ms, the chunk ~30 KB gzip). The Function now also keeps the processed JSON in `caches.default` for 5 min (per data center; skipped where it doesn't exist), and `obtenerCotizaciones` saves each series in `localStorage` (`cotizaciones:<símbolo>`); `VistaTecnica` starts from `cotizacionesGuardadas` so a returning visit paints the last data at once while "Actualizando…" fetches the new one (tested in `cotizacionesGuardadas.test.ts`). For it to deploy, `deploy.yml` runs `wrangler pages deploy dist` with
`workingDirectory: frontend` (wrangler picks up `functions/` from its cwd); in `npm run dev`,
`vite.config.ts` mounts the same handler as middleware. If Yahoo ever changes/blocks it, only this
tab shows an error. Indicators are pure functions in `src/lib/tecnico.ts` (SMA and EMA 20/50/200 — one toggle per type, SMA on and EMA off by default, user's request 2026-10-16 —, Bollinger
20/2, Wilder RSI 14 and ATR 14, MACD 12/26/9, drawdown, QQQ-vs-TQQQ comparison table with beta
and "3× QQQ vs real" leverage decay — its base-100 and drawdown charts were removed at the user's
request, 2026-10-02, only the table remains), computed over the full 10 years and then trimmed to the
visible range so the SMA 200 has history from the first visible day. UI in `AnalisisTecnicoTab.tsx`
(price/volume/RSI/MACD charts synced with `syncId`; since 2026-10-16 the MACD is taller and sits in the price card under the volume, user's request "ver las 2 gráficas en la misma pantalla", and the RSI (14, 70/50/30 lines, last value in its header) is a third panel under it, same card, user's TrendSpider example; 2026-10-17: "MACD"/"RSI" toggles (`capas.macd`/`capas.rsi`, on by default), and each panel shows its parameters + current values in the header and a pill with the last value on the right axis (`etiquetaEnEje`), RSI with Sobrecompra/Sobreventa labels and a shaded 30–70 band; candles only up to 1 year — beyond that they're
1–2 px wide). Colors reuse palette slots 1–4: up/down polarity = series-1/2 (like
`FlujoNetoChart`), period colors shared by SMA and EMA (`lib/medias.ts`): 20 = series-5 (magenta, validated with 1–4 in both modes, 2026-10-16), 50 = series-3, 200 = series-4; SMA solid, EMA dashed. Readings are
phrased as indicator states, never as buy/sell recommendations. **Measure a range (2026-10-17, user's request, like the iOS Stocks app)**: dragging on the price chart (mouse, or one/two fingers; Pointer Events on its wrapper, `touch-action: pan-y`, capture only once it moves so plain clicks still reach patterns/levels) shows both dates, the close-to-close change and % (`medirRango`), green/red vertical lines + dots (`--status-good/critical`, ▲/▼ in the text), and hides the tooltip; it disappears on release (user: no click-click mode). The candle under the pointer is `indiceEnX` (band scale with candles, point scale with the line only — Recharts' `combineRealScaleType`).
**Support/resistance levels (2026-10-08, user's request, from a reference image)**:
`calcularNiveles` (`tecnico.ts`, tested) works on the last `SESIONES_NIVELES` = 126 sessions of the
*full* series (not the visible range, so zooming doesn't move them): pivots (high/low of ±5
sessions) clustered within 0.75 ATR into zones (min half-width ±0.25% of price); resistance = the
nearest zone above the close, or the 6-month high when the price is at highs; supports below =
"inmediato" and "intermedio" (two nearest) and "estructural" (most touches among the rest, ≥2);
SMA 50 / SMA 200 become "Soporte mayor"/"Soporte largo plazo" (or resistance if above) and absorb a
pivot zone within 0.5 ATR. Drawn as dashed `ReferenceLine`s (resistance `--status-critical`,
supports `--status-good`, the SMA levels in their own color and only dashed when that SMA layer is
off) plus an HTML label column to the right (`ANCHO_ETIQUETAS`; the volume chart reserves the same
padding so the bars stay aligned). To place labels on the same scale as the lines, `GraficaPrecio`
computes the Y domain itself and passes it with `allowDataOverflow` (otherwise Recharts "nices" the
domain and the pixels drift); `separarEtiquetas` pushes overlapping labels apart. Only levels within
the visible price range ±3% are drawn (a TQQQ support 25% below would squash the chart); all are
listed in the "Soportes y resistencias" table, which is also how a phone sees the names (no label
column there). Toggle "Soportes y resistencias", on by default.
**Fibonacci retracements (2026-10-29, user's request: "como un toggle, por default están desactivados")**: toggle "Fibonacci"
(`capas.fibonacci`, off by default). `calcularFibonacci` (`tecnico.ts`, tested) takes the high/low of the candles of the
**visible range** (changes with the zoom, unlike the levels): 0/23.6/38.2/50/61.8/78.6/100% (`NIVELES_FIBONACCI`); if the high came
after the low (alza) 0% = high, else 0% = low. Drawn as thin dotted `ReferenceLine`s in `COLOR_FIBONACCI` (`--text-secondary`)
with "Fib 38.2%" inside on the left and the price as an `etiquetaEnEje` pill on the right axis (same format as MACD/RSI, user's request); 0% and 100% widen the Y domain in line mode.
**Volume, levels audit and chart patterns (2026-10-08, user's request; branch `feature/patrones-chartistas`)**:
all detection lives in `src/lib/patrones/` and **every parameter is in one file, `config.ts`
(`CONFIG_DETECCION`)** — pivot window (5 each side), ATR period, volume window (20) and threshold (1.5×),
level tolerances (`niveles.*`; `calcularNiveles` moved to `patrones/niveles.ts` and is re-exported by
`tecnico.ts`), quality cut-offs and each pattern's rules. Detectors take the config as a parameter so tests
can vary it. Data: OHLCV already comes from the Yahoo Pages Function (volume included, no key), so no provider
was added. **Volume panel**: bars colored vs. the *previous close* (`PuntoTecnico.alzaDelDia`, blue up /
orange down), the 20-session average line, a dot on days above 1.5× (`volumenAlto`, also said in the
tooltip) and a legend. **Levels are auditable**: each `NivelTecnico` keeps its `pivotes` (date, price,
candle), `velasOrigen` and a `motivo` (distance in % and ATR, touches, SMA coincidence); the "Soporte
estructural" is the floor of the latest lateral range (rectangle detector) when there is one, else the
zone with the most touches. Hovering a label shows the pivot dates (a floating card), clicking pins it and
opens a *Trazabilidad* panel with the exact candles (fecha, OHLC, volumen); the table has a "Pivotes
(fechas)" column and "Ver velas" (phones). **Patterns** (`rectangulo`, `hch` + inverted, `bandera` bull/bear,
`taza` with handle, `murcielago`, `dobles`): all work on alternated fractal pivots; a pattern exists only if
ALL its *obligatory* rules pass (the quality rules never block it, they only set `puntaje` → alta/media/baja
and show as ✓/✗ in the card). H-C-H and double top/bottom require the breakout to be *confirmed by a close*;
rectangle and flag allow "en formación". Detection runs on the **visible range** (user's choice — it changes
with the 3M…10A zoom, unlike the levels) and at most `maximoPorFamilia` = 4 latest per family are kept; chips
enable each family and show "No detectado" (disabled) when none passes. Interpretations worth knowing:
bat tolerance is ±3% *relative* on each ratio, "BC 1.618–2.618" is read as **CD = 1.618–2.618 × BC** (user
confirmed), D = 0.886 of XA measured from A, and its "objetivo" is the 0.618 retracement of A→D; the cup
adds a *round base* rule (`baseRedondaMax`) because a parabola also fits a "V" with R² ≈ 0.94. Drawing is
`components/dibujoPatrones.tsx` (Recharts `ReferenceArea/Line/Dot` from the pivots' dates and prices; labels
in Spanish; rectangle touches are dots without text), cards/panel in `PanelPatrones.tsx`, generic floating
card `TarjetaFlotante.tsx` (also used by the statement↔correo match). Tests: `lib/patrones/*.test.ts` with
synthetic series from `src/test/series.ts` (rectangle, H-C-H both ways, flag both ways, cup, bat, doubles,
and series with no patterns). Not verified in a real phone-width viewport (emulation doesn't apply here).
**Macro EE.UU. section (2026-10-02, user's request)**: a "Análisis técnico | Macro EE.UU." switch at
the top of the same tab. `frontend/scripts/fred.ts` downloads the fixed `SERIES_MACRO` list from
FRED's public `fredgraph.csv` endpoint — no API key (the JSON API needs one) — **with its own
User-Agent: FRED hangs requests that fake a browser UA**. **It can't run on Cloudflare**: first
shipped as a Pages Function (`/api/macro`) and FRED answered **520** to every request from
Cloudflare in production (it works from a laptop or GitHub runner), and FRED sends no CORS headers,
so the browser can't call it either. So `deploy.yml` runs `node scripts/descargar-macro.ts` (Node's
built-in TS type stripping, no extra dependency) before the build, which writes
`public/macro.json` (gitignored) and ships it as a static file; the workflow also runs on a
`schedule` (weekdays 15:00 and 23:00 UTC) and `workflow_dispatch` just to refresh it. On a
scheduled run a total download failure fails the job, so the previous deploy (with yesterday's
data) stays live; on a push it's `continue-on-error` so FRED being down never blocks a code
deploy (the section then shows "todavía no se han generado" until the next run). In `npm run dev`,
`vite.config.ts` serves `/macro.json` by downloading live. A series that fails arrives empty with
its error in `errores` instead of failing the whole file. `src/lib/macro.ts` turns them into tiles (`MacroEeuu.tsx`): Fed target
range + date of its last move, real rate (midpoint − core PCE YoY), 2y/10y yields, 10y−2y curve,
PCE/CPI headline and core YoY, payrolls monthly change, unemployment, initial claims, wage growth,
JOLTS, real GDP, retail sales MoM, Michigan sentiment, VIX. Each tile shows the reference period
(not the release date), the change vs. the previous observation (daily series: vs. the previous
month's close) colored green/red **at the user's request (2026-10-02; the first version was
deliberately neutral)** by whether that move is usually good news for the Nasdaq-100
(`favorableSi` per definition: lower inflation/rates/yields/VIX/wage growth/claims/unemployment,
higher payrolls/JOLTS/GDP/retail sales/sentiment; a Fed cut is green, a hike red; the 10y−2y curve
stays uncolored; "sin cambio" when the change rounds to zero) — the footnote says a very strong
jobs print can read the other way, and a min-max scaled mini trend (~2 years) with a dashed reference (2% target,
0) when relevant. **Clicking a tile (2026-10-02, user's request) opens its history chart**
(`DetalleIndicador` in `MacroEeuu.tsx`) below that group: 1A/2A/5A/10A over `serieCompleta` (FRED
download is 10 years, ~0.4 MB / ~70 KB gzip), bars with blue/orange polarity for changes around 0
(payrolls, GDP, retail sales), a step line for the Fed (tooltip shows the range), a line for the
rest; the 2% target / 0 reference uses `ifOverflow="extendDomain"` (otherwise Recharts silently
drops a reference line outside the data's range). **Next-release dates (2026-10-02, user's request)**: `fred.ts` also
scrapes "Next Release Date" from each non-daily series' FRED HTML page (`SERIES_CON_CALENDARIO`; there's
no keyless CSV for it) and the FOMC decision days (last day of each meeting, current + next year) from
federalreserve.gov's `fomccalendars.htm`; both are best-effort (missing → the tile just shows no
date) and go into `macro.json` as `proximasPublicaciones` / `reunionesFomc`. Each tile shows "Próximo
dato" (the Fed tile "Próxima decisión"; the real-rate tile follows core PCE; daily series say "Se
actualiza cada día hábil"), and when fewer than `DIAS_PUBLICACION_CERCANA` = 5 days remain it's
highlighted with a yellow (`--series-4`) badge plus "hoy / mañana / en N días" text; a box at the top
lists the releases within 5 days grouped by date. Days are counted from the browser's *local* date
(`fechaLocalHoy`, not UTC). **Calendar-only events (2026-10-05, user's request — they missed the
ISM/PMI and the FOMC minutes)**: `eventosCalendario` (`macro.ts`) adds, with no value, the next
**FOMC minutes** (decision + 21 days, from `reunionesFomc`, which now also includes the previous
year so December's minutes show in January), **ISM + S&P Global manufacturing PMI** (1st US
business day of the month) and **services PMI** (3rd business day) — the final S&P Global PMIs come
out the same days; flash PMIs have no fixed rule and aren't listed. Business days skip weekends and
the only federal holidays that can fall in a month's first days (New Year's and July 4 with their
observed day, Labor Day). All three are labeled "estimada" (the Fed can move minutes a day around a
holiday; ISM rarely moves). They appear in the "próximos 5 días" box and in a "Calendario (sin dato
en el tablero)" section. **Their values are not included on purpose**: ISM and S&P Global PMIs are
licensed (ISM pulled its series from FRED in 2016) and no free keyless source was verified — the
cloud sandbox's network couldn't even reach ismworld.org to test a scraper; don't add one without
checking terms and testing it from GitHub Actions.

**"Agente de trading" — a section of the "Trading" tab since 2026-10-11 (user's request: "mueve la pestaña dentro de QQQ/TQQQ y renombra esa pestaña como trading"; `Segmentado` "QQQ / TQQQ | Macro EE.UU. | Agente de trading" in `AnalisisTecnicoTab.tsx`, the agent option only when `incluyeFuncion(EDICION, "agente")`) (first shipped as its own tab 2026-10-11, user's request: "lo único que quiero conectar al dashboard financiero es la gráfica con el saldo que tenga el agente en su cuenta")**: the trading agent is a separate project in its own private repo, `romezamario/trading-agent` (simulation + an Alpaca paper account, never real money); this dashboard only reads it. `AgenteTradingTab.tsx` (lazy, personal edition only — `FuncionPersonal` `"agente"`) fetches `/api/agente-saldo`, a Pages Function (`functions/api/agente-saldo.ts`) that reads `output/balance.json` from that repo's `main` through the GitHub contents API with the env var `GITHUB_TOKEN_AGENTE` (fine-grained PAT, Contents read-only on that repo, set in Cloudflare Pages; in `npm run dev` it's read from `process.env`); **since 2026-11-29 it comes from the GitHub secret `TOKEN_AGENTE`** — GitHub forbids secret names starting with `GITHUB_` — which deploy.yml's secrets loop loads into `dashboard-personal` as `GITHUB_TOKEN_AGENTE`, PR #51; it used to be set by hand on the deleted `dashboard-financiero` project and was lost with it). No token → 503 with a Spanish message the tab shows. `balance.json` format: `{currency, source, strategy, initial_balance, current_balance, goal, updated_at, series: [{date, balance}]}` (written by the agent's `agent/export.py`). Summary math in `lib/agente.ts` (`resumirSaldo`, `fraccionEnEfectivo`, `ordenesRecientesPrimero`, tested). **Positions and executed orders (2026-10-11, user's request: "quiero ver las posiciones ejecutadas")**: `balance.json` may carry optional `positions` (open at the last day: asset, weight, value_mxn, entry_date/entry_price_usd from the buy that opened it from 0, price_usd, price_change) and `trades` (date, asset, side buy/sell, amount_mxn, price_usd, weight_before/after, cost_mxn), written by the agent's `agent/paper.py`; the section shows them as two `Tabla`s (orders newest first) and hides each when absent. **Profit/loss (2026-10-11, user's request: "no veo la ganancia/pérdida")**: sells carry `pnl_mxn`/`pnl_pct`, positions `cost_basis_mxn`/`unrealized_pnl_mxn`/`unrealized_pnl_pct` (all optional); `resumirGanancias` shows realized + unrealized + "tipo de cambio sobre el efectivo" (the remainder: the agent keeps cash in USD), which add up to the balance change. The agent runs itself daily (its "Simulación diaria" workflow, 01:30 UTC, prices from Yahoo/CryptoCompare after Coin Metrics' 2026-05-23 end) and commits `balance.json` to its main. Single series in `--series-1`, dashed reference at the initial balance. Doesn't touch Supabase. Checked in a browser harness with the real file (light, dark, 390 px) and the missing-token error. **Alpaca paper account (2026-10-11, user's question "ya actualizaste las órdenes en el dashboard?")**: the agent now also sends its target weights to an Alpaca **paper** account (trading-agent PR #5) and writes `output/alpaca.json` (equity, last_equity, cash, positions, last 100 orders with Alpaca's status; trading-agent PR #7, refreshed nightly and at the US open/close). `/api/agente-saldo` fetches it in parallel and attaches it as `alpaca` (missing/failed → omitted, section hidden); `SeccionAlpaca` in `AgenteTradingTab.tsx` shows it in USD, as the FIRST block with its own value chart from `historial` (trading-agent PR #8; user's report 2026-10-11 that mixing it with the backtest chart was confusing), followed by a separately titled "Simulación del agente" block, **collapsed by default** (`<details>`, its content only mounted when open so Recharts doesn't measure 0 px; open when there's no Alpaca data; user's "si" 2026-10-11); both charts use `GraficaSaldo` (`resumirAlpaca`, `nombreSimboloAlpaca`, `estadoOrdenAlpaca` in `lib/agente.ts`, tested). Checked in a harness with fixture data built from the first real orders (desktop, 390 px). **"Actualizar" button (2026-10-12, user's request: "un botón de refresh que recupere la última información de alpaca")**: next to the Alpaca block's title; calls `/api/alpaca-en-vivo` (`functions/api/alpaca-en-vivo.ts`), which reads the paper account live (GET only, base URL fixed to `paper-api.alpaca.markets`) with the env vars `ALPACA_API_KEY_ID`/`ALPACA_API_SECRET_KEY` in Cloudflare Pages (**put there by the trading-agent repo itself**, its workflow "Llaves de Alpaca en el dashboard", trading-agent PR #16; this repo no longer loads them, PR #52) and returns the same shape as `alpaca.json` (`armarCuentaAlpaca`, mirrors `estado_cuenta` in the agent's `broker.py`; tested in `lib/alpacaEnVivo.test.ts`). No keys → 503 with a Spanish message shown in red under the title, keeping the saved snapshot. The refreshed data lives only in `SeccionAlpaca`'s state (a reload shows `alpaca.json` again). **Intraday chart (2026-10-12, user's report: "en el broker me sale completo y en el dashboard solo una parte")**: the Alpaca value chart (`GraficaAlpaca`) is fetched live from `/api/alpaca-historial?rango=1D|1M|1A|todo` (`functions/api/alpaca-historial.ts`, `PARAMETROS_RANGO`: 5Min/1H with `intraday_reporting=continuous` because crypto trades 24/7, 1D bars for 1A and `todo` = `period=5A`), with a `Segmentado` selector like Alpaca's (default 1D), a real time axis (`scale="time"`, day ticks at local midnight for 1M), `type="linear"` (no smoothing: don't invent moves between points), and a dashed reference at the range's first value. On failure it falls back to the daily `historial` saved in `alpaca.json` and says so in red. "Actualizar" also refetches the chart. **P&L on Alpaca sells (2026-10-13, user's report: "la posición vendida no me dice si tuvo ganancia o pérdida")**: the orders table has a "Ganancia/pérdida (antes de comisión)" column; `gananciasDeVentasAlpaca` (`lib/agente.ts`, tested) replays the filled orders oldest-first with average cost per symbol (BTC/USD = BTCUSD) and returns null for buys and for sells whose buys fell out of the last-100 list ("Sin costo de compra"). Gross: Alpaca's 0.25% crypto fee is not in the orders. **Impossible points hidden (2026-10-13, user's report: the 1D chart started at ~$199k and fell to ~$99k at 1:10 a.m.)**: that segment came verbatim from Alpaca's `portfolio/history` (our Function passes `equity[]` through), so `descartarSaltosImposibles` (`lib/agente.ts`, tested) walks the live points newest→oldest and drops any that differs >30% from the last accepted one; the chart then says in red how many were hidden. **Gap vs. the original capital (2026-10-14, user's request "en el valor de la cuenta, dame el deficit vs el original")**: the "Valor de la cuenta" card adds the difference vs. `CAPITAL_INICIAL_ALPACA` = US$100,000 in USD and % (`resumirAlpaca.vsInicial`/`vsInicialPct`; Alpaca's API doesn't return the opening capital, so it's a constant).

Per-tab view state (`filtros`, `categoriasOcultas`, `rangoMeses`, `vistaTiempo`) still lives in
`Dashboard`'s `estadosPorPestana: Record<tabId, EstadoVista>`, passed to each view as controlled
props, so filtering in one tab never touches another and a tab keeps its selection when you switch
away and back. The bulk editor inside a per-account tab only *searches* that account's
transactions, but gets the full list via `EditorTransacciones.catalogo` for suggestions, the
destination-account list and the account-change impact count.

The "Categorías al alza" table has a "Tendencia 12 meses" column (`Sparkline.tsx`, hand-rolled
inline SVG fed by `gastoMensualPorCategoria` over the 12 months ending at the period's last month):
context line in `--text-muted`, period months + last point in `--series-2`, each series scaled
0→its own max (shape, not cross-category magnitude), native `<title>` tooltip per month, and an
`aria-label` with every value.

**Removed, then reintroduced: filtering by `cuenta`.** `TendenciaSaldoChart` (2026-09-20, user's
explicit request, no risk flagged — a straightforward swap, not a correction of a bug) plotted one
line per account's running `saldo` over time and was, at the time, the *only* UI source of the
`cuenta` filter dimension — removing the chart made that whole dimension unreachable, so
`Filtros.cuenta` and its `aplicarFiltros` branch were deleted too rather than left as dead code with
no way to trigger it.
**`Filtros.cuenta` came back on 2026-09-25**, alongside the "Per-card tabs" feature below: a "Cuenta:"
pill row in `VistaResumen.tsx` (shown whenever `cuentasConocidas.length > 1`, i.e. in Resumen but not
inside a single account's own tab) gives it a new UI entry point, letting Resumen cross-filter down
to one account without switching tabs. This note was originally left stale after that change — if a
future pass finds `Filtros.cuenta` "unreachable" again, check the "Cuenta:" pill row in
`VistaResumen.tsx` before assuming it's dead code to remove. `TendenciaSaldoChart` itself is still
gone; only the filter dimension returned, through a different UI surface.

Chart colors/specs follow this repo's `dataviz` skill: the categorical palette (blue for ingresos
and magnitude comparisons, orange for gastos) is validated with the skill's `validate_palette.js`
script against CVD and contrast in both light and dark mode before use; category-magnitude
comparisons (gasto por categoría, gasto por comercio) deliberately use a single hue, not
categorical colors, since the axis labels already carry identity. `--series-3`/`--series-4`
(aqua/yellow, palette slots 3–4) were re-added 2026-10-03 for the "Tarjetas de crédito" tab, where
the cards *are* the series — don't add further palette entries speculatively; add (and validate)
them only alongside a chart that needs them.
CSS custom properties for the palette live in `src/index.css`, keyed by role (`--series-1`,
`--text-secondary`, etc.) and redefined for dark via both `prefers-color-scheme` and a
`[data-theme]` override — same pattern artifacts use. If you add a chart, re-run the dataviz
skill's procedure (form → color → validate) rather than picking colors by eye.

**401 with a stale token (2026-11-08, Supabase logs showed documentos/eventos/categorias/transacciones + `soy_invitado` all 401 at once)**:
with only the anon key those tables answer 200 (RLS → 0 rows), so a 401 there means a USER token the server rejects — supabase-js
only refreshes when the BROWSER clock says it expired (laptop resuming, skewed clock, rotated key). `lib/reintentoSesion.ts`
(`crearFetchConReintento`, tested) is the client's `global.fetch`: a 401 on `/rest/v1/` or `/functions/v1/` with a user Bearer →
one shared `refreshSession()` → the call is repeated once with the new token; refresh refused → local `signOut` (login shows);
network error while refreshing → the 401 is returned as is.

**Data loading & writes (reworked 2026-10-08 for latency)**: `Dashboard` holds
`DatosTransacciones` = the raw `transacciones` rows (foreign keys only:
`categoria_id`/`evento_id`/`documento_id`) **plus** `Catalogos` (categorias, eventos, documentos
with their cuenta + banco, fetched separately in parallel), and derives the nested `Transaccion[]`
the rest of the app uses with `armarTransacciones` (same shape PostgREST used to return when the
relations were nested per row — that nesting repeated the same alias/bank JSON thousands of times
and was most of the payload; now every row of a document shares one object). Every list goes
through `obtenerTodasLasPaginas` (also used by `obtenerGastosCorreo`): `.range()` ordered by a
total key (`fecha` **and `id`** — ordering by date alone isn't stable for same-day rows, so offset
paging could return a row twice and skip another at a page boundary), first page with
`count: "estimated"` (cheap, unlike a full `COUNT(*)`), the estimated remaining pages in
parallel, then one at a time while the last page came back full (the estimate can be short).
**After an edit, only the edited rows are re-fetched**: `onActualizado(ids)` →
`recargarTransacciones(ids)` re-reads the catalogs (a new categoría/evento or a document moved to
another cuenta lives there) + those ids, and `reemplazarFilas` swaps them in; `onActualizado()`
without ids reloads everything. **Header "↻ Actualizar" (2026-10-17, user's request: stop reloading the page after a desktop sync)**: `actualizar()` in `Dashboard` re-reads all transactions + catalogs and re-fetches the correo notices (`useGastosCorreo().reintentar`), keeping tab/filters/period; old data stays on screen while loading, a failure shows its own banner and keeps it. A failed reload never unmounts the dashboard: it shows a
"Los cambios se guardaron, pero no se pudo recargar la vista … Reintentar" banner (only the
*initial* load failing shows the full-page error). Errors from PostgREST are wrapped into real
`Error`s (`comoError`) so callers can show their message. Bulk updates
(`actualizarCategoriaComercioYEvento`, `quitarEventoDeTransacciones`,
`actualizarCuentaDeDocumentos`) send ids in batches of 150 (`enLotes`) because `.in("id", ids)`
goes in the URL and hundreds of UUIDs exceeded the server's URL limit; `porLotes` sends up to
`LOTES_EN_PARALELO` = 4 batches at a time. Tabs other than Resumen/per-account are `React.lazy`
(own chunks, downloaded when first opened; `cargarPestana` reloads the page ONCE if a chunk fails
to load — after a deploy Cloudflare no longer serves the previous version's files, so a dashboard
left open would otherwise break on the next tab click; checked by 404-ing a chunk in Playwright) — since 2026-11-14 that helper is `lib/cargarConRecarga.ts` (tested) and `App` also wraps the Dashboard chunk and EVERY espacio view with it (Mario's iPhone showed "Cross-origin script load denied by CORS" opening Salud after a deploy: Cloudflare Access redirects the missing chunk to its login domain); any new lazy chunk must go through it
and Recharts is its own `recharts` chunk
(`manualChunks` in `vite.config.ts`) so it stays cached across deploys. Number/date formatters
live once in `src/lib/formato.ts` (`moneda`, `monedaConCentavos`, `monedaCompacta`, `dolares`,
`compacto`, `porcentaje`, `porcentaje1`, `porcentajeConSigno1`, `decimal`, `decimal2`,
`decimalFijo1/2`, `entero`, `fechaCorta`, `fechaHora`, `dolaresConSigno`, `cantidad`) — no `new Intl.NumberFormat` exists outside that file
(2026-10-10); add a formatter there instead. "Today" is `hoyIso()` / `mesActual()` in
`src/lib/fechas.ts` (browser-local date, not UTC — four modules had their own copy). The card look
is one CSS class, `.tarjeta` (`index.css`, `@layer components`: surface + border + radius), and
chart/tooltip boxes use `estiloTarjeta` / `estiloTooltip` from `src/lib/estilos.ts`. Each lazy tab
is wrapped in `LimiteDeError` (`key` = tab id): a render error shows "Algo falló al mostrar … /
Reintentar" in that tab only instead of blanking the whole dashboard. `localStorage`/`sessionStorage` access
(theme; the open tab, kept in `sessionStorage` so a reload returns to it — leaving the Wiki also clears its
`#wiki-<id>` hash, which used to send a reload from any tab back to the Wiki) is in try/catch (private windows can throw).
Two big files were split (2026-10-10): `AnalisisTecnicoTab.tsx` → charts in `GraficasTecnicas.tsx`
(`nombreFecha`/`zonaRsi` moved to `lib/tecnico.ts`); `GastosEstadoCuentaTab.tsx` → the day panel and
its rows/editor in `PanelDiaEstado.tsx`. **`TransaccionesTabla` renders 100 rows at a time** (`FILAS_POR_TANDA`;
"Mostrar 100 más" / "Mostrar todas", back to 100 when the list changes; sort memoized, component
`memo`): "Categorías y Comercios" has no period filter, so it mounted the whole history — measured
with 8,000 synthetic rows in Playwright: 3.5 s to open the tab and ~72,600 DOM nodes, now 0.18 s and
~1,500 (choosing/clearing a filter 0.4–1.6 s → ~0.1 s). The profile showed layout of that table,
not the calculations, so don't reach for memoizing aggregations first when a tab feels slow. `Dashboard` memoizes the
default-hidden categories and the per-account transaction lists so their identity is stable across
renders — `VistaResumen` memoizes every calculation on those references. `EventosTab`'s own filters
are local component state (unlike the per-tab `EstadoVista`), so they reset when leaving that tab.

`monto`/`saldo` come back from PostgREST as JSON numbers (not the decimal-strings the Python
pipeline uses) — intentional: this is display-only aggregation in the browser, not writing back
to the ledger, and IEEE-754 doubles are exact at personal-finance magnitudes. The "never float"
rule is about the ingestion/storage pipeline (parsers/transform/sync), not every downstream read.

**Bulk editor (`EditorTransacciones.tsx`, added 2026-09-20)** is the frontend's first *write* path
— every other query in `queries.ts` only reads. User searches by a substring of `descripcion`
(`buscarPorDescripcion` — empty search intentionally matches nothing, so the whole table never
lists by accident), checks one or more rows (or "Seleccionar todas las coincidencias", which
selects every match, not just the ones rendered under the `TOPE_RESULTADOS = 100` display cap),
types a new categoría and/or comercio (either blank = "don't touch that field" — there's no UI
for clearing a field to null, only reassigning it), and `actualizarCategoriaComercioYEvento` in
`queries.ts` applies it via `supabase.from("transacciones").update(...).in("id", ids)`. This
relies entirely on the existing RLS `update` policy — same authenticated session as every read,
no new credentials, no service_role, no new migration needed. `categoria` is a special case
because `transacciones.categoria_id` is a FK, not free text: `buscarOCrearId("categorias" |
"eventos", nombre)` does the find-or-create as ONE upsert on the unique `(user_id, nombre)`
(`onConflict: "user_id,nombre"`, `user_id` from its `auth.uid()` default; race-free, one round
trip — it used to be select-then-insert, same as `sync/sincronizador.py`) so typing
a brand-new category name from the browser creates it in `categorias` on the fly, same as the
desktop app does locally. Category/comercio autocomplete suggestions come from
`Array.from(new Set(transacciones.map(...)))` over the already-loaded transacciones — no extra
Supabase query for that. After a successful edit, `Dashboard` re-reads the edited rows (and the
catalogs) from Supabase rather than patching local state by hand, so what's on screen is what
Supabase actually has — see "Data loading & writes".

**Account changes made here are not durable either**: since 2026-10-09 re-syncing a document
moves it back to the account in its JSON (see `_buscar_o_crear_documento` under Sincronizador).

**Known interaction, not a bug**: this write does *not* touch `documento_id`/`pagina`/`linea_cruda`
— the audit trail back to the source PDF line stays intact, per the non-negotiable constraint. But
it also means an edit made here is **not durable against reprocessing the same PDF**: if the user
later reloads that statement in the desktop app and hits "Sincronizar a Supabase..." again, the
upsert on `(documento_id, pagina, linea_cruda)` will overwrite `categoria_id`/`comercio` back to
whatever `transform/categorizador.py`'s current rules produce for that description, silently
discarding the manual edit. This wasn't flagged to the user as a decision to make (unlike the
"Año" field removal) since it's an inherent property of the existing idempotent-upsert design
documented under Sincronizador below, not a new risk introduced by adding this editor — but it's
worth knowing: the more durable fix for a systematic mis-categorization is still to add/edit a
rule in `reglas_categorizacion.json`, not to hand-edit every occurrence in the dashboard. This
editor is best used for merchant/category names the rules don't (or can't cleanly) capture, or
for one-off corrections on transactions that won't be resynced again.

## Database schema & migrations

`supabase/migrations/*.sql` is the only source of truth for the schema — **never edit the remote
schema by hand in the Supabase SQL Editor or Table Editor**. Any schema change (new table, column,
policy, index) must be a new file, never an edit to an existing one (no automatic rollback — a
mistake gets reverted by a later migration, not by rewriting history):

```
supabase/migrations/YYYYMMDDHHMMSS_description.sql
```

Migrations apply automatically via `.github/workflows/db-migrate.yml` on every push to `main` that
touches `supabase/migrations/**`, or manually via that workflow's `workflow_dispatch` trigger in
the GitHub Actions UI. It runs `supabase link` + `supabase db push` using three repo secrets:
`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_ID`, `SUPABASE_DB_PASSWORD`.

Tables: `bancos` (shared catalog, no `user_id`) and `cuentas`/`categorias`/`documentos`/
`transacciones`/`eventos`/`gastos_correo`/`preferencias`/`perfiles`/`muestras_estados_cuenta` (`administradores` and
`avisos_pago` are RLS-on with no API access, `planes` is readable by everyone and `suscripciones` select-own with writes
only by service_role — see phase 3 above) (all RLS-scoped to the row's `user_id`, four
policies each — select/insert/update/delete; `gastos_correo` is described under the Gmail tab above;
`preferencias` holds per-user settings, one row per `(user_id, clave)` with a `valor jsonb`, e.g. the
daily-spend goal under `meta_gasto_diario`). `eventos` (added in `20260922010000_add_eventos.sql`) is a per-user
catalog like `categorias` (find-or-create by `nombre`, unique per user) referenced by
`transacciones.evento_id`; events are assigned from the frontend only (Eventos tab / bulk editor),
never by the desktop pipeline, and the sync upsert doesn't send `evento_id`, so re-syncing a
document keeps its events. `bancos` had **no RLS** until `20260926120000_bancos_rls.sql`: with RLS
off, the `anon` role (whose key ships in the frontend bundle) could insert/rename/delete banks
through the REST API without logging in. Now authenticated users may select and insert (what the
frontend's nested read and the sync's find-or-create need) and nobody may update/delete via the
API. Its two policies are written `(select auth.uid()) is not null`, not `true` (`20261010140000_bancos_politicas_sin_true.sql`): same effect, but Supabase's advisor flags `rls_policy_always_true` on a literal `true`. The other advisor warning, "Leaked Password Protection Disabled" (Auth), is a dashboard setting (Pro plan only) and was left off. **References must be the user's own (2026-10-11, `20261011200000_aislamiento_y_borrado_de_cuenta.sql`, phase 0 of FinanzasPersonales)**: the insert/update `with check` of `documentos` (cuenta_id), `transacciones` (documento_id, categoria_id, evento_id) and `gastos_correo` (evento_id) now also require the referenced row to belong to `auth.uid()` (it used to be a known, accepted gap for a single user), and every `user_id → auth.users` FK is `on delete cascade` (deleting a user deletes all their rows — "Borrar mi cuenta"). Proven by `supabase/tests/aislamiento.sql` (see Tests). **Policies are written `user_id = (select auth.uid())`**, not
`user_id = auth.uid()` (`20261008120000_rls_auth_uid_initplan.sql` altered all 24 in place): the
subselect is evaluated once per query (an InitPlan) instead of potentially once per row, which
matters for the dashboard's full-history reads — Supabase's advisor flags the bare form as
`auth_rls_initplan`. Write any new policy the same way. **No SECURITY DEFINER function in `public` (2026-10-13, Security Advisor alerts "Public/Signed-In Users Can Execute SECURITY DEFINER Function")**: `20261013030000_funciones_definer_fuera_de_la_api.sql` moved the privileged bodies of `es_administrador()`, `mi_plan()` and `borrar_mi_cuenta()` to the schema `privado` (not exposed by the Data API; usage for authenticated/service_role only) and left SECURITY INVOKER wrappers with the same names in `public`, so `supabase.rpc` and the RLS policies didn't change; anon can no longer call `es_administrador()` (the admin policies on `muestras_estados_cuenta` are `to authenticated`). A new privileged function goes in `privado` with an invoker wrapper; `aislamiento.sql` fails if `public` has a definer function executable by anon/authenticated (trigger functions with execute revoked, like `crear_perfil_de_usuario`, are fine). `administradores` and `avisos_pago` carry an explicit `using (false)` policy for anon/authenticated (`20261013040000_…`) so the advisor's "RLS Enabled No Policy" info doesn't show; only service_role and `privado` functions touch them. **From 2026-10-30 Supabase no grants Data API access automatically to NEW tables in `public`** (existing ones are unaffected): any migration that creates a table must also `grant` to `anon`, `authenticated` and `service_role` (e.g. `grant select, insert, update, delete on <tabla> to authenticated;` — keep `anon` as narrow as the RLS policies imply; RLS is still mandatory on every table, see the `bancos` history above), or the table won't be reachable from the API. No migration in the repo creates a table without RLS today (checked 2026-10-10: `bancos` was the only one, fixed by `20260926120000_bancos_rls.sql`). Checked by applying every migration to a
throwaway local Postgres 16 with a stub `auth.uid()`: plan shows the InitPlan, RLS still isolates
users, and the frontend's `categorias` upsert on `(user_id, nombre)` works under it.
`transacciones.comercio` (added in `20260920145914_add_comercio.sql`) and `transacciones.tarjeta`
(added in `20260920180242_add_tarjeta.sql`) are both plain nullable text columns, not catalog
tables with their own FK like `categoria_id` — see the `comercio` bullet in Architecture above
and the `tarjeta` bullet in [docs/decisiones/parsers.md](docs/decisiones/parsers.md) for why that's the deliberate
choice for each.

## Sincronizador (`sync/sincronizador.py`)

Uploads `data/procesados/*.json` to Supabase. Key design decisions, explicitly chosen by the
user over the simpler alternative — don't silently change these:

- **Auth**: signs in as a real Supabase Auth user (`SUPABASE_EMAIL`/`SUPABASE_PASSWORD` in
  `.env`) rather than using the `service_role` key. This means RLS applies to the sync path the
  same way it will to the frontend — the sync script has no more privilege than the user
  themselves would have. Requires a Supabase Auth user to already exist (created once via the
  Supabase dashboard, since there's no signup UI yet — phase 5).
- **Idempotency**: `bancos`/`cuentas`/`documentos`/`categorias` use a manual find-or-create
  (`_buscar_o_crear`: select by unique key, insert only if missing) rather than relying on
  `.upsert()`'s return-row semantics, which vary across supabase-py/PostgREST versions.
  **Per-run cache + batched categories (2026-10-08)**: `sincronizar_todos` shares a `CacheIds`
  dict across the documents of one run, so banco and cuenta ids are looked up once (dozens of
  statements of the same card used to repeat the same selects), and categories go through
  `_ids_de_categorias`: one `select(...).in_("nombre", [...])` for the names not yet cached and one
  `insert([...])` with the missing ones — it used to be a select (and maybe an insert) per category
  per document; `forzar_todos` over the whole history was hundreds of round trips. postgrest-py's
  `in_` quotes names with commas/parentheses (checked against the installed library). The cache
  lives only for one run.
  **`cuentas` is the one exception to "insert only if missing" (2026-10-02,
  `_buscar_o_crear_cuenta`)**: it finds by `(banco, últimos 4)`, but if the row exists with a
  *different* `alias` it updates the alias to the document's (last synced wins). The alias is what
  groups the dashboard's per-card tabs, so fixing how a card type is detected (e.g. "TDC Mensual"
  → "TDC Platino") must be able to rename accounts that already exist — before, the only way was
  editing Supabase by hand. Side effect to know: re-syncing an old document with a *different*
  alias typed in the app renames that account too.
  **`documentos` follows the same rule (user's decision, 2026-10-09, `_buscar_o_crear_documento`)**:
  found by `hash`, but if it already exists under a *different* `cuenta_id` it is moved to the
  JSON's account — so fixing the last 4 digits (or bank) of an already-synced statement in the app
  and re-syncing reassigns it (transactions keep their ids; no duplicates). Before, the document
  stayed on the old account forever. Side effect: re-syncing a JSON undoes a "cambiar cuenta" made
  in the dashboard's bulk editor for that document (same last-synced-wins as categories).
  `transacciones` uses real `.upsert(..., on_conflict="documento_id,pagina,linea_cruda")` since
  that's a bulk operation where per-row select-then-insert would be wasteful — the `on_conflict`
  columns match the table's actual unique constraint exactly. **This assumes `(pagina,
  linea_cruda)` is unique per real transaction within one document — confirmed false in
  production** (2026-09-20): a real statement printed two separate Televia toll charges, same
  day, same amount, with byte-identical line text (no reference number distinguishing them). A
  batch containing two rows with the same `on_conflict` key makes Postgres reject the *entire*
  upsert with `ON CONFLICT DO UPDATE command cannot affect row a second time` (error 21000) —
  not just those two rows, so even the unrelated transactions in that batch failed to sync ("1/2
  archivo(s) sincronizados" in the app's error dialog is what this looks like). Fixed upstream in
  `transform/transformador.py`'s `_desambiguar_renglones_duplicados` (called from
  `transformar_renglones` before anything else runs): any renglón sharing `(pagina, linea_cruda)`
  with an earlier one gets `" (2)"`, `" (3)"`, etc. appended to its `linea_cruda`, deterministically
  by order of appearance — so reprocessing the same PDF again assigns the same suffixes to the
  same transactions and the upsert stays idempotent. A JSON already exported *before* this fix
  (still has the raw colliding `linea_cruda`) needs to be regenerated — reload that PDF in the app
  (it's already sitting in its `procesados/` subfolder next to the original PDF location) and
  re-save; that produces a fresh JSON with the disambiguated lines, safe to resync.
- **Incremental sync** (2026-09-22): `sincronizar_todos` used to re-upload every `*.json` in
  `data/procesados/` on every run, even ones already synced with no changes — harmless
  (idempotent upsert) but slow, and it got noticeably worse as the folder accumulated one file
  per statement ever loaded. User reported syncing 4 new records took as long as syncing the
  entire history, because it *was* syncing the entire history. Fixed by skipping a file whose
  content hash (sha256 of the raw JSON bytes, via `huella` in `sync/estado_incremental.py`, shared
  with the gastos_correo upload) matches what it was the last
  time it synced *successfully* — tracked in `data/procesados/_estado_sync.json` (gitignored
  along with the rest of that folder; excluded from `sincronizar_todos`'s own `*.json` glob by an
  explicit name check, `NOMBRE_ARCHIVO_ESTADO_SYNC`, rather than relying on dotfile-glob
  conventions that differ between git/Python's glob/Windows Explorer). Deliberately hash-based,
  not filename- or mtime-based: a JSON's filename is the source PDF's hash, so reprocessing the
  same PDF after a categorization-rule change (see the duplicate-`linea_cruda` fix above, which
  already required a "reload and re-save" step) produces the same filename with different
  content — that case must still sync, and content-hash comparison catches it correctly where a
  filename-only check would have silently skipped the update. A file that fails to sync is never
  written into `_estado_sync.json` (mirrors this module's existing "never lose an update"
  posture, same as the duplicate-line fix above) — the next run retries it automatically, exactly
  like before this change, just without re-touching everything else that already succeeded.
  `forzar_todos=True` bypasses the saved state for a full re-push (state corruption, or wanting
  to re-verify everything against Supabase) — not wired to any UI button, only a code-level
  escape hatch for now. `App.sincronizar()` in `app/main.py` distinguishes "no files in
  `data/procesados/` at all" from "files exist but none changed" in its messagebox, since an
  empty `resultados` list from `sincronizar_todos` now means either.
- **Robustness** (2026-09-26): reading/parsing each JSON happens inside the per-file `try`, so a
  corrupt or half-written file is reported as that file's failure and the rest still sync (before,
  one unreadable JSON aborted the whole run); `_estado_sync.json` is written in a `finally`, so
  files that did sync stay recorded even if the loop is cut short.
- **Stale rows are never deleted (user's explicit decision, 2026-09-26)**: `sincronizar_documento`
  only inserts/updates. If a re-processed document no longer contains a row (a parser fix changed
  a `linea_cruda`, a line is no longer extracted, a manual row wasn't re-added), the old row stays
  in Supabase alongside the new one — a duplicate that inflates totals. The user chose not to add
  deletion; if duplicates show up after reprocessing a statement, they have to be removed by hand
  (Supabase Table Editor, filtering by `documento_id`).
- **`documentos.ruta_local`** receives the full local path of the moved PDF
  (`ruta_pdf_original` in the JSON), which can include the OS user name — by design of the original
  schema, but worth knowing since it's the only local path that leaves the laptop.
- **Testability**: `sincronizar_documento`/`sincronizar_todos` take an already-authenticated
  client as a parameter rather than constructing one internally, so the find-or-create/upsert
  logic can be verified against an in-memory fake client (mimicking `.table().select().eq()
  .execute()` / `.insert()` / `.upsert(on_conflict=)`) without needing real Supabase credentials.
  There is no live-Supabase integration test in this repo (and can't be, without embedding real
  credentials) — but the user has confirmed a real sync against their own Supabase project
  worked end-to-end via the app's "Sincronizar a Supabase..." button (bancos/categorias/cuentas/
  documentos/transacciones all populated correctly, verified in the Supabase Table Editor).
- **Account info**: the schema requires `cuentas.alias`/`ultimos_4_digitos`. The app has manual
  entry fields for both ("Alias de cuenta" / "Últimos 4 dígitos", validated to be exactly 4
  digits) — `guardar_procesado()` refuses to write the JSON without them. `BaseParser` also has
  an optional `extraer_info_cuenta(ruta_pdf) -> (alias, ultimos_4) | (None, None)` hook (default:
  unsupported) that `leer_estado_de_cuenta` (`app/logica.py`) calls to pre-fill those fields automatically when a parser
  implements it — `BanamexParser` does, reading "Cuenta <Tipo>" and "Número de cuenta de
  cheques <N>" off the cover page (page 1). **Hard rule for any implementation**: the full
  account number must never be stored in any variable, log, or return value beyond the `[-4:]`
  slice — take the last 4 digits and let the rest go out of scope immediately. Auto-fill always
  stays user-editable; the app labels it as "verify before saving," never silently trusted.
  `App._al_leer_pdf` **clears both fields on every load** before filling in whatever was detected
  (2026-09-26): previously, loading a PDF whose account wasn't detected kept the *previous* PDF's
  alias/last-4 in the fields, so "Guardar" would silently attach the statement to the wrong account.
- `monto`/`saldo` travel through the exported JSON and into the Supabase payload as decimal
  strings ("199.00"), never Python floats — Postgres casts them to `numeric` server-side.

## CI/CD

Three GitHub Actions workflows, each gated by path filters so they don't fire on unrelated
commits:

- `.github/workflows/ci.yml` (added 2026-10-08) — triggers on every push (any branch) and PR
  that touches `frontend/**` or the local pipeline (listed below); job `frontend`: `tsc -b`, `npm run lint`, `npm test`. `deploy.yml` doesn't lint or test, and
  changes go straight to `main`, so this is the safety net. A second job (`python`, added the
  same day) runs `python -m unittest discover -s tests -t .` on Python 3.12 with
  `requirements.txt`; the workflow also triggers on `app/`, `parsers/`, `transform/`, `sync/`,
  `tests/` and `requirements.txt`.
- `.github/dependabot.yml` (2026-10-10) — weekly, grouped update PRs for npm (`frontend/`), pip
  and GitHub Actions (max 3 open each); each runs `ci.yml`. When accepting an Actions bump, check
  its `runs.using` (see below).
- `ci.yml` job `rls` (2026-10-11): a `postgres:16` service, `supabase/tests/correr.sh` applies
  `stub_supabase.sql` (roles, `auth.users`, `auth.uid()` from `request.jwt.claim.sub`) + every
  migration, then `aislamiento.sql`: two users can't see/update/delete/reference each other's rows,
  anon sees nothing, deleting a user cascades; sign-up creates the `perfiles` row from its metadata,
  `borrar_mi_cuenta()` deletes only the caller and anon can't call it. Also triggers on `supabase/**`.
- `.github/workflows/db-migrate.yml` — triggers on `supabase/migrations/**`. Applies pending Supabase migrations
  to the personal project and (job `migrate-producto`, skipped without its secrets) to FinanzasPersonales'.
- `.github/workflows/funciones-producto.yml` (2026-10-13) — triggers on `supabase/functions/**` and `supabase/config.toml`;
  deploys the payment Edge Functions + their Mercado Pago secrets to the customer Supabase project (phase 3 above).
- `.github/workflows/correos-producto.yml` (2026-10-11) — triggers on `supabase/correos/**`; applies the
  auth email templates (+ SMTP sender when its secrets exist) to the customer Supabase project.
- `.github/workflows/deploy-producto.yml` (2026-10-11) — same trigger as `deploy.yml`; builds with
  `VITE_EDICION=producto` and the `PRODUCTO_VITE_SUPABASE_*` secrets, removes `functions/`, deploys
  to Pages project `ordenatulana` (custom domain ordenatulana.com). Skips with a notice until those secrets exist.
  **Staging (2026-10-11, user's request "un ambiente de pruebas para validar antes de publicar")**: a push
  deploys only to the Pages preview branch `pruebas` (https://pruebas.ordenatulana.pages.dev); production
  (`--branch=main`, ordenatulana.com) only via `workflow_dispatch` with `destino: produccion`. Same customer
  Supabase for both (migrations still apply on push) — a separate test database is not set up.
- `.github/workflows/mantener-activo.yml` (2026-11-01; reworked 2026-11-14) — keeps both Supabase projects from free-plan pausing. One anon read a day was NOT enough: a second "will be paused" email came on 2026-11-08 while the daily run kept succeeding (Supabase's guide: "a few user requests to the database each day"). Now every 4 h: four PostgREST reads (planes, bancos, categorias, transacciones) with each instance's anon key + one SQL query through the Management API (`/v1/projects/{ref}/database/query`, access token). Fails only if every call fails.
- `.github/workflows/verificar-instancia-clientes.yml` (2026-11-14) — manual only, read-only: checks the customer Supabase project (token/organization, RLS, migrations, Edge Functions + secrets, Auth config, public API, which project the live sites point to; optional table-by-table comparison with a previous project). Runs `scripts/migracion-clientes/verificar.mjs` (pure parts tested in CI with `node --test`). Never print data or customer counts there: the repo and its Actions logs are public. Part of the plan to move the customer project to the company account tecnologia@ordenatulana.com, [docs/migracion-supabase-clientes.md](docs/migracion-supabase-clientes.md) (DONE 2026-11-14: the customer project was transferred — no data copy — to the org "Ordena tu Lana" owned by tecnologia@ordenatulana.com; Mario's personal account left it. `PRODUCTO_SUPABASE_ACCESS_TOKEN` is now that account's token, `PRODUCTO_SUPABASE_ORGANIZACION` its org id; the personal project stays in Mario's personal org with `SUPABASE_ACCESS_TOKEN`).
- `.github/workflows/deploy.yml` — triggers on `frontend/**`. Builds the frontend and deploys to
  the Cloudflare Pages project `dashboard-personal` (https://dashboard-personal-8uu.pages.dev) via
  `wrangler pages deploy`, using secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. `.github/scripts/preparar-dashboard-personal.sh`
  runs first: creates the project if missing and refuses to deploy unless its domain (+ `*.`) is in
  the Access application and redirects to the Access login. **The old project `dashboard-financiero`
  (dashboard-financiero-c5z.pages.dev) was DELETED on 2026-11-26** (Mario: "ya no quiero que siga
  activo el dominio dashboard financiero"); nothing deploys or points to it anymore (also removed
  from the Gmail OAuth return allowlist). Don't bring it back. The same day the Cloudflare Access app (whose PRIMARY domain was still
  the old one, so after login Access sent Mario to the deleted site) was moved to `dashboard-personal-8uu.pages.dev` + `*.` only, and
  Supabase Auth's Site URL/Redirect URLs set to it. A second Access app protects only `/viajes/compartir`; the prepare script
  ignores apps whose domain has a path.
  **Secrets rule (Mario, 2026-11-29): each section's repo owns its secrets and pushes them to `dashboard-personal` itself**
  (GestionViajes → `FLIGHTS_KEY`, trading-agent → `ALPACA_*`, Tareas → `TOKEN_TAREAS` to dispatch our deploy); don't ask for them as secrets of THIS repo. Only what this site
  needs to read another repo stays here (`TOKEN_VIAJES`, `TOKEN_AGENTE` — the latter also reads Tareas). Pages env vars set by hand on a project die with it:
  when a Pages project is replaced, list its variables first. Each section repo's CLAUDE.md says which secrets it owns.

All workflows pin action versions that run natively on Node 24 (`actions/checkout@v5`,
`actions/setup-node@v5`, `actions/setup-python@v6`, `supabase/setup-cli@v3`,
`cloudflare/wrangler-action@v4`) — when bumping
any GitHub Action in this repo, check its `action.yml` `runs.using` value to avoid reintroducing
the Node 20 deprecation warning.

Account-side setup (Cloudflare tokens, Supabase tokens, GitHub secrets) is documented in
[README.md](README.md) — that's manual, one-time, and outside the code.

## Tests

`tests/` (stdlib `unittest`, no extra dependency; also run by CI) — one file per module:

- `test_transformador.py` — signed amounts, deterministic duplicate-line suffixes, total validation.
- `test_categorizador.py` — first-match rules, `inferir_categoria_comercio` (rules → same
  description → substring incl. `linea_cruda`).
- `test_sincronizador.py` — against an in-memory fake Supabase client: corrupt JSON doesn't abort
  the run, unchanged files are skipped, re-sync is idempotent (the fake raises Postgres' error 21000
  on duplicate upsert keys), alias rename, a document moving to its corrected account (and no
  update when it's already right), and the per-run id cache / batched categories (counts the
  calls per table).
- `test_gastos_correo.py` — gastos_correo upload: Decimal amounts, validation, incremental state,
  batching days into calls, a failing call marks all its days, duplicated message ids.
- `test_gmail_gastos.py` — Gmail notice parsing, debit notices, quota/permission errors, the
  `revisar_gmail` flow with fake Gmail and Supabase, `cargar_gastos_recientes` stopping at its
  limit (2 tests skip without the Google libraries).
- `test_banamex.py` — checking-account parser warnings.
- `test_banamex_tdc.py` — tier detection (name / last 4), courtesy-line rewrite, 2024 format.
- `test_invex_tdc.py` — V1 sign convention, V2 "CR" convention, card sections/roles, detection vs.
  Banamex TDC, and that detection + account info open the PDF once (`parsers/comun.py` cache).
- `test_glifos.py` — glyph decoding of image-rendered rows.
- `test_sugerencias_ia.py` — Claude rule proposals: prompt, parsing a fenced/wrapped answer,
  unacceptable proposals, long numbers masked (an RFC isn't), CLI errors and the no-tools /
  temp-dir arguments (fake `subprocess.run`).
- `test_logica_app.py` — `app/logica.py`: reading a PDF with a fake parser (detection, ambiguity,
  extractor error, suggestions, manual rows/categories recovered, cache forgotten), moving to
  `procesados/`.

Run from the repo root (needs `requirements.txt` installed, for pdfplumber):

```
python -m unittest discover -s tests -t .
```

Real PDFs can't be fixtures (they never leave the laptop), so parser tests feed synthetic
`(pagina, linea)` tuples to `_procesar_documento` or a fake `pdfplumber.open`. The Tkinter
windows have no automated tests (CI has no display); their logic lives in `app/logica.py`, which
does. To check the real window, run it under Xvfb (see "`app/` layout" above).

**Desktop thresholds and rules (constants)** that change behavior and were only in the code:

| Constant (file) | Value | Rule |
|---|---|---|
| `CATEGORIA_DISPOSICION_EFECTIVO` (app/main.py) | "Disposición de efectivo" | cargos of this category go to the "Disposición de efectivo" total, not "Cargos" — must match the rule's category exactly |
| `PREFIJO_RENGLON_MANUAL` (app/logica.py) | "(manual) " | marks typed rows; recovered on reload |
| `PAGINAS_INICIALES` (parsers/comun.py) | 3 | pages read for bank detection / account info |
| `MAXIMO_POR_LLAMADA` (sync/gastos_correo.py) | 500 | rows per gastos_correo upsert |
| `LOTE_GUARDADO` (sync/gmail_gastos.py) | 50 | Gmail messages read before saving to disk |
| `CIUDADES_CONFIRMADAS` (sync/gmail_gastos.py) | MCA→McAllen, APO→Apodaca | built-in city codes; the rest come from the gitignored `ciudades.json` |
| `MAXIMO_GLIFOS_SUELTOS` / `DISTANCIA_MAXIMA_SUELTOS` (parsers/glifos.py) | 3 / 6.0 pt | a group of ≤3 glyph boxes within 6 pt is merged into the nearest row ("$", ",", "-") |
| `MINIMO_CARACTERES_COINCIDENCIA_PARCIAL` (transform/categorizador.py) | 3 | min typed chars for substring inference in the manual-row dialog |
| `TIEMPO_MAXIMO_SEGUNDOS` / `TIEMPO_MAXIMO_INSTALACION` (transform/sugerencias_ia.py) | 600 / 900 s | Claude CLI request / install timeout |
| `PATRON_NUMERO_LARGO` (transform/sugerencias_ia.py) | `\d{8,}` | digits masked to `****`+last 4 before sending descriptions to Claude |
| `MINIMO_CARACTERES_PATRON` (transform/sugerencias_ia.py) | 4 | a proposed pattern shorter than this can't be accepted |

**Frontend** (added 2026-10-08): Vitest (dev dependency only), `cd frontend && npm test`;
`vitest.config.ts` fills in fake `VITE_SUPABASE_*` because `supabase.ts` throws without them —
no test touches the network (network helpers like `obtenerTodasLasPaginas` take the query as a
parameter). Tests live next to their module as `src/lib/*.test.ts`, with a `transaccion()` factory
in `src/test/fabrica.ts`: `queries` (agruparPor, cross-filter exclusion, month gap filling,
armarTransacciones/reemplazarFilas, paging with short/over estimates and error wrapping),
`indicadores` (resolverPeriodo incl. year crossing, rangoDeAnio, default-hidden categories,
ladoDominante, gasto hormiga), `alertas` (duplicates, $0 echo lines, price change incl. the >50%
and several-charges-a-month cases, new subscription), `gastosEstadoCuenta` (only TDC cargos of
non-hidden categories add up; sinSumar reasons; day order; esTarjetaCredito), `tecnico`
(SMA, RSI edges), `conciliarCorreo` (one-to-one matching, eventosHeredables, filaAGastoCorreo),
`metaDiaria` (week/month averages vs. the goal), `importar/procesar` (browser PDF lectores, line grouping, anonymizer), `importar/glifos` (image-row decoding, Python fingerprint), `importar/reglasBase` (no shadowed rules), `importar/excel` (Excel template upload), `importar/manual` (manual-entry validation), `administracion`, `suscripcion` (Mercado Pago return URL, plan text), `cuentaUsuario` (hash routes, auth links, error
translation, password rules), `exportarDatos` (CSV escaping), `promedios` (averages from the first month with
spending), `shophunters` and `patrones/*` (levels and chart patterns on synthetic series from
`src/test/series.ts`). `npx tsc -b` and `npm run lint` are the other checks; CI runs all three.

**Dashboard thresholds and rules (constants)** — the numbers that decide what the user sees,
in one place (change the constant, not a copy of it):

| Constant (file) | Value | Rule |
|---|---|---|
| `UMBRAL_GASTO_HORMIGA` (indicadores.ts) | 200 | cargo < $200 = gasto hormiga |
| `VENTANA_RECURRENTES` / `MESES_MINIMOS_RECURRENTE` (indicadores.ts) | 6 / 3 | recurring = comercio in ≥3 of the 6 months ending at the period |
| `MESES_PERIODO_POR_DEFECTO` (indicadores.ts) | 3 | default period = last 3 complete months |
| `PATRON_EXCLUIDA_POR_DEFECTO` (indicadores.ts) | `pago tdc\|entre cuentas\|traspaso` | categories hidden by default |
| `PATRON_SHOPHUNTERS` (shophunters.ts) | `/shophunters/i` | event names that feed the Shophunters tab |
| `META_GASTO_DIARIO` (metaDiaria.ts) | 1000 | DEFAULT daily-spend goal in the calendar strips (user-editable, saved in `preferencias`) |
| `TOLERANCIA_DIAS` (conciliarCorreo.ts) | 1 | statement↔correo match window (amount must be exact) |
| `TOPE_SANKEY_INGRESOS` / `TOPE_SANKEY_GASTOS` (indicadores.ts) | 5 / 8 | Sankey nodes before folding |
| `TOLERANCIA_MONTO_FIJO` (alertas.ts) | 2% | two charges count as "the same price" |
| `CAMBIO_PRECIO_MINIMO` / `_PESOS` / `_MAXIMO` (alertas.ts) | 3% and $10 / 50% | price-change alert bounds |
| `MESES_SUSCRIPCION_NUEVA` (alertas.ts) | 3 | "new" subscription window |
| `MULTIPLO_INUSUAL` / `MONTO_MINIMO_INUSUAL` / `HISTORIAL_MINIMO_INUSUAL` / `TOPE_CARGOS_INUSUALES` (alertas.ts) | 3× / $1,000 / 6 / 3 | unusual-charge alert |
| `ALERTAS_VISIBLES` (AlertasPanel.tsx) | 4 | alerts shown before "Ver N más" |
| `TOPE_CATEGORIAS_TARJETAS` (tarjetas.ts) | 8 | categories in the per-card chart before "Otras" |
| `DIAS_ESTADO_ATRASADO` (GastosEstadoCuentaTab.tsx) | 45 | ⚠ on "Datos hasta" |
| `TAMANO_PAGINA` / `TAMANO_LOTE_IDS` / `LOTES_EN_PARALELO` (queries.ts) | 1000 / 150 / 4 | paging and write batches |
| `FILAS_POR_TANDA` (TransaccionesTabla.tsx) | 100 | transaction-table rows drawn before "Mostrar más" |

## Working locally with Supabase CLI

No global install — invoke it via `npx supabase <command>` (e.g. `npx supabase db push --dry-run`
to preview pending migrations against the linked project).

## Implementation status & working style

**Shipping changes** (user's standing instruction, 2026-09-25): once a change is validated (typecheck/
build/tests pass), merge it straight into `main` (which auto-deploys) without asking for confirmation
each time.

All six phases are complete and verified end-to-end in production (PDF → desktop app → Supabase →
frontend, behind Cloudflare Access + Supabase Auth) — this project is functionally done; further
work is enhancement, not completion.

# Dashboard Financiero

Dashboard personal de finanzas: parsea estados de cuenta bancarios (PDF) localmente,
normaliza y categoriza las transacciones, y sincroniza solo los datos ya normalizados
(nunca el PDF ni su texto crudo) hacia Supabase para exponerlos en un frontend web.

## Restricciones de diseño

- Los PDFs y su texto crudo nunca salen de la laptop; solo se sincronizan transacciones normalizadas.
- Montos como `Decimal`/`numeric`, nunca `float`.
- Números de cuenta enmascarados a los últimos 4 dígitos antes de sincronizar.
- Cada transacción es auditable hasta la línea exacta del PDF de origen.
- Reimportar el mismo PDF no duplica transacciones (upsert idempotente).
- Sin credenciales hardcodeadas: todo vía variables de entorno (`.env`, ignorado por git).
- Auth vía Supabase Auth (sin autenticación propia).

## Arquitectura

**Pipeline local** — a diferencia del plan original (un watcher 100% automático sobre
`data/nuevos/`), el punto de entrada es una **app de escritorio (Tkinter)**: tú cargas el PDF a
mano, la app te deja revisar y corregir antes de que nada se sincronice.

```
Tú abres la app (python -m app.main) y cargas un PDF
      │
      ▼
Extractor (uno por banco, implementa BaseParser)
      │  renglones crudos: fecha/desc/monto en texto (monto con signo:
      │  negativo = cargo), número de página, texto completo de la línea
      ▼
Transformador (transform/transformador.py, agnóstico de banco)
      │  fechas → ISO, montos → Decimal, tipo cargo/abono por el signo,
      │  campos de auditoría (página, línea cruda)
      ▼
Categorizador (transform/categorizador.py, reglas de palabra clave editables
      │        desde la propia app — "Reglas de categorización...")
      ▼
Revisión EN LA APP: tabla, totales (cargos, efectivo, abonos), avisos de
      │   filas que el PDF imprime como imagen, categorías a mano
      ▼
"Guardar archivo procesado" → data/procesados/<hash>.json
      │   (transacciones normalizadas + categorizadas, listas para subir)
      │   y el PDF original se mueve a <carpeta-donde-estaba>/procesados/
      ▼
Sincronizador — upsert idempotente a Supabase vía supabase-py
```

Solo las transacciones ya normalizadas cruzan a la nube — el PDF y su texto crudo nunca salen
de la laptop (la única excepción es la línea de auditoría ya enmascarada, `linea_cruda`, que sí
se sincroniza porque es lo que permite rastrear cada transacción hasta su origen).

**Nube**: Supabase (Postgres + Auth + RLS) es la única fuente de verdad remota. El frontend
(React + Vite, fase 5) le habla directo vía `supabase-js` — no hay backend intermedio. Cloudflare
Pages lo hostea; Cloudflare Access agrega un login a nivel de red *delante* de Cloudflare Pages,
como capa extra antes de siquiera llegar a la pantalla de login de Supabase Auth.

## Modelo de datos

Tablas en Supabase (definidas en `supabase/migrations/`):

- **`bancos`** — catálogo compartido (ej. "BBVA", "Santander"), sin `user_id`. Los usuarios con
  sesión pueden leer y agregar bancos, nadie puede modificarlos ni borrarlos por la API.
- **`cuentas`** — tus cuentas bancarias, identificadas solo por alias + últimos 4 dígitos.
- **`categorias`** — categorías de gasto/ingreso, definidas por ti (reglas en el Categorizador).
- **`documentos`** — un registro por PDF procesado (hash para detectar duplicados, periodo, ruta local).
- **`transacciones`** — cada movimiento, con su categoría, comercio, tarjeta, evento, monto
  (`numeric`, nunca float), y los campos de auditoría (`pagina`, `linea_cruda`) que lo atan a su
  línea exacta de origen.
- **`eventos`** — viajes, fiestas, etc. que asignas desde el dashboard a varias transacciones.
- **`gastos_correo`** — los cargos de los avisos de compra de Banamex por correo (ver "Gastos
  recientes" abajo), aparte de `transacciones`.

Todas menos `bancos` tienen Row Level Security: cada política restringe select/insert/update/delete
a `user_id = (select auth.uid())`, así que aunque el frontend hable directo con Postgres, cada
usuario solo puede ver y tocar sus propios datos. (El `select` alrededor de `auth.uid()` hace que
Postgres lo calcule una vez por consulta y no por fila — escribe así cualquier política nueva.)

## CI/CD

Tres pipelines de GitHub Actions, cada uno disparado solo por los archivos que le corresponden:

- **`ci.yml`** — en cada push (cualquier rama) o PR que toque `frontend/` o el pipeline local
  (`app/`, `parsers/`, `transform/`, `sync/`, `tests/`, `requirements.txt`): typecheck, lint y
  pruebas del frontend (Vitest), y las pruebas de Python. Es la red de seguridad antes de `main`,
  que despliega solo. Ver "Pruebas" abajo.

- **`db-migrate.yml`** — cuando cambia algo en `supabase/migrations/`, aplica esas migraciones
  al proyecto remoto. El esquema de la base de datos se versiona como código: todo cambio es un
  archivo de migración nuevo, nunca un `ALTER TABLE` manual en el dashboard de Supabase.
- **`deploy.yml`** — cuando cambia algo en `frontend/`, compila y publica el sitio a Cloudflare Pages.

Cada uno solo corre cuando le toca: un cambio en el pipeline local solo dispara `ci.yml`.

## Estructura

```
parsers/    # BaseParser + un extractor por banco
  comun.py           # meses, patrones y lectura (una sola vez) del texto inicial del PDF
  glifos.py          # lee las filas que el PDF imprime como imágenes de letras
transform/  # normalización al esquema canónico + categorización (reglas editables desde la app)
app/        # app de escritorio (Tkinter) — carga PDF, revisa, categoriza, exporta, sincroniza
  main.py            # ventana principal (App) y registro de bancos (PARSERS)
  logica.py          # lo que no toca la interfaz: leer un PDF, recuperar lo hecho a mano, mover archivos
  ventanas.py        # diálogos: reglas, inspeccionar PDF, renglón manual, categoría manual
  hilos.py           # correr trabajo largo en segundo plano sin congelar la ventana
  icono.ico          # ícono del .exe (generado por generar_icono.py, versionado)
  generar_icono.py   # utilidad para regenerar/cambiar app/icono.ico
DashboardFinanciero.spec  # config del build de PyInstaller (dist/*.exe, no versionado)
sync/       # Supabase: estados de cuenta (sincronizador.py), avisos de Gmail (gmail_gastos.py,
            # gastos_correo.py); estado_incremental.py = qué archivos ya se subieron
tests/      # pruebas de Python (unittest), sin PDFs reales
supabase/
  migrations/  # schema + políticas de RLS, aplicadas vía GitHub Actions
frontend/   # React + Vite + TS + Tailwind + Recharts — login + dashboard, habla directo con Supabase
  src/lib/*.test.ts  # pruebas del frontend (Vitest)
data/
  nuevos/       # (ya no lo usa un watcher — puedes cargar PDFs desde cualquier ruta en la app)
  procesados/   # salida de la app: <hash>.json por cada PDF revisado y guardado
  errores/      # PDFs que la app no pudo leer con el extractor elegido
```

## Estado

- [x] Fase 1 — Esquema SQL + políticas de RLS (`supabase/migrations/`, aplicadas vía Actions)
- [x] Fase 2 — `BaseParser` + extractor de ejemplo (`parsers/`)
- [x] Fase 3 (rediseñada) — Transformador + Categorizador + app de escritorio Tkinter
      (`transform/`, `app/`) — reemplaza al watcher automático que estaba planeado
- [x] Fase 4 — Sincronizador (`sync/`) — sube `data/procesados/*.json` a Supabase, upsert idempotente
- [x] Fase 5 — Frontend (`frontend/`) — login + dashboard (KPIs, ingresos vs. gastos,
      gasto por categoría, gasto por comercio, tabla de transacciones)
- [x] Fase 6 — Deploy a Cloudflare Pages + Cloudflare Access, verificado en producción: al entrar
      al sitio pide primero login de Cloudflare Access (correo + PIN) y luego el de Supabase Auth

**Proyecto completo — las 6 fases funcionando de punta a punta en producción:**
PDF → app de escritorio (extraer/validar/categorizar) → Supabase (RLS) → dashboard en vivo,
detrás de dos capas de login (Cloudflare Access + Supabase Auth).

## Desarrollo local del pipeline (fase 2+)

```bash
python -m venv .venv
.venv/Scripts/activate   # en Windows; en macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

## Pruebas

```bash
python -m unittest discover -s tests -t .   # pipeline local (desde la raíz, con requirements.txt instalado)
cd frontend && npm test                     # frontend (Vitest); también: npx tsc -b y npm run lint
```

Las pruebas nunca usan PDFs reales (no salen de la laptop): los extractores se prueban con texto
sintético, y la sincronización contra un Supabase falso en memoria. Las ventanas de Tkinter no
tienen pruebas automáticas, pero su lógica vive en `app/logica.py`, que sí. CI corre todo en
cada push.

## Usar la app de escritorio

```powershell
.\.venv\Scripts\python.exe -m app.main
```

(Nota el `.\` al inicio — en PowerShell, una ruta relativa sin eso se interpreta como nombre de
módulo, no como archivo a ejecutar.)

Para agregar un banco nuevo, copia [parsers/ejemplo.py](parsers/ejemplo.py) a `parsers/<banco>.py`,
ajústalo (documentado paso a paso en su docstring) y regístralo en el diccionario `PARSERS` al
inicio de `app/main.py`. Antes de escribir el extractor, usa el botón **Inspeccionar PDF...**
dentro de la app para ver cómo pdfplumber lee tu PDF real, línea por línea — así diseñas el
`PATRON_RENGLON` sin adivinar. Es un botón aparte, sin relación con cargar/procesar: solo muestra
texto, no toca nada más. Si tu banco imprime la fecha en un formato distinto a `DD/MM/AAAA`
(el default), sobreescribe `formato_fecha` (atributo de clase, formato `strptime`) en tu subclase
— no hay campo en la UI para esto, cada extractor ya sabe su propio formato porque lo necesitó
para escribir su patrón de fecha.

Para que ese banco se detecte solo (en vez de tener que elegirlo del dropdown), sobreescribe
también `puede_procesar(ruta_pdf) -> bool` — una heurística barata y conservadora. Lee el texto
con `textos_iniciales(ruta_pdf, n)` de `parsers/comun.py` (no abras el PDF otra vez: la app lo
lee una sola vez para todos los extractores y la cuenta). Ojo: el nombre
del banco solo no basta si ese banco tiene más de un tipo de documento (ver `BanamexParser` y
`BanamexTdcParser`, que distinguen cuenta de cheques vs. tarjeta de crédito por un encabezado/
término exclusivo de cada tipo de estado de cuenta, no solo por "BANAMEX"). Si agregas un segundo
producto de un banco que ya tenías, revisa que el `puede_procesar` del extractor existente siga
siendo suficientemente selectivo. La misma colisión puede pasar entre **bancos distintos** que
comparten un término genérico: `BanamexTdcParser` e `InvexTdcParser` (`parsers/invex_tdc.py`)
matcheaban ambos con solo "Pago mínimo", así que `BanamexTdcParser` tuvo que excluirse
explícitamente cuando detecta "INVEX" — revisa esto también al agregar un segundo emisor de un
mismo tipo de documento (ej. otra tarjeta de crédito). Opcional: sin esta función, ese banco solo
se puede seleccionar a mano.

Flujo completo una vez que el extractor de tu banco existe:

1. **Cargar PDF...** — antes de correr nada, la app prueba cada extractor registrado contra el
   PDF (`puede_procesar`) y usa el que matchee; si ninguno o más de uno matchean, cae de vuelta a
   lo que tengas seleccionado en el dropdown "Banco". El resumen te dice si el banco quedó
   "detectado" o "manual". Luego corre el extractor + Transformador + Categorizador y llena la
   tabla. Todo eso corre en segundo plano ("Leyendo …" en el resumen): la ventana sigue
   respondiendo aunque el PDF tarde, y los botones de cargar, guardar y sincronizar se desactivan
   mientras tanto. Si el extractor lo soporta (Banamex cuenta de cheques y Banamex TDC, tarjeta de
   crédito, ambos sí), también autocompleta **Alias de cuenta** y **Últimos 4 dígitos** leyéndolos
   de la portada del PDF, y para `BanamexParser` (cuenta de cheques, el único que necesita año
   porque el PDF no lo imprime por renglón) el resumen te avisa qué año detectó — no hay campo
   manual para corregirlo si la detección llegara a fallar, así que revisa ese aviso antes de
   guardar.
2. Revisa los renglones. Si algunos no se pudieron interpretar, la app te avisa con el detalle. A
   veces el PDF renderiza una fila (ej. una confirmación de abono destacada) como imagen en vez
   de texto seleccionable — ahí el extractor no puede leer nada y la app te avisa con el número
   de página. Usa **Agregar renglón manual...** para capturarla a mano (fecha, descripción, monto
   sin signo, tipo, y la página si la conoces) — se agrega a la tabla igual que cualquier otro
   renglón, con categoría/comercio asignados por las mismas reglas. La pestaña **Sin
   categorizar**, junto a la tabla, lista las descripciones únicas que quedaron sin categoría —
   botón "Copiar todo" para pegarlas en un chat, o **Sugerir reglas con Claude...**, que le
   pregunta directo a Claude Code y abre una ventana con una propuesta por descripción (patrón,
   categoría, comercio, confianza y su razonamiento). Marcas las que aceptas, corriges las que
   haga falta y "Agregar reglas" las guarda al final de `reglas_categorizacion.json` y recategoriza
   la tabla. Las que Claude no reconoce quedan sin marcar, para categorizarlas a mano. Usa tu
   suscripción de Claude (sin API key ni costo extra) y solo envía las descripciones sin
   categoría y tus reglas actuales, nunca el PDF; los números largos (8 dígitos o más, como una
   CLABE o un número de cuenta) se mandan enmascarados a sus últimos 4. Claude corre sin acceso a
   herramientas (no puede leer ni modificar archivos de tu computadora), en una carpeta temporal
   vacía. La primera vez, si Claude Code no está
   instalado, la app ofrece instalarlo (con npm o, si no hay, con el instalador oficial) y luego
   abre una ventana para iniciar sesión con tu cuenta en el navegador; al cerrarla, pide las
   propuestas sola. No hay que correr comandos.
3. Compara los **totales** de abajo (cargos, disposición de efectivo, abonos) contra los que
   imprime el estado de cuenta: si no cuadran, falta un renglón o hay algo mal leído.
4. **Reglas de categorización...** para agregar/editar/borrar reglas — se aplican de inmediato a
   la tabla ya cargada y se guardan en `transform/reglas_categorizacion.json` (no se sube a git).
   Cada regla asigna una **Categoría** (obligatoria) y opcionalmente un **Comercio** (ej. patrón
   "TELEVIA" → categoría "Transporte", comercio "Televia") — útil sobre todo en tarjeta de
   crédito, donde la descripción cruda mezcla comercio y número de referencia.
5. **Guardar archivo procesado** — escribe `data/procesados/<hash>.json` y mueve el PDF original a
   una subcarpeta `procesados/` dentro de la misma carpeta donde estaba (no la `data/procesados/`
   del proyecto, esa es para los JSON) — reutiliza esa carpeta si ya existe, y si el PDF ya está
   adentro de una carpeta `procesados/` no lo mueve de nuevo. Así vas viendo de un vistazo, en tu
   propia carpeta de descargas, cuáles estados de cuenta ya cargaste.
6. **Sincronizar a Supabase...** — sube todo lo pendiente en `data/procesados/`, también en
   segundo plano ("Sincronizando…").

## Empaquetar como ejecutable (.exe con ícono)

Para tener un ícono de escritorio que abra la app directamente, sin terminal ni activar ningún
venv a mano:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m app.generar_icono   # solo si app/icono.ico no existe o lo quieres cambiar
.\.venv\Scripts\python.exe -m PyInstaller DashboardFinanciero.spec
```

El ejecutable queda en `dist\DashboardFinanciero.exe` (no se sube a git — son ~40 MB y se
regeneran con el comando de arriba). Para un ícono de escritorio real: clic derecho sobre
`dist\DashboardFinanciero.exe` → **Enviar a → Escritorio (crear acceso directo)**.

`DashboardFinanciero.spec` sí está versionado — ahí vive la configuración del build (nombre,
ícono, modo ventana sin consola). Si agregas una dependencia nueva al proyecto y el `.exe`
deja de arrancar (un `ModuleNotFoundError` que solo aparece empaquetado, no con `python -m app.main`),
casi siempre es un import dinámico que PyInstaller no detectó — se resuelve agregándolo a
`hiddenimports` en el `.spec`.

## Setup de Supabase (fase 1)

Las migraciones (`supabase/migrations/`) se aplican automáticamente desde
[`.github/workflows/db-migrate.yml`](.github/workflows/db-migrate.yml) en cada push a `main`
que las toque — no se corren a mano en el SQL Editor. Pasos de cuenta, una sola vez:

1. Crea un proyecto en Supabase (tier free). Guarda la contraseña de la base de datos que
   definas al crearlo — la vas a necesitar para el secret `SUPABASE_DB_PASSWORD`.
2. **Project ref**: en **Settings → General**, copia el "Reference ID".
3. **Access token**: en tu cuenta de Supabase → **Account → Access Tokens → Generate new token**
   (token personal, no es el `anon key` ni el `service_role`).
4. En GitHub → **Settings → Secrets and variables → Actions**, agrega:

   | Secret | Valor |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | El access token del paso 3 |
   | `SUPABASE_PROJECT_ID` | El Reference ID del paso 2 |
   | `SUPABASE_DB_PASSWORD` | La contraseña de la base de datos del paso 1 |

5. Con eso configurado, el primer push a `main` que toque `supabase/migrations/` corre el
   workflow y aplica `schema` + `policies` contra tu proyecto remoto.
6. Para desarrollo local del pipeline (parsers/transform/sync), copia `.env.example` a `.env`
   y completa `SUPABASE_URL` (Settings → API → Project URL) y `SUPABASE_KEY` (la `anon key`
   de esa misma página).

## Setup del Sincronizador (fase 4)

El Sincronizador sube tus transacciones a Supabase **como tú** (no con una clave que se salte
RLS) — necesita que exista un usuario real de Supabase Auth. Créalo a mano una sola vez (es el
mismo usuario con el que después entras al frontend):

1. En tu proyecto Supabase → **Authentication → Users → Add user → Create new user**. Usa el
   email/password que quieras usar también después para entrar al frontend.
2. Completa en tu `.env` (el mismo de arriba): `SUPABASE_EMAIL` y `SUPABASE_PASSWORD` con esas
   credenciales.
3. Instala las dependencias si no lo has hecho: `pip install -r requirements.txt`.
4. En la app, botón **"Sincronizar a Supabase..."** — sube los archivos nuevos o modificados de
   `data/procesados/` (compara por hash de contenido contra la última sincronización exitosa,
   guardado en `data/procesados/_estado_sync.json`, así que no vuelve a subir lo que ya estaba
   sincronizado sin cambios). Es seguro correrlo varias veces: cada entidad se busca antes de
   insertarse, y las transacciones usan upsert sobre el mismo constraint único de la tabla
   (`documento_id, pagina, linea_cruda`), así que reintentar o repetir un archivo no duplica nada.
   Banco, cuenta y categorías se buscan una sola vez por sincronización (y las categorías todas
   juntas), así que subir muchos estados de cuenta a la vez ya no hace cientos de consultas.
5. **Corregir la cuenta de un estado de cuenta ya subido**: cambia el alias o los últimos 4
   dígitos en la app, guarda y vuelve a sincronizar. Un alias distinto renombra la cuenta; otros
   últimos 4 dígitos mueven el documento (con sus transacciones) a esa cuenta. Gana lo último que
   sincronizaste: también deshace un "cambiar cuenta" hecho en el dashboard para ese documento.

## Frontend (fase 5)

Dashboard web: login con Supabase Auth (el mismo usuario del Sincronizador) y luego
todo lo que RLS deje ver a ese usuario — sin backend intermedio, `supabase-js` habla directo con
Postgres.

**Desarrollo local:**

```bash
cd frontend
npm install
cp .env.example .env   # completa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (la anon key, no la service_role)
npm run dev
```

Abre `http://localhost:5173`, inicia sesión con el usuario que creaste para el Sincronizador.

**Cómo carga los datos:** todo el historial al entrar, en páginas de 1,000 pedidas en paralelo;
cuentas, categorías y eventos llegan aparte una sola vez (no repetidos en cada transacción).
Después de editar algo solo se vuelven a pedir las transacciones editadas. Si esa recarga falla,
aparece un aviso con **Reintentar** sin perder lo que tenías filtrado. Las pestañas que no son la
de inicio se descargan la primera vez que las abres; si el sitio se actualizó mientras lo tenías
abierto, la página se recarga sola una vez.

**Página de inicio** — al entrar se ve "Mi dashboard", con una tarjeta por espacio: **Finanzas**
(todo lo que se describe abajo), **Trading** (la antigua pestaña Trading: QQQ/TQQQ, Macro EE.UU. y el
agente), **Salud** (datos del anillo Oura, ver abajo), **Viajes** (ver abajo) y en "Próximamente"
**Pendientes**. Trading, Salud y Viajes son subproyectos que se trabajan aparte y publican
aquí: cada uno vive en `frontend/src/espacios/<espacio>/` (ver "Subproyectos" en CLAUDE.md). Los que
guardan datos usan su propio esquema de Supabase (`salud`, …), con sus migraciones en
`supabase/espacios/<espacio>/migraciones/`; solo se aplican a la instancia personal. Dentro de cada
espacio, "← Inicio" regresa (el botón Atrás del navegador también). Los invitados del acceso
compartido no ven Trading ni Viajes. Solo en la edición personal; la de clientes entra directo al tablero.

**Viajes** — la tarjeta abre directo la Bitácora de viajes en `/viajes/` (repo `romezamario/GestionViajes`,
donde se capturan y editan los viajes). Como Trading, el código vive en su propio repo y este sitio lo publica:
en cada despliegue `deploy.yml` trae GestionViajes (secreto `TOKEN_VIAJES`) y `.github/scripts/incluir-viajes.sh`
lo copia a `/viajes/` con sus Functions y el KV `TRIPS`. Cada push a GestionViajes vuelve a desplegar este sitio.
La dirección suelta gestion-viajes-7wo.pages.dev se retiró el 2026-11-26.
El contrato completo entre los dos repos (qué copia este sitio, el filtro del dueño `viajes-middleware.ts`,
el KV `TRIPS`, secretos y el respaldo diario) está en `docs/integracion-dashboard.md` de GestionViajes:
si cambias `incluir-viajes.sh`, `viajes-middleware.ts` o el binding `TRIPS`, revísalo allí.

**Qué muestra Salud** — lo que sube la laptop con `py colector\subir_oura.py` (repo `romezamario/oura`).
Una gráfica sin datos se cambia por una línea que dice qué le falta. La laptop lee el anillo cada hora
(tarea programada de Windows, ver el README de `romezamario/oura`). Las secciones son las mismas en el
celular (barra de abajo) y en la computadora (fila de arriba): **Hoy** (Hoy, Semana e Historial), **Sueño** (Noche y
Tendencias), **Corazón** (Corazón y estrés; Temperatura y respiración), **Actividad** y **Más** (una lista con
Relaciones, Viajes, Colector y el tema claro/oscuro). El selector 7 d / 30 d / 90 d / 1 año / Todo aparece en
las vistas con tendencias. Arriba siempre están la pila del anillo y "Actualizado hace…"; los dos abren el
panel Colector.

- **Hoy**: los tres anillos del día (sueño, recuperación, actividad), **"Para hoy"** (una frase de qué hacer:
  día tranquilo si la HRV está bajo tu rango, la FC en reposo arriba o la temperatura +0.5 °C sobre tu base;
  dormir temprano, con una hora sugerida, si 2 de las últimas 3 noches fueron de menos de 7 h; menciona el
  estrés de ayer si pasó del 30%) y **"vs. tu normal"**: HRV, FC en reposo, temperatura, respiración, sueño y
  pasos contra tu rango (promedio ± 1 desviación de los 30 días anteriores), con una barrita de tu rango y
  dónde caes; lo que está fuera va primero, solo se pinta amarillo lo que de verdad se salió (una
  temperatura o respiración baja no cuenta como mala) y lo que apenas se salió va en gris. "Para hoy" no
  repite esos valores: dice cuántos se salieron y al tocarlo baja a "vs. tu normal" (en la computadora va a
  todo lo ancho, arriba). Bajo los anillos, **"¿Cómo te sientes?"** (con energía / normal / cansado y una nota
  opcional, uno por día), con un contador "Llevas N de 21 días para afinar tu recuperación" y, si no anotaste
  ayer, un "¿Y ayer?" con los tres emojis.
- **Historial**: tus tres puntuaciones en 30 d, 90 d o 1 año (desde 90 días, promedio por semana); tocar un
  nombre resalta su línea y tocar un punto ofrece abrir ese día en Hoy. Los días que anotaste "Cansado" llevan
  un punto hueco en la recuperación. Abajo, los puntajes de la app de Oura.
- **Tendencias de sueño**: la meta de 8 h es una línea rotulada; la deuda acumulada sale como cifra ("Debes
  2 h 10 min") y su gráfica solo si hay deuda. El horario de sueño sombrea tu horario habitual (mediana de
  las últimas 14 noches) y pinta en naranja las noches que te dormiste 45 min o más tarde.
- **Noche**: una tira de 7 noches (barra = horas, color = eficiencia), el resumen de la noche elegida (horas,
  eficiencia, despertares, horario), sus fases, bloques y ritmo cardiaco; el calendario del mes está en "Ver
  el mes completo". Si una noche no trae fases o ritmo cardiaco (las del historial de la app), lo dice en una
  línea en vez de mostrar cajas vacías.
- **Actividad** abre con "Hoy": pasos contra 8,000, calorías activas, minutos de ejercicio y tu semana
  contra los 150 min de la OMS. Debajo, los pasos del periodo como promedio por día. Cada día con ejercicio
  va en una línea: ✓ confirma el tipo sugerido y ✎ lo cambia o muestra las sesiones; "Confirmar las N
  sugerencias" confirma todas las de la lista de un toque.
- **Colector**: arriba el estado y la pila; corridas por hora, fallas y huecos están en "Ver detalle"
  (abierto solo si algo está mal).
- **Corazón, Temperatura y Actividad**: cada métrica es una tarjeta con el último valor, si está en tu rango y
  una mini gráfica; al tocarla se abre la gráfica completa (en la computadora empiezan abiertas).
- **Aviso del colector**: solo si la laptop sube con una versión del colector más vieja que la que
  necesita el dashboard, o si no pudo actualizarse sola desde el repo (el colector se actualiza solo
  en cada lectura horaria).
- **Semana**: cada domingo se cierra la semana (lunes a domingo) y se compara contra la anterior:
  sueño, hora de dormir, HRV, FC en reposo, recuperación y estrés de día. Abre con una frase (qué mejoró y
  qué empeoró), y cada indicador lleva 7 barritas (una por día), su valor de la semana y el de la anterior;
  los indicadores sin datos no salen. Las reglas de "igual" están tras la "i". Los domingos y lunes, "Hoy"
  tiene una píldora "Resumen semanal listo".
- **Reporte semanal (en la pestaña Semana)**: además de sueño, recuperación y estrés, compara pasos y
  calorías activas por día y el ejercicio de la semana (sesiones y minutos contra los 150 de la OMS; las
  sesiones marcadas "no fue ejercicio" no cuentan). Se calcula al abrir la pestaña; no se envía por correo.
- **Relaciones**: primero "Cómo te sentiste vs. tus puntuaciones" (tu recuperación y sueño promedio según
  lo que anotaste en Hoy, para saber si las fórmulas aciertan); luego cada punto es un día: estrés del día contra el sueño y la HRV de esa noche, hora de
  dormir contra HRV y sueño contra el estrés del día siguiente, con la tendencia y una frase (son
  asociaciones, no causas). Solo se dibujan las que tienen 5 días o más; las demás se listan en una línea
  "Faltan datos para". Se pueden quitar los días de viaje.
- **Viajes**: marca un viaje (lugar, salida, regreso, zona horaria) y compara sueño, hora de dormir,
  HRV, FC en reposo, recuperación y estrés de los 14 días antes, durante y los 3 días al regresar. Si
  la laptop estuvo en otra zona horaria, lo propone solo ("¿Fue un viaje?").

- **Batería del anillo** (píldora arriba; la pila completa está en Colector): el último % con la hora de lectura ("hace 20 min") y si estaba cargando,
  aviso "Batería baja" (amarillo, < 25%) o "Batería crítica" (rojo, < 10%), dibujada como una pila
  que se vacía. Bajo 25% y bajo 10% la laptop además muestra una notificación de Windows.
- **Tus puntuaciones de hoy** (pestaña Hoy): tres puntuaciones propias de 0 a 100 — **Sueño** (duración vs. 8 h,
  eficiencia, profundo, REM, latencia, interrupciones y hora de dormir vs. tu mediana de 14 noches),
  **Recuperación** (HRV, FC en reposo, temperatura y respiración vs. tu promedio de 30 días, más la puntuación
  de sueño, el balance de 7 noches y la actividad de ayer; Listo / Moderado / Descansa) y **Actividad**
  (pasos vs. 8,000, calorías activas vs. tu mediana de 30 días, días con ejercicio y minutos vs. los 150 de la
  OMS en 7 días). Cada una muestra sus componentes; "¿Cómo se calculan?" abre la fórmula completa. Debajo, las
  tres en los últimos 30 días. No son las puntuaciones de Oura.
- **Leer anillo desde este dispositivo** (prueba con Bluefy en iPhone): se conecta, se autentica con
  la clave del anillo (guardada solo en ese navegador) y lee batería, firmware y si el HR diurno y el
  SpO2 están encendidos.
- **Sueño de ese día en bloques**: la noche y las siestas (o una noche partida) en una franja de
  18:00 a 18:00. El hipnograma también dice cuántas veces despertaste, en cuánto te dormiste y cuánto
  estuviste despierto después de dormirte. En el calendario, una noche sin datos dice «🔋 apagado»
  si el anillo se quedó sin batería, o «sin datos».
- **Hoy**: sueño, eficiencia, HR en reposo, HRV, temperatura, cuánto faltó dormir y pasos, cada uno
  con ▲/▼ contra tu promedio de los 7 días anteriores (verde = mejor, rojo = peor).
- **Fases de sueño** de una noche (despierto / REM / ligero / profundo a lo largo de la noche, con el
  % de cada una) y **ritmo cardiaco y HRV** durante esa noche, con el mínimo de HR y el máximo de
  HRV marcados (punto, línea punteada y hora; "sostenido": un solo valor atípico no cuenta) y el
  promedio de la noche. Por defecto la última; el
  **calendario de sueño** (color por eficiencia) cambia la noche.
- Con el selector **7 / 30 / 90 días**: **sueño por noche** (fases apiladas, meta de 8 h) y **deuda
  de sueño acumulada**; **HRV** y **HR en reposo** con la banda de tu rango normal (30 días, desde 3
  noches); **SpO2** y **respiración** por noche con la misma banda; **temperatura** como diferencia
  contra tu línea base; **horario de sueño** (de dormir a despertar) con su **constancia** (hora
  promedio ± minutos; muy constante ≤ 30 min, irregular > 60); **estrés durante el día** (cada 15 min
  despierto y en reposo, tu FC y tu HRV contra tu normal de día de los últimos 14 días: FC arriba y HRV
  abajo = estrés, al revés = recuperación; al moverte no se juzga; minutos de cada uno por día y la curva
  del día; cálculo propio, no el de Oura); **temperatura de la piel a lo largo del
  día** (curva de 24 h de un día contra tu normal a cada hora, con aviso si una hora sube ≥ 0.8 °C);
  **actividad** (pasos y calorías activas); y **ritmo cardiaco del día** por hora con mapa
  de calor día × hora (últimos 14 días).

**Qué muestra Finanzas** — una pestaña por tema; cada pestaña recuerda sus propios filtros al cambiar de
una a otra. Botón de modo claro/oscuro arriba a la derecha.

- **Resumen** — la vista principal:
  - **Periodo** ("Desde/Hasta", por meses): todo lo de la pestaña se calcula sobre él. Sin elegir
    nada son los últimos 3 meses completos (el mes en curso no cuenta: los estados de cuenta
    llegan a mes vencido). Las comparaciones son contra el periodo anterior de la misma duración.
  - **Indicadores de salud**: tasa de ahorro del periodo (y la de 12 meses como referencia),
    flujo neto, gasto mensual vs. tu promedio previo, gastos recurrentes y gasto hormiga
    (cargos de menos de $200). (Las tarjetas «Meses cubiertos con tu saldo» y «Categorías gastando
    más de lo normal» se quitaron; la tabla de categorías al alza sigue más abajo.)
  - **Gráficas**: ingresos vs. gastos por mes (13 meses, todo el historial o por años — clic en
    un mes o un año lo vuelve el periodo), flujo de dinero (Sankey: de dónde entra y en qué se
    va), ingresos y gastos por categoría y por comercio, y flujo neto mensual.
  - **Tablas**: categorías al alza (con tendencia de 12 meses), gastos recurrentes y todas las
    transacciones del periodo.
  - **Editar en lote** (ver abajo) y **alertas** al final: posibles cargos duplicados,
    suscripciones que cambiaron de precio o son nuevas, cargos inusualmente grandes para su
    categoría y cambios fuertes en la tasa de ahorro. "Ver movimientos" filtra la tabla a eso.
- **Resumen → selector de arriba**: el Resumen tiene un selector, como el de Trading, con
  "Resumen | Tarjetas de crédito | Eventos | Shophunters"; cada sección recuerda sus filtros:
  - **Tarjetas de crédito** — todas las tarjetas comparadas en el mismo periodo: cómo se reparte
    el gasto entre ellas, una tabla por tarjeta (gasto, compras, ticket promedio, cambio vs. el
    periodo anterior, pagos y abonos, categoría principal), gasto mensual por tarjeta y para qué
    usas cada una (gasto por categoría y tarjeta). "Gasto" son solo cargos; los pagos van aparte.
  - **Eventos** — viajes, fiestas, etc.: cuánto gastaste en cada uno, en qué categorías y comercios,
    sus transacciones, y un buscador para asignar (o quitar) un evento a varias transacciones. La
    gráfica por evento apila sobre la barra de gastos, en otro color, lo que ya avisó el correo y aún no llega en un estado
    de cuenta («Por correo, sin estado de cuenta» y el gasto «al día»), sin contar dos veces lo ya
    emparejado. Los eventos van del más reciente al más antiguo (por su último cargo), 8 por página.
  - **Shophunters** — aparece solo si hay movimientos con un evento cuyo nombre contiene
    "Shophunters" (p. ej. "2026-09 Shophunters"; los meses nuevos entran solos). Es la vista del
    Resumen con solo esos movimientos, sin tasa de ahorro ni tarjetas de indicadores (es el gasto de
    un evento, no tus finanzas), y la gráfica mensual lleva el promedio móvil de 3 meses y los
    promedios de 3 y 12 meses, contados desde el primer mes con gasto.
- **Categorías y Comercios** — el detalle de una categoría y/o un comercio: gasto mensual con
  promedio móvil de 3 meses (o ingreso, si lo elegido solo tiene abonos), sus movimientos más
  grandes y sus transacciones. Clic en un mes filtra lo de abajo a ese mes.
  Las tablas de transacciones (aquí y en las demás pestañas) muestran 100 filas a la vez, con
  «Mostrar 100 más» y «Mostrar todas», para que la pestaña abra rápido con todo el historial.
- **Gastos recientes** — un calendario con el gasto de cada día coloreado de verde a rojo. Dos
  fuentes: **por correo** (los avisos de compra de Banamex, llegan el mismo día) y **por estado
  de cuenta** (las transacciones sincronizadas, que llegan semanas después; solo suman los cargos
  de tarjetas de crédito). Clic en un día abre su detalle, con **Descargar Excel**; en la vista
  por estado de cuenta cada movimiento se puede editar ahí mismo. En la vista por correo puedes
  **asignar un evento** a los gastos del día (casillas + «Asignar evento») sin esperar al estado de
  cuenta; cuando llega, el cargo que se empareja con ese aviso puede **heredar el evento** (botón
  «Heredar eventos» o desde la tarjeta del movimiento; nunca pisa un evento ya asignado). En la
  vista por correo, la columna «Estado de cuenta» marca con ✓ los avisos cuyo cargo ya llegó (clic
  en el renglón para ver cuál) o «Pendiente». En la
  vista por estado de cuenta también puedes marcar varios movimientos del día y asignarles (o
  quitarles) un evento de una vez, con el bloque «Asignar evento» al final de las tablas.
  - **Meta de gasto diario (por defecto $1,000; se cambia con «Cambiar» y se queda guardada)**: arriba del calendario, el promedio por día del mes, y debajo
    de cada semana (domingo a sábado) el de esa semana, con una barra contra la meta y cuánto
    quedaste por debajo o por encima. Solo cuentan los días que ya están cargados (hasta hoy en
    "por correo"; hasta el último movimiento en "por estado de cuenta").
  - **Posible coincidencia con el correo**: en la vista por estado de cuenta, un clic en un
    movimiento abre una tarjeta con el aviso de correo que probablemente es el mismo cargo (mismo
    monto al centavo, ±1 día) o dice por qué no hay. Es una pista, no una conciliación: no hay un
    identificador común entre las dos fuentes. Los movimientos con coincidencia llevan ✉.
- **Una pestaña por cada cuenta que no es tarjeta** (p. ej. la de cheques) — la misma vista
  que el Resumen, solo con esa cuenta.
- **Trading** (ahora es su propio espacio en la página de inicio, ya no una pestaña de Finanzas) — tres secciones. *QQQ / TQQQ*: análisis técnico (velas, medias móviles, Bollinger, retrocesos de Fibonacci (botón, apagado al abrir), soportes y resistencias
  calculados de los últimos 6 meses con las velas que los originan, volumen contra su promedio,
  patrones chartistas —rectángulo, hombro-cabeza-hombro, bandera, taza con asa, murciélago,
  doble techo/piso— con las reglas que cumple cada uno, RSI, MACD, comparación QQQ vs. TQQQ) y un tablero de indicadores macro de EE. UU. (Fed, inflación, empleo, tasas,
  VIX) con las fechas de los próximos datos. No usa tus finanzas; solo vive aquí para tener todo
  junto.
  *Agente de trading* (tercera sección de la misma pestaña; la simulación va plegada al final, abajo de la cuenta de Alpaca): el saldo de la cuenta simulada (sin dinero real) del agente de trading,
  que vive en su propio repo (`romezamario/trading-agent`): saldo actual, cambio contra los 10,000
  MXN iniciales, peor caída, avance a la meta de 100 M, la gráfica del saldo por día, las
  posiciones abiertas (activo, % de la cuenta, valor, desde cuándo, precio de entrada y actual) y
  las órdenes ejecutadas (fecha, compra/venta, monto, ganancia o pérdida de cada venta, precio, %
  antes → después, comisión). Arriba de las tablas, el cambio del saldo partido en ganancia realizada,
  no realizada (posiciones abiertas, con su costo) y efecto del tipo de cambio sobre el efectivo, que
  el agente guarda en dólares. Arriba de todo eso, en su propio bloque, va la **cuenta de prueba en
  Alpaca** (broker real, dinero simulado, en USD) donde el agente manda las mismas decisiones: la
  gráfica del valor de la cuenta por día, valor de la cuenta (con su diferencia contra los US$100,000 con que abrió), efectivo,
  cambio contra el cierre anterior, ganancia no realizada, posiciones y las últimas órdenes con su
  estado real (ejecutada, en espera de que abra la bolsa, cancelada…); en cada venta, la ganancia o
  pérdida contra el precio promedio de compra de ese activo (antes de comisiones). Sale de `output/alpaca.json`
  de ese repo, que se actualiza cada noche y en la apertura y cierre de la bolsa; si no existe, esa
  parte no se muestra. El botón **Actualizar** de ese bloque la lee en ese momento de la API de Alpaca
  (`/api/alpaca-en-vivo`, solo lecturas y solo la cuenta paper); necesita las variables
  `ALPACA_API_KEY_ID` y `ALPACA_API_SECRET_KEY` en Cloudflare Pages (las mismas llaves que el agente
  tiene en GitHub) y, si faltan, lo dice en rojo y deja los datos guardados. La gráfica de esa cuenta
  también se pide en vivo, con selector **1D / 1M / 1A / Todo** como la de Alpaca: cada 5 minutos en
  1D (las 24 horas, porque las criptos no cierran), cada hora en 1M y por día en el resto
  (`/api/alpaca-historial`); si no se puede leer, muestra el cierre diario guardado. Si Alpaca manda puntos con un valor imposible (a veces reporta el doble del valor real en un tramo), se ocultan los que se alejan más de 30% de las lecturas vecinas y la gráfica avisa cuántos. Lo lee
  `/api/agente-saldo` (función de Cloudflare) del archivo `output/balance.json` de ese repo. Como
  el repo es privado, necesita la variable `GITHUB_TOKEN_AGENTE` en Cloudflare Pages (Settings →
  Variables and Secrets, producción): un token *fine-grained* de GitHub con acceso solo a
  `trading-agent` y permiso **Contents: Read-only**. Sin ella la sección dice que falta configurarla.

- **Wiki** — cómo está hecho el tablero: arquitectura, de dónde sale cada dato, seguridad, modelo
  de datos, cómo se calcula cada indicador y alerta, qué hace cada pestaña, umbrales, limitaciones
  y glosario. Tiene buscador e índice, y cada sección su propio enlace (`#wiki-<sección>`).

Si una pestaña falla al dibujarse (un dato inesperado), solo esa pestaña muestra el error con
**Reintentar**; las demás siguen funcionando.

**Filtros por clic (estilo Power BI)**: en el Resumen y en Tarjetas de crédito, un clic en una
barra (categoría, comercio, tarjeta) o en las filas de Cuenta/Tarjeta/Evento filtra el resto de
la pestaña a eso; lo no seleccionado se atenúa. Clic otra vez lo quita, y los chips de arriba
muestran qué está activo. Cada gráfica sigue mostrando todas sus opciones (solo la filtran las
*otras* selecciones), para poder cambiar de elección. Los filtros por clic afectan el detalle del
gasto, **no** los indicadores de salud ni las alertas: una tasa de ahorro "solo de Comida" no
significa nada. "Otros" (la cola plegada de categorías) no es clicable.

**Excluir del análisis**: en el Resumen, el panel "Excluir del análisis" quita categorías o
eventos de *todo* (indicadores, gráficas, tabla). Por defecto excluye los movimientos entre tus
propias cuentas (Pago TDC, traspasos): pagar la tarjeta desde la cuenta de cheques contaría como
gasto en una y como ingreso en la otra. Es lo inverso del filtro por clic, que aísla una sola.

**Editar categoría/comercio/cuenta en lote** (Resumen y pestañas de cuenta): busca transacciones
por un texto de la descripción (ej. "TELEVIA"), selecciona una o varias (o "Seleccionar todas las
coincidencias", no solo las que se ven), y asígnales categoría, comercio y/o cuenta nuevos. Las
sugerencias salen de lo que ya existe, pero aceptan texto libre (una categoría nueva se crea al
vuelo); un campo en blanco no se toca. Cambiar la cuenta mueve el estado de cuenta completo (te
avisa cuántas transacciones son). Junto con la edición dentro de Gastos recientes y la asignación
de eventos, son las únicas escrituras del frontend, con las mismas políticas de RLS que las
lecturas. Ojo: si vuelves a cargar y sincronizar el mismo PDF desde la app de escritorio, el
upsert por `(documento_id, pagina, linea_cruda)` regresa categoría/comercio a lo que digan las
reglas, y la cuenta a la del JSON — una edición aquí no sobrevive un resync del mismo documento.
Para una corrección que sí debe persistir, agrega o ajusta una regla en "Reglas de
categorización..." en vez de (o además de) editar aquí.

Todas las consultas van sin filtrar por `user_id` explícitamente — las políticas de RLS ya
garantizan que cada usuario solo ve sus propias filas, así que el filtro nunca depende de que el
frontend "se porte bien".

Los colores, specs de las gráficas (barras redondeadas, líneas de 2px, gridlines discretas) y la
paleta categórica (azul/naranja) siguen el skill de dataviz de este proyecto — validada con
su script contra ceguera al color en modo claro y oscuro antes de usarla.

**Deploy:** automático vía [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) en cada
push a `main` que toque `frontend/` — ver "Setup de Cloudflare" abajo para los secrets que
necesita (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, ya cubiertos ahí).

## Setup de Cloudflare (fase 6 — pasos manuales, una sola vez)

El deploy está automatizado en [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
cada push a `main` que toque `frontend/` compila y publica a Cloudflare Pages.
Ese workflow solo empezará a correr en serio cuando exista `frontend/` (fase 5),
pero los pasos de cuenta hay que dejarlos listos antes:

### 1. Cloudflare Pages

1. Crea una cuenta de Cloudflare (tier free) si no tienes una.
2. En el dashboard → **Workers & Pages**, copia tu **Account ID** (aparece en la barra lateral derecha).
3. Ve a **My Profile → API Tokens → Create Token** → "Create Custom Token" con el permiso
   `Account · Cloudflare Pages · Edit`. Copia el token (solo se muestra una vez).
4. El proyecto Pages es `dashboard-personal` (https://dashboard-personal-8uu.pages.dev). El
   workflow lo crea si no existe y no lo publica hasta que Cloudflare Access lo protege
   (`.github/scripts/preparar-dashboard-personal.sh`). El proyecto viejo `dashboard-financiero`
   (dashboard-financiero-c5z.pages.dev) se borró el 2026-11-26.

### 2. GitHub Secrets

En el repo → **Settings → Secrets and variables → Actions → New repository secret**, agrega:

| Secret | Valor |
|---|---|
| `CLOUDFLARE_API_TOKEN` | El token del paso anterior |
| `CLOUDFLARE_ACCOUNT_ID` | El Account ID de Cloudflare |
| `VITE_SUPABASE_URL` | URL de tu proyecto Supabase (misma que en `.env`) |
| `VITE_SUPABASE_ANON_KEY` | La `anon key` pública de Supabase (protegida por RLS, no el `service_role`) |

Estos dos últimos son los mismos valores que `SUPABASE_URL`/`SUPABASE_KEY` de tu `.env` local
(fase 1) — la `anon key`, nunca el `service_role`.

### 3. Cloudflare Access (gate de red, capa adicional a Supabase Auth)

Esto se configura fuera del código, en el dashboard de Cloudflare Zero Trust:

1. **Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. Dominio: el que te asigne Cloudflare Pages (`dashboard-personal-8uu.pages.dev` y `*.dashboard-personal-8uu.pages.dev`, o tu dominio propio).
3. En la política de acceso, restringe por tu email (o el método de login que prefieras: One-Time PIN, Google, etc.).
4. Guarda. A partir de ahí, cualquier visita al sitio pide login de Cloudflare Access antes de llegar
   siquiera a la pantalla de login de Supabase Auth.

### 4. Acceso compartido (un segundo usuario con tus datos)

Un invitado entra con **su propia** cuenta y ve y edita **tus** datos (movimientos, cuentas,
categorías, eventos, avisos de correo, meta diaria), pero no las pestañas Trading ni Wiki. Lo
resuelve la RLS (`supabase/migrations/20261017170000_acceso_compartido.sql`); su correo no va
al repo (es público). Para agregar a alguien:

1. **GitHub → Settings → Secrets → Actions**: crea `CORREOS_INVITADOS` con su correo (varios,
   separados por coma). Luego corre a mano *Actions → Migrar base de datos → Run workflow*: el
   paso "Sincronizar invitados" deja la tabla igual al secreto.
2. **Supabase → Authentication → Users → Invite user** con ese correo (el invitado pone su
   contraseña desde el correo). Solo cuenta un correo **confirmado**.
3. **Cloudflare Zero Trust → Access → Applications →** la del dashboard → su política: agrega
   ese correo, o Access no lo deja llegar al sitio.

Trading solo responde a los correos de la variable `CORREOS_TRADING` de Cloudflare Pages
(separados por coma; sin ella, `romezamario@gmail.com`), según el correo con el que se entró a
Access. Para quitar a alguien: bórralo del secreto y vuelve a correr el workflow (o borra su
usuario en Supabase y de la política de Access).

## Instancia de clientes: Ordena tu Lana (fase 0 del plan de suscripciones)

El mismo código se despliega dos veces: tu dashboard personal (todo lo de arriba, sin cambios) y
**Ordena tu Lana** (ordenatulana.com; antes "FinanzasPersonales"), la versión para clientes, en **otro** proyecto de Supabase y de Cloudflare
Pages, sin Cloudflare Access. La edición se elige al compilar con `VITE_EDICION=producto`, que quita
QQQ/TQQQ + Macro, Shophunters, la Wiki y el agente de trading. Los workflows `deploy-producto.yml` y el job
`migrate-producto` de `db-migrate.yml` no hacen nada (solo dejan un aviso) hasta que existan estos
pasos, que son manuales y se hacen una vez:

1. **Supabase**: crea un proyecto nuevo (tier free mientras no haya clientes que paguen), por ejemplo
   `finanzaspersonales`. Anota su *Project ref*, la contraseña de la base, la URL y la `anon key`.
2. **Cloudflare Pages**: el workflow crea solo el proyecto `ordenatulana` en el primer deploy (el paso
   "Crear proyecto de Pages" falla con "ya existe" en los siguientes y se ignora). **No** le pongas
   Cloudflare Access. Dominio: en *Workers & Pages → ordenatulana → Custom domains* agrega
   `ordenatulana.com` y `www.ordenatulana.com` (el dominio está en Cloudflare, los DNS se crean solos).
   El proyecto anterior, `finanzaspersonales` (`finanzaspersonales-2t6.pages.dev`), se reemplazó por este
   el 2026-10-11 junto con el cambio de marca.
3. **GitHub Secrets** (los de Cloudflare y `SUPABASE_ACCESS_TOKEN` se reusan):

| Secret | Valor |
|---|---|
| `PRODUCTO_SUPABASE_PROJECT_ID` | *Project ref* del proyecto nuevo |
| `PRODUCTO_SUPABASE_DB_PASSWORD` | Contraseña de su base |
| `PRODUCTO_VITE_SUPABASE_URL` | Su URL |
| `PRODUCTO_VITE_SUPABASE_ANON_KEY` | Su `anon key` (nunca el `service_role`) |
| `PRODUCTO_SUPABASE_ACCESS_TOKEN` | Desde el 2026-11-14, el *access token* de la cuenta de la empresa (tecnologia@ordenatulana.com), dueña del proyecto de clientes. Antes era opcional: *access token* de la cuenta/organización dueña del proyecto nuevo, si `SUPABASE_ACCESS_TOKEN` no tiene acceso a él ("does not have the necessary privileges") |
| `PRODUCTO_SUPABASE_ORGANIZACION` | Opcional: id de la organización de Supabase que debe tener el proyecto (lo revisa **Verificar instancia de clientes**). Migración a la cuenta tecnologia@ordenatulana.com: [docs/migracion-supabase-clientes.md](docs/migracion-supabase-clientes.md) |

4. Corre a mano **Migrar base de datos** y **Deploy Ordena tu Lana** desde la pestaña Actions
   (`workflow_dispatch`); después se actualizan solos con cada push a `main`.

**Pruebas antes de publicar**: cada push a `main` publica la edición de clientes solo en el sitio de
**pruebas**, https://pruebas.ordenatulana.pages.dev. **ordenatulana.com no cambia** hasta que, después de
revisar pruebas, corras *Actions → Deploy Ordena tu Lana → Run workflow* con destino **produccion** (publica
lo que hay en `main` en ese momento). Las dos direcciones usan la **misma base de datos** de clientes, así que
las cuentas y movimientos que crees en pruebas son reales, y las migraciones se siguen aplicando al hacer push.
Los enlaces de los correos de registro y contraseña llevan a ordenatulana.com (el *Site URL*), no a pruebas.

Sin sesión, Ordena tu Lana abre en su **página de inicio** (qué hace, privacidad, planes Gratis /
Básico / Pro con el mensual primero; el anual muestra su total y debajo lo que equivale al mes y el ahorro y preguntas frecuentes); "Entrar" abre el inicio de sesión en una ventana flotante sobre la misma página (`#entrar`)
y "Empieza gratis" o cualquier botón de plan, al registro (`#registro`). Tu edición personal sigue entrando
directo al inicio de sesión.

**Cuentas de clientes (fase 1)**: registro con verificación por correo, recuperar contraseña, términos y
aviso de privacidad (`#terminos`, `#privacidad`, borradores sin revisión legal en `frontend/src/components/Legal.tsx`;
durante la beta el domicilio es solo la ciudad) y **Mi cuenta** (nombre, contraseña, exportar los
movimientos a CSV y borrar la cuenta con todos sus datos). Configuración única en el Supabase de clientes:

1. **Authentication → URL Configuration**: *Site URL* (`https://ordenatulana.com`) y *Redirect URLs*
   (ordenatulana.com, www y el sitio de pruebas) los aplica el workflow *Correos de Ordena tu Lana*
   (`supabase/correos/aplicar.mjs`), junto con las plantillas; no los cambies en el panel.
2. **Authentication → Sign In / Providers → Email**: deja activado *Confirm email*.
3. **Correos con la marca Ordena tu Lana**: las plantillas viven en `supabase/correos/` y el workflow
   *Correos de Ordena tu Lana* las aplica solo (no las pegues en el panel: se sobrescriben). Sus
   enlaces llevan al sitio (`/?token_hash=…&type=…`), no a supabase.co. Para que también el **remitente**
   sea propio, agrega en GitHub los secretos `PRODUCTO_SMTP_PASS` (API key de Resend) y
   `PRODUCTO_SMTP_REMITENTE` (`hola@ordenatulana.com`; el dominio se verifica en Resend con su botón para Cloudflare) y corre el
   workflow. Para otro SMTP (p. ej. Gmail con contraseña de aplicación) agrega también `PRODUCTO_SMTP_HOST`,
   `PRODUCTO_SMTP_USUARIO` y `PRODUCTO_SMTP_PUERTO`. Sin esos secretos no se aplica nada (el plan gratuito de
   Supabase no deja cambiar las plantillas sin SMTP propio) y los correos siguen saliendo en inglés de
   Supabase, que solo manda unos pocos por hora.

**Subir estados de cuenta (fase 2)**: con sesión, el botón **Subir estado de cuenta** (y el del tablero
vacío) lee el PDF en el navegador del cliente: el archivo no se sube a ningún lado, solo se guardan los
movimientos. Lee Banamex (cheques y tarjetas de crédito) e Invex (tarjeta de crédito), igual que la app de
escritorio; antes de guardar muestra los movimientos, los totales de cargos y abonos, y pide nombre de la
cuenta y últimos 4 dígitos. Subir el mismo PDF dos veces no duplica nada. Si no sabemos leer el banco (o el
cliente avisa que faltan movimientos), puede enviar una **muestra anonimizada** (cada número → 0, cada nombre →
X; la ve antes de enviarla) que queda en la tabla `muestras_estados_cuenta` del Supabase de clientes, para
escribir el lector de ese banco. Un PDF escaneado (sin texto) no se puede leer.

Las filas que Banamex imprime como imágenes de letras (p. ej. "SU ABONO...GRACIAS" en las tarjetas) se leen
igual que en la app de escritorio, con la misma tabla de letras (`frontend/src/lib/importar/glifos.ts`). Los
movimientos llegan ya categorizados con una **base general de reglas** (`frontend/src/lib/importar/reglasBase.ts`,
armada a partir de las reglas de la app de escritorio, solo con cadenas y servicios conocidos); volver a subir un
PDF no pisa lo que el cliente ya cambió.

**Plantilla de Excel**: en la misma pantalla, "Descarga la plantilla de Excel" baja
`plantilla-ordena-tu-lana.xlsx` (hoja *Movimientos* con Fecha, Descripción, Monto, Tipo —lista Gasto/Ingreso— y Categoría y
Comercio opcionales, y hoja *Instrucciones* con un ejemplo). El cliente la llena y la sube por el mismo botón (también acepta
`.csv`, incluido el de "Exportar mis datos"); se lee en el navegador, ve la vista previa con totales y las filas que no
se entendieron, y elige a qué cuenta van (una que ya tiene o una nueva, con últimos 4 opcionales y si es tarjeta de
crédito). Volver a subir el archivo con filas nuevas solo agrega las nuevas.

**Capturar a mano**: debajo de las dos tarjetas, un formulario para un movimiento a la vez (gasto o ingreso, fecha,
monto, descripción, categoría y comercio opcionales —si la categoría queda vacía se usan las reglas base— y la cuenta).
Cae en la misma cuenta que la plantilla; dos movimientos idénticos se guardan como dos. Los capturados en esa visita
se pueden "Deshacer".

**Administración**: quien tiene su correo (confirmado) en la tabla `administradores` ve el botón
**Administración** con las muestras de los clientes: copiar el texto para pedirle a Claude el lector,
descargarlo, cambiar su estado (nueva, en revisión, resuelta, descartada) o borrarla. Para agregar un
administrador, una migración que inserte su correo.

La app de escritorio sigue sincronizando solo con tu instancia personal.

**Planes y cobros (fase 3, modo de prueba)**: en **Mi cuenta → Plan** el cliente ve su plan (los primeros
14 días desde el registro son una prueba de Básico sin tarjeta; después, Gratis), elige Básico o Pro, anual
o mensual, y paga en Mercado Pago; también cancela ahí (deja de cobrarse y conserva el plan hasta el fin de
lo pagado). **El sitio de pruebas cobra con credenciales de prueba y ordenatulana.com con las de
producción**, sobre la misma base: el build de producción lleva `VITE_MP_MODO=produccion` (sin él,
`PAGOS_EN_PRUEBA` es `true` y Mi cuenta avisa que nada se cobra de verdad), las funciones eligen el token
por el sitio que llama y cada suscripción guarda su `entorno`. Como las tarjetas de prueba son públicas y
un plan de prueba valdría también en producción, en el sitio de pruebas solo pagan los administradores. Lo hacen tres Edge Functions de Supabase (`supabase/functions/`), que despliega
`funciones-producto.yml` al proyecto de clientes. Para que cobren (con usuarios de prueba):

1. En [Mercado Pago Developers](https://www.mercadopago.com.mx/developers/panel/app) crea una aplicación
   (**Suscripciones**) en tu cuenta real y, en *Cuentas de prueba*, un **comprador** de prueba.
2. En *Credenciales de prueba* de esa aplicación pulsa *Activar credenciales* y copia el **Access Token** y la
   **Public Key** (ambos empiezan con `APP_USR-`; lo que importa es que sean los de prueba).
3. *Webhooks → Configurar notificaciones → Modo de prueba*: URL
   `https://<project-ref de clientes>.supabase.co/functions/v1/webhook-mercadopago?entorno=prueba`, evento **Planes y
   suscripciones**. La **clave secreta** es la misma que la de Modo productivo y va en
   `PRODUCTO_MP_WEBHOOK_SECRET_PRODUCCION` (ver abajo).
4. GitHub Secrets: `PRODUCTO_MP_ACCESS_TOKEN` y `PRODUCTO_MP_PUBLIC_KEY` (paso 2) y `PRODUCTO_MP_CORREO_COMPRADOR_PRUEBA`: el correo **real** del comprador de prueba (entra con su
   usuario y contraseña a mercadopago.com.mx y míralo en su perfil; uno adivinado da 400 "User bad request").
   Después corre *Actions → Funciones de cobro → Run workflow* (y un deploy, para la Public Key).
5. Prueba en https://pruebas.ordenatulana.pages.dev: Mi cuenta → Suscribirme → el formulario de tarjeta de
   Mercado Pago aparece ahí mismo (tarjeta de prueba `5474 9254 3267 0366`, CVV `123`, titular `APRO`) y el
   plan se activa al momento. Sin la Public Key, "Suscribirme" lleva a la página de Mercado Pago; al abrir
   Mi cuenta se consulta a Mercado Pago cualquier suscripción pendiente, aunque el webhook no avise.

Para cobrar de verdad en ordenatulana.com: en *Credenciales de producción* de la misma aplicación copia el
**Access Token** y la **Public Key**; en *Webhooks → Modo productivo* pon la URL **sin** `?entorno=prueba`,
evento **Planes y suscripciones**. GitHub Secrets: `PRODUCTO_MP_ACCESS_TOKEN_PRODUCCION`,
`PRODUCTO_MP_PUBLIC_KEY_PRODUCCION` y `PRODUCTO_MP_WEBHOOK_SECRET_PRODUCCION` (la clave secreta del webhook es la
misma en ambos modos, así que es el único secreto de webhook; los demás `PRODUCTO_MP_*` sin sufijo son los de prueba). Corre *Funciones de cobro* y luego *Deploy Ordena tu Lana* con destino
`produccion`; cada vez que cambies un secreto `PRODUCTO_MP_*` (p. ej. al regenerar la clave del webhook), vuelve
a correr *Funciones de cobro*. Sin el Access Token de
producción, ordenatulana.com responde "Los pagos todavía no están disponibles". Los límites de cada plan (cuentas,
historial, reglas) están en la tabla `planes` pero **todavía no se aplican**.

**Aislamiento entre usuarios**: `supabase/tests/correr.sh` aplica todas las migraciones a un Postgres
desechable y prueba que un usuario no puede ver, cambiar, borrar ni referenciar filas de otro, y que
borrar un usuario borra todas sus filas. Corre en CI (job `rls`); localmente:
`PGHOST=localhost PGUSER=postgres PGPASSWORD=... supabase/tests/correr.sh` (nunca contra Supabase).

## Gastos recientes (avisos de compra de Banamex)

La pestaña **Gastos recientes** muestra los cargos que Banamex avisa por correo, un día por
sección, con ciudad y subtotales. Vive en su propia tabla (`gastos_correo`, migración
`20261004210000_add_gastos_correo.sql`), aparte de `transacciones`: el aviso llega el mismo día y
el estado de cuenta semanas después, y mezclarlos duplicaría cargos. Cada aviso puede llevar un
evento (`gastos_correo.evento_id`, migración `20261010120000_gastos_correo_evento.sql`), el mismo
catálogo `eventos` de las transacciones.

**Desde el 2026-11-20 también se revisa en la nube, sin la laptop**: la Edge Function
`revisar-gmail` de Supabase lee los avisos de los últimos 3 días cada 15 minutos (pg_cron) con el
mismo permiso de solo lectura y las mismas reglas que la app de escritorio, y los guarda igual en
`gastos_correo`. En el dashboard, "Gastos recientes → Por correo" muestra cuándo se revisó por
última vez, lo pendiente (sin categoría, códigos de ciudad) y el botón **Revisar ahora**. La app de
escritorio la mantiene al día sola: cada **Revisar Gmail y subir** (y cada "Sincronizar a
Supabase...") sube tus reglas y códigos de ciudad a `preferencias` y tu permiso de Gmail
(`data/gmail/token.json`) al esquema `privado`, que la API no expone
(`python -m sync.gmail_nube [--revisar] [--comparar 30]` hace lo mismo a mano). Migración
`20261120030000_gmail_en_la_nube.sql`, workflow `funciones.yml`.

**Si el permiso vence, se reconecta desde el dashboard** (2026-11-20): en "Por correo", **Conectar
Gmail** / **Reconectar Gmail** te lleva a Google, autorizas la lectura y vuelves al dashboard, que
revisa en ese momento. Lo hace la Edge Function `gmail-oauth` (migración
`20261120050000_gmail_autorizacion_web.sql`). La app de escritorio ya no pisa una conexión que
funciona: solo sube su permiso si la nube no tiene uno o Google rechazó el que tiene. Preparación,
una sola vez:

1. En [Google Cloud Console](https://console.cloud.google.com/), mismo proyecto del cliente de
   escritorio → **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**,
   tipo **Aplicación web**. En **URI de redireccionamiento autorizados** agrega
   `https://<id-del-proyecto>.supabase.co/functions/v1/gmail-oauth` (el mismo dominio de
   `SUPABASE_URL`). Guarda el ID y el secreto del cliente.
2. En GitHub → Settings → Secrets and variables → Actions, crea `GMAIL_WEB_CLIENT_ID` y
   `GMAIL_WEB_CLIENT_SECRET`, y corre el workflow **Edge Functions (Supabase personal)**
   (`funciones.yml`): publica `gmail-oauth` y le pasa esos secretos.
3. **Pantalla de consentimiento de OAuth → Publicar app** (de "Testing" a "In production"). En
   "Testing", Google vence el permiso a los 7 días; en producción dura hasta que lo revoques. Para
   uso personal no hace falta la verificación de Google: al autorizar sale "Google no verificó esta
   app" → **Configuración avanzada → Ir a … (no seguro)**.

La app de escritorio ya no tiene pestaña de Gmail (se quitó el 2026-11-27: la revisión corre
en la nube cada 15 minutos). "Sincronizar a Supabase..." sigue subiendo tus reglas de
categorización para que la nube las use. Si alguna vez quieres leer los avisos desde la laptop,
queda la terminal:

```
python -m sync.gmail_gastos --dias 3 --subir
```

1. `sync/gmail_gastos.py` lee los avisos con la API de Gmail (solo lectura), los categoriza con tu
   `transform/reglas_categorizacion.json` y escribe `data/gastos_correo/AAAA-MM-DD.json`. Imprime
   los comercios "Sin categoría", los códigos de ciudad sin confirmar y los correos que no pudo leer.
2. `sync/gastos_correo.py` (con `--subir`) los sube a `gastos_correo` iniciando sesión con tu
   usuario (`SUPABASE_EMAIL`/`SUPABASE_PASSWORD` del `.env`, el mismo login que "Sincronizar a
   Supabase..."); la RLS solo le deja escribir tus propias filas. No hace falta ninguna otra clave.

Los avisos de retiro/compra con tu cuenta de cheques o Priority (débito) no traen el comercio:
no se suman como gastos ni se suben; se guardan aparte en `data/gastos_correo/debitos.json` y la
pestaña solo dice cuántos hubo y por cuánto.

Es idempotente: se puede correr todos los días (o varias veces al día) sin duplicar nada. Solo
sube los días que cambiaron desde la última subida, y los manda juntos (hasta 500 gastos por
llamada) en vez de uno por uno. Solo
descarga de Gmail los correos que todavía no están en `data/gastos_correo/`; los ya guardados se
recategorizan en tu computadora con las reglas actuales (así una regla nueva corrige también los
gastos viejos). Si Gmail limita las consultas por minuto, reintenta solo con esperas crecientes; si
aun así no alcanza, guarda lo que leyó y te pide volver a intentar en un par de minutos.
La configuración de Gmail (OAuth de escritorio) está explicada al inicio de `sync/gmail_gastos.py`.
Las ciudades confirmadas están en ese mismo archivo; agrega más en `data/gastos_correo/ciudades.json`,
por ejemplo `{"CIU": "Ciudad Apodaca"}`.

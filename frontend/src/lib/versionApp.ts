// La app abierta siempre en la versión publicada (2026-12-04, Mario: "cuando cierro y vuelvo a abrir, la app se
// vuelve a una versión anterior"). El iPhone puede revivir la app con el JS que ya tenía en memoria, y el
// service worker/la caché pueden entregar un HTML viejo. Cada build escribe /version.json (vite.config.ts,
// `versionApp`); al abrir y al volver al frente se compara con la del código que corre y, si hay otra, se
// recarga una sola vez por versión (sessionStorage evita un ciclo si algo sigue sirviendo lo viejo).

const CLAVE = "version-app:recargada";

export function debeRecargarPorVersion(actual: string, publicada: string | null, yaRecargadaA: string | null): boolean {
  return !!publicada && publicada !== actual && yaRecargadaA !== publicada;
}

async function revisar(actual: string): Promise<void> {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store", credentials: "same-origin" });
    if (!r.ok || !(r.headers.get("Content-Type") ?? "").includes("json")) return;
    const { version } = (await r.json()) as { version?: string };
    let ya: string | null = null;
    try {
      ya = sessionStorage.getItem(CLAVE);
    } catch {
      /* sin sessionStorage */
    }
    if (!version || !debeRecargarPorVersion(actual, version, ya)) return;
    try {
      sessionStorage.setItem(CLAVE, version);
    } catch {
      /* sin sessionStorage */
    }
    window.location.reload();
  } catch {
    /* sin red o sesión de Access vencida: se queda como está */
  }
}

export function vigilarVersion(actual: string): void {
  void revisar(actual);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void revisar(actual);
  });
}

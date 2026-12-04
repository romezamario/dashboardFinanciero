// App instalada en el iPhone ("Agregar a inicio", 2026-11-28): no tiene barra
// del navegador, así que no hay botón de recargar. Si la app vuelve al frente
// después de un buen rato, se recarga sola para traer los datos nuevos (el
// colector de Oura sube cada hora). El hash y sessionStorage guardan el espacio
// y la pestaña, así que vuelve a donde estaba.

/** Minutos en segundo plano a partir de los cuales se recarga. */
export const MINUTOS_PARA_RECARGAR = 30;

export function debeRecargar(ocultaDesde: number | null, ahora: number): boolean {
  return ocultaDesde !== null && ahora - ocultaDesde >= MINUTOS_PARA_RECARGAR * 60_000;
}

/** ¿Corre como app instalada (pantalla completa) y no en una pestaña? */
export function esAppInstalada(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

export function recargarAlVolver(): void {
  let ocultaDesde: number | null = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      ocultaDesde = Date.now();
    } else if (debeRecargar(ocultaDesde, Date.now())) {
      window.location.reload();
    } else {
      ocultaDesde = null;
    }
  });
}

// Apps propias por espacio (2026-11-29, Mario: "agregarlo directamente para la
// sección de salud como aplicación de inicio", como Viajes en /viajes/): la
// ruta /salud/ sirve el mismo index.html (Cloudflare Pages lo da para cualquier
// ruta sin archivo), pero con su propio manifiesto (start_url y scope
// /salud/), icono y nombre, así "Agregar a inicio" desde ahí crea la app
// "Salud", que abre directo en ese espacio. OJO: Safari lee el manifiesto al
// cargar el HTML, así que vite.config.ts genera dist/salud/index.html con el
// de Salud ya puesto; el cambio con JS de aquí abajo solo cubre el resto.

export interface AppDeEspacio {
  /** Prefijo de ruta, también el start_url/scope de su manifiesto. */
  ruta: string;
  /** Espacio que abre (hash #<espacio>). */
  espacio: string;
  nombre: string;
  manifiesto: string;
  iconoApple: string;
}

export const APPS_DE_ESPACIO: readonly AppDeEspacio[] = [
  {
    ruta: "/salud/",
    espacio: "salud",
    nombre: "Salud",
    manifiesto: "/app/salud.webmanifest",
    iconoApple: "/app/salud-apple-touch-icon.png",
  },
  // Tareas (2026-12-04): el manifiesto y los íconos vienen del repo Tareas (app/),
  // copiados por .github/scripts/incluir-tareas.sh.
  {
    ruta: "/tareas/",
    espacio: "tareas",
    nombre: "Tareas",
    manifiesto: "/app/tareas.webmanifest",
    iconoApple: "/app/tareas-apple-touch-icon.png",
  },
];

/** La app de espacio que toca a esta ruta ("/salud" o "/salud/…"). */
export function appDeRuta(pathname: string, apps: readonly AppDeEspacio[] = APPS_DE_ESPACIO): AppDeEspacio | undefined {
  const ruta = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return apps.find((a) => ruta.startsWith(a.ruta));
}

/** Hash con el que debe arrancar: sin hash, el espacio de la app; con hash
 * (p. ej. "‹ Inicio" lo dejó en "#"), se respeta solo si no está vacío. */
export function hashDeArranque(app: AppDeEspacio, hash: string): string {
  return hash === "" || hash === "#" ? `#${app.espacio}` : hash;
}

/** Cambia manifiesto, icono y nombre de la página por los de la app de la ruta
 * actual, antes de que el usuario toque "Agregar a inicio". */
export function prepararAppDeEspacio(): void {
  const app = appDeRuta(window.location.pathname);
  if (!app) return;
  const hash = hashDeArranque(app, window.location.hash);
  if (hash !== window.location.hash) {
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
  }
  document.querySelector('link[rel="manifest"]')?.setAttribute("href", app.manifiesto);
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute("href", app.iconoApple);
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", app.nombre);
  document.title = app.nombre;
}

/** El iPhone pide el icono de "Agregar a inicio" sin la cookie de Cloudflare
 * Access: recibe la página de login y pone una letra ("M") en lugar del icono
 * (visto 2026-11-29). La página sí tiene la cookie, así que lo baja ella y lo
 * deja incrustado como data: URL, que el iPhone usa sin pedir nada. */
export async function incrustarIconoApple(): Promise<void> {
  const enlace = document.querySelector('link[rel="apple-touch-icon"]');
  const href = enlace?.getAttribute("href");
  if (!enlace || !href || href.startsWith("data:")) return;
  try {
    const respuesta = await fetch(href, { credentials: "include" });
    const tipo = respuesta.headers.get("content-type") ?? "";
    if (!respuesta.ok || !tipo.startsWith("image/")) return;
    const datos = await respuesta.blob();
    const url = await new Promise<string>((resolver, rechazar) => {
      const lector = new FileReader();
      lector.onload = () => resolver(String(lector.result));
      lector.onerror = () => rechazar(lector.error);
      lector.readAsDataURL(datos);
    });
    enlace.setAttribute("href", url);
  } catch {
    // Sin red o sin sesión: se queda el enlace normal.
  }
}

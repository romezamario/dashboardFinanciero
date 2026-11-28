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

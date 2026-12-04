// Service worker de la app instalable (edición personal; lo registra main.tsx
// solo en producción). Hace dos cosas, nada más:
//  1. Páginas (abrir la app, recargar): primero la red, sin la caché HTTP (v2,
//     2026-12-04: la app volvía a una versión anterior); si no hay conexión,
//     la última copia guardada de esa ruta (o de "/"), para que la app abra en
//     vez de mostrar el error de Safari. Los datos (Supabase) siguen necesitando red.
//  2. /assets/* (JS y CSS con huella en el nombre, nunca cambian): de la caché
//     si ya están, así la app abre rápido y una pestaña vieja no se rompe
//     después de un deploy.
// No toca /api, /viajes, /macro.json ni nada de otro dominio (Supabase,
// Cloudflare Access): pasan directo a la red como si no existiera.
// Cloudflare Access: si la sesión venció, la red responde una redirección al
// login de Access; se entrega tal cual (no se guarda) y el navegador la sigue.

const VERSION = "v2";
const CACHE_PAGINAS = `paginas-${VERSION}`;
const CACHE_ASSETS = `assets-${VERSION}`;
const MAXIMO_ASSETS = 120;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    (async () => {
      const vigentes = [CACHE_PAGINAS, CACHE_ASSETS];
      for (const nombre of await caches.keys()) {
        if (!vigentes.includes(nombre)) await caches.delete(nombre);
      }
      await self.clients.claim();
    })(),
  );
});

function sePuedeGuardar(respuesta) {
  return respuesta && respuesta.ok && respuesta.type === "basic" && !respuesta.redirected;
}

async function recortar(cache) {
  const llaves = await cache.keys();
  for (let i = 0; i < llaves.length - MAXIMO_ASSETS; i++) await cache.delete(llaves[i]);
}

async function pagina(peticion) {
  const cache = await caches.open(CACHE_PAGINAS);
  const ruta = new URL(peticion.url).pathname;
  try {
    const respuesta = await fetch(peticion, { cache: "no-store" });
    if (sePuedeGuardar(respuesta)) await cache.put(ruta, respuesta.clone());
    return respuesta;
  } catch (error) {
    const guardada = (await cache.match(ruta)) ?? (await cache.match("/"));
    if (guardada) return guardada;
    throw error;
  }
}

async function asset(peticion) {
  const cache = await caches.open(CACHE_ASSETS);
  const guardado = await cache.match(peticion);
  if (guardado) return guardado;
  const respuesta = await fetch(peticion);
  if (sePuedeGuardar(respuesta)) {
    await cache.put(peticion, respuesta.clone());
    recortar(cache);
  }
  return respuesta;
}

self.addEventListener("fetch", (evento) => {
  const peticion = evento.request;
  if (peticion.method !== "GET") return;
  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) return;
  if (/^\/(api|viajes)(\/|$)/.test(url.pathname) || url.pathname === "/macro.json") return;

  if (peticion.mode === "navigate") {
    evento.respondWith(pagina(peticion));
  } else if (url.pathname.startsWith("/assets/")) {
    evento.respondWith(asset(peticion));
  }
});

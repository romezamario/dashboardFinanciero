import { describe, expect, it } from "vitest";
import { APPS_DE_ESPACIO, appDeRuta, debeRecargar, hashDeArranque, MINUTOS_PARA_RECARGAR } from "./appInstalada";

describe("debeRecargar", () => {
  const minuto = 60_000;
  it("no recarga si nunca se ocultó", () => {
    expect(debeRecargar(null, 10 * 60 * minuto)).toBe(false);
  });
  it("no recarga tras un rato corto", () => {
    expect(debeRecargar(0, (MINUTOS_PARA_RECARGAR - 1) * minuto)).toBe(false);
  });
  it("recarga desde el umbral", () => {
    expect(debeRecargar(0, MINUTOS_PARA_RECARGAR * minuto)).toBe(true);
  });
});

describe("apps de espacio", () => {
  const salud = APPS_DE_ESPACIO[0];
  it("reconoce /salud con o sin diagonal y subrutas", () => {
    expect(appDeRuta("/salud")?.espacio).toBe("salud");
    expect(appDeRuta("/salud/")?.espacio).toBe("salud");
    expect(appDeRuta("/salud/x")?.espacio).toBe("salud");
  });
  it("no confunde otras rutas", () => {
    expect(appDeRuta("/")).toBeUndefined();
    expect(appDeRuta("/saludable/")).toBeUndefined();
    expect(appDeRuta("/viajes/")).toBeUndefined();
  });
  it("arranca en el espacio si no hay hash y respeta uno existente", () => {
    expect(hashDeArranque(salud, "")).toBe("#salud");
    expect(hashDeArranque(salud, "#")).toBe("#salud");
    expect(hashDeArranque(salud, "#finanzas")).toBe("#finanzas");
  });
});

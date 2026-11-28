import { describe, expect, it } from "vitest";
import { debeRecargar, MINUTOS_PARA_RECARGAR } from "./appInstalada";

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

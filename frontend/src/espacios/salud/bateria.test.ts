import { describe, expect, it } from "vitest";
import { detectarCargas, duracionBateria, textoDias, textoDuracion, type LecturaPct } from "./bateria";

/** Lecturas horarias desde `inicio` (UTC) con los % dados; `c` marca cargando. */
function serie(inicio: string, pcts: (number | [number, boolean])[]): LecturaPct[] {
  const t0 = new Date(inicio).getTime();
  return pcts.map((p, i) => {
    const [pct, cargando] = Array.isArray(p) ? p : [p, false];
    return { pct, cargando, en: new Date(t0 + i * 3_600_000).toISOString() };
  });
}

describe("detectarCargas", () => {
  it("una subida sin `cargando` cuenta como carga y termina en la lectura más llena", () => {
    const c = detectarCargas(serie("2026-12-10T00:00:00Z", [30, 29, 70, 100, 100, 99]));
    expect(c).toHaveLength(1);
    expect(c[0].pctInicio).toBe(29);
    expect(c[0].pctFin).toBe(100);
    // El 100 de las 04:00 ya fuera de la base: la batería corre desde ahí.
    expect(c[0].fin).toBe("2026-12-10T04:00:00.000Z");
  });

  it("`cargando` sin subir también es carga; el ruido de ±2 puntos no", () => {
    expect(detectarCargas(serie("2026-12-10T00:00:00Z", [50, 52, 50, 51, 49]))).toHaveLength(0);
    expect(detectarCargas(serie("2026-12-10T00:00:00Z", [98, [99, true], [100, true], 99]))).toHaveLength(1);
  });

  it("no depende del orden de entrada", () => {
    const l = serie("2026-12-10T00:00:00Z", [20, 90, 89]).reverse();
    expect(detectarCargas(l)[0].pctFin).toBe(90);
  });
});

describe("duracionBateria", () => {
  it("horas desde la carga, ritmo por día y días restantes", () => {
    // Carga a 100% y luego baja 1 punto por hora durante 24 h → 24 %/día.
    const pcts = [10, 100, ...Array.from({ length: 24 }, (_, i) => 99 - i)];
    const d = duracionBateria(serie("2026-12-10T00:00:00Z", pcts));
    expect(d.ultima?.pctFin).toBe(100);
    expect(d.cargandoAhora).toBe(false);
    expect(d.horasDesdeCarga).toBe(24);
    expect(d.bajo).toBe(24);
    expect(d.porDia).toBeCloseTo(24);
    expect(d.diasRestantes).toBeCloseTo(76 / 24);
    expect(d.diasPorCarga).toBeCloseTo(100 / 24);
  });

  it("sin ritmo con muy pocas horas desde la carga", () => {
    const d = duracionBateria(serie("2026-12-10T00:00:00Z", [10, 100, 99, 98]));
    expect(d.horasDesdeCarga).toBe(2);
    expect(d.porDia).toBeNull();
    expect(d.diasRestantes).toBeNull();
  });

  it("en la base ahora", () => {
    expect(duracionBateria(serie("2026-12-10T00:00:00Z", [40, 39, [60, true]])).cargandoAhora).toBe(true);
  });

  it("ciclos completos entre cargas y su promedio; recargas seguidas no cuentan", () => {
    const l = [
      ...serie("2026-12-01T00:00:00Z", [5, 100]),
      // 3 días después, a 20%, se carga otra vez.
      ...serie("2026-12-04T01:00:00Z", [20, 100]),
      // 2 h después otra recarga (topping up): no es un ciclo.
      ...serie("2026-12-04T03:00:00Z", [90, 100]),
      ...serie("2026-12-06T04:00:00Z", [40]),
    ];
    const d = duracionBateria(l);
    expect(d.ciclos).toHaveLength(1);
    expect(d.ciclos[0].dias).toBeCloseTo(3);
    expect(d.ciclos[0].bajo).toBe(80);
    expect(d.promedioDiasCiclo).toBeCloseTo(3);
    expect(d.horasDesdeCarga).toBe(48);
  });

  it("sin cargas en las lecturas", () => {
    const d = duracionBateria(serie("2026-12-10T00:00:00Z", [80, 79, 78]));
    expect(d.ultima).toBeNull();
    expect(d.porDia).toBeNull();
    expect(duracionBateria([]).ultima).toBeNull();
  });
});

describe("textos", () => {
  it("duración y días", () => {
    expect(textoDuracion(0.5)).toBe("30 min");
    expect(textoDuracion(17.2)).toBe("17 h");
    expect(textoDuracion(24)).toBe("1 día");
    expect(textoDuracion(53)).toBe("2 días y 5 h");
    expect(textoDuracion(47.8)).toBe("2 días");
    expect(textoDias(2.4)).toBe("~2.5 días");
    expect(textoDias(3.1)).toBe("~3 días");
    expect(textoDias(0.5)).toBe("~12 h");
  });
});

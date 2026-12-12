import { describe, expect, it } from "vitest";
import { contarFueraDeNormal, estadoContraBanda, horaSugeridaDormir, nivelContraBanda, paraHoy, unirMotivos, vsNormal } from "./consejo";
import { fechaHumana, posicionHora18, ventanaNoches } from "./experiencia";
import type { DiaEstres } from "./indicadores";
import type { DiaSalud } from "./salud";

const fecha = (i: number) => {
  const d = new Date(Date.UTC(2026, 10, 1 + i));
  return d.toISOString().slice(0, 10);
};

/** 10 noches iguales (HRV 50 ± 2, FC 54 ± 1, 7.5 h, a las 23:00) y una última `ultima`. */
function historia(ultima: NonNullable<DiaSalud["noche"]>, extra: Partial<DiaSalud> = {}): DiaSalud[] {
  const dias: DiaSalud[] = Array.from({ length: 10 }, (_, i) => ({
    fecha: fecha(i),
    noche: { hrv_ms: 50 + (i % 2 ? 2 : -2), rhr: 54 + (i % 2 ? 1 : -1), skin_temp: 35 + (i % 2 ? 0.1 : -0.1), metrics: { asleep_min: 450 }, start: "23:00" },
  }));
  dias.push({ fecha: fecha(10), noche: ultima, ...extra });
  return dias;
}

describe("estadoContraBanda", () => {
  it("bajo, normal, alto y sin banda", () => {
    expect(estadoContraBanda(1, 2, 3)).toBe("bajo");
    expect(estadoContraBanda(2.5, 2, 3)).toBe("normal");
    expect(estadoContraBanda(4, 2, 3)).toBe("alto");
    expect(estadoContraBanda(4, null, 3)).toBeNull();
  });
});

describe("nivelContraBanda", () => {
  it("dentro, apenas y fuera (media desviación o el mínimo, lo que sea mayor)", () => {
    expect(nivelContraBanda(14.2, 14, 14.4, 14.2, 0.5)).toBe("dentro");
    expect(nivelContraBanda(13.8, 14, 14.4, 14.2, 0.5)).toBe("poco");
    expect(nivelContraBanda(13.4, 14, 14.4, 14.2, 0.5)).toBe("fuera");
    expect(nivelContraBanda(44, 48, 52, 50, 0)).toBe("fuera");
    expect(nivelContraBanda(47.5, 48, 52, 50, 0)).toBe("poco");
  });
});

describe("vsNormal", () => {
  it("HRV baja = malo, FC normal = bueno, pasos contra la meta", () => {
    const filas = vsNormal(historia({ hrv_ms: 40, rhr: 54, metrics: { asleep_min: 450 } }, { actividad: { steps: 5000 } }));
    const hrv = filas.find((f) => f.clave === "hrv")!;
    expect(hrv.estado).toBe("bajo");
    expect(hrv.tono).toBe("malo");
    expect(hrv.rango).toMatch(/ms$/);
    expect(filas.find((f) => f.clave === "rhr")!.tono).toBe("bueno");
    const pasos = filas.find((f) => f.clave === "pasos")!;
    expect(pasos.valor).toBe("5,000");
    expect(pasos.detalle).toBe("de 8,000");
  });
  it("lo que de verdad se salió va primero; apenas fuera es gris", () => {
    // HRV 40 (rango 48–52) = fuera y malo; FC 55.2 (rango 53–55) = apenas arriba.
    const filas = vsNormal(historia({ hrv_ms: 40, rhr: 55.2, metrics: { asleep_min: 450 } }));
    expect(filas[0].clave).toBe("hrv");
    expect(filas[0].nivel).toBe("fuera");
    const rhr = filas.find((f) => f.clave === "rhr")!;
    expect(rhr.nivel).toBe("poco");
    expect(rhr.tono).toBe("leve");
    expect(rhr.detalle).toBe("apenas arriba de tu rango");
    expect(filas[0].banda).toMatchObject({ valor: 40, base: 50 });
  });
  it("temperatura baja no es mala noticia; alta sí", () => {
    const baja = vsNormal(historia({ skin_temp: 34 })).find((f) => f.clave === "temp")!;
    expect(baja.nivel).toBe("fuera");
    expect(baja.tono).toBe("neutro");
    const alta = vsNormal(historia({ skin_temp: 36 })).find((f) => f.clave === "temp")!;
    expect(alta.tono).toBe("malo");
  });
  it("sin historial no inventa un rango", () => {
    const [f] = vsNormal([{ fecha: "2026-11-01", noche: { hrv_ms: 40 } }]);
    expect(f.estado).toBeNull();
    expect(f.detalle).toMatch(/sin rango/);
  });
  it("un día sin datos devuelve nada", () => {
    expect(vsNormal(historia({}), "2026-12-25")).toEqual([]);
  });
});

describe("paraHoy", () => {
  it("HRV baja y FC alta = descansa, con hora sugerida", () => {
    const c = paraHoy(historia({ hrv_ms: 40, rhr: 60, metrics: { asleep_min: 450 }, start: "23:00" }), [], fecha(10))!;
    expect(c.tono).toBe("descansa");
    expect(c.motivos[0]).toMatch(/^Tu HRV está 20% bajo tu normal/);
    expect(c.motivos[1]).toMatch(/FC en reposo está 6 lpm arriba/);
    expect(c.accion).toMatch(/antes de las 22:30/);
  });
  it("noches cortas sin señales malas = prioriza dormir", () => {
    const dias = historia({ hrv_ms: 50, rhr: 54, metrics: { asleep_min: 360 }, start: "23:00" });
    dias[9] = { ...dias[9], noche: { ...dias[9].noche, metrics: { asleep_min: 380 } } };
    const c = paraHoy(dias, [], fecha(10))!;
    expect(c.tono).toBe("normal");
    expect(c.motivos[0]).toMatch(/^Llevas 2 de las últimas 3 noches/);
    expect(c.accion).toMatch(/prioriza dormir/);
  });
  it("todo en rango = listo", () => {
    expect(paraHoy(historia({ hrv_ms: 51, rhr: 54, metrics: { asleep_min: 460 } }), [], fecha(10))!.tono).toBe("listo");
  });
  it("menciona el estrés de ayer si fue mucho", () => {
    const ayer: DiaEstres = { fecha: fecha(9), puntos: [], minutos: { estres: 90, normal: 150, recuperacion: 0, movimiento: 60 }, normal: { lpm: 70, rmssd: 30, ventanas: 40 } };
    const c = paraHoy(historia({ hrv_ms: 51, rhr: 54, metrics: { asleep_min: 460 } }), [ayer], fecha(10))!;
    expect(c.motivos.join(" ")).toMatch(/38% del tiempo en reposo con estrés/);
  });
  it("sin datos ese día = null", () => {
    expect(paraHoy(historia({}), [], "2026-12-25")).toBeNull();
  });
  it("unirMotivos", () => {
    expect(unirMotivos(["A", "b", "c"])).toBe("A, b y c.");
    expect(unirMotivos(["A"])).toBe("A.");
  });
  it("hora sugerida pasa la medianoche bien", () => {
    const dias: DiaSalud[] = [0, 1, 2].map((i) => ({ fecha: fecha(i), noche: { start: "00:10" } }));
    expect(horaSugeridaDormir(dias, fecha(2))).toBe("23:45");
  });
});

describe("fechas y semana", () => {
  it("fechaHumana", () => {
    expect(fechaHumana("2026-12-08", "2026-12-08")).toBe("Hoy");
    expect(fechaHumana("2026-12-08", "2026-12-08", true)).toBe("Anoche");
    expect(fechaHumana("2026-12-07", "2026-12-08")).toBe("Ayer");
    expect(fechaHumana("2026-12-07", "2026-12-08", true)).toMatch(/7 (de )?dic/);
    expect(fechaHumana("2026-03-01", "2026-03-02")).toBe("Ayer");
  });
  it("ventanaNoches deja la noche elegida en medio si hay noches después", () => {
    expect(ventanaNoches("2026-12-08", "2026-12-08")).toEqual(["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"]);
    expect(ventanaNoches("2026-11-29", "2026-12-08")).toEqual(["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(ventanaNoches("2026-12-06", "2026-12-08").at(-1)).toBe("2026-12-08");
  });
  it("posicionHora18", () => {
    expect(posicionHora18("18:00")).toBe(0);
    expect(posicionHora18("06:00")).toBe(50);
    expect(posicionHora18("x")).toBeNull();
  });
});

describe("contarFueraDeNormal", () => {
  it("cuenta solo lo que se salió hacia el lado malo", () => {
    // HRV 40 = fuera y malo; FC 55.2 = apenas; temperatura baja = neutra.
    expect(contarFueraDeNormal(vsNormal(historia({ hrv_ms: 40, rhr: 55.2, skin_temp: 34 })))).toBe(1);
    expect(contarFueraDeNormal([])).toBe(0);
  });
});

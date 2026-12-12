import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));

import { compararSensaciones, diaSinAnotar, fraseSensaciones, textoProgreso, type RegistroSensacion } from "./sensaciones";
import type { DiaSalud, Noche } from "./salud";

const fecha = (i: number) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
const noche = (hrv: number, rhr: number, min: number): Noche => ({
  hrv_ms: hrv,
  rhr,
  start: "23:00",
  in_bed_h: min / 60 + 0.3,
  efficiency: 92,
  metrics: { asleep_min: min },
});

// 12 noches normales, luego 3 buenas y 3 malas alternadas.
const dias: DiaSalud[] = [
  ...Array.from({ length: 12 }, (_, i) => ({ fecha: fecha(i), noche: noche(50 + (i % 2 ? 2 : -2), 54 + (i % 2 ? 1 : -1), 450) })),
  ...[0, 1, 2, 3, 4, 5].map((k) => ({ fecha: fecha(12 + k), noche: k % 2 ? noche(36, 61, 320) : noche(60, 50, 480) })),
];
const registro = (i: number, sensacion: RegistroSensacion["sensacion"]): RegistroSensacion => ({ fecha: fecha(i), sensacion, nota: null });

describe("compararSensaciones", () => {
  it("promedia la recuperación por sensación y dice si la refleja", () => {
    const regs = [registro(12, "energia"), registro(14, "energia"), registro(16, "energia"), registro(13, "cansado"), registro(15, "cansado"), registro(17, "cansado")];
    const c = compararSensaciones(dias, regs);
    const energia = c.filas.find((f) => f.sensacion === "energia")!;
    const cansado = c.filas.find((f) => f.sensacion === "cansado")!;
    expect(energia.dias).toBe(3);
    expect(energia.recuperacion!).toBeGreaterThan(cansado.recuperacion! + 10);
    expect(c.total).toBe(6);
    expect(c.coincidencia).not.toBeNull();
    expect(fraseSensaciones(c)).toMatch(/^Tu recuperación sí lo refleja/);
  });
  it("con pocos días lo dice en vez de inventar", () => {
    const c = compararSensaciones(dias, [registro(12, "energia"), registro(13, "cansado")]);
    expect(c.coincidencia).toBeNull();
    expect(fraseSensaciones(c)).toMatch(/^Aún pocos días/);
  });
  it("ignora registros de días sin datos y respeta el orden energía/normal/cansado", () => {
    const c = compararSensaciones(dias, [registro(40, "energia"), registro(15, "cansado"), registro(14, "normal")]);
    expect(c.filas.map((f) => f.sensacion)).toEqual(["normal", "cansado"]);
  });
});

describe("contador y ¿Y ayer? (ronda 4)", () => {
  const r = (f: string): RegistroSensacion => ({ fecha: f, sensacion: "normal", nota: null });
  it("cuenta los días anotados hasta 21", () => {
    expect(textoProgreso([r(fecha(0)), r(fecha(1))])).toBe("Llevas 2 de 21 días para afinar tu recuperación.");
    expect(textoProgreso(Array.from({ length: 22 }, (_, i) => r(fecha(i))))).toMatch(/^Llevas 22 días anotados/);
  });
  it("ofrece ayer solo si tiene datos y no está anotado", () => {
    const d = [{ fecha: fecha(0) }, { fecha: fecha(1) }, { fecha: fecha(3) }];
    expect(diaSinAnotar(d, [], fecha(1))).toBe(fecha(0));
    expect(diaSinAnotar(d, [r(fecha(0))], fecha(1))).toBeNull();
    expect(diaSinAnotar(d, [], fecha(3))).toBeNull(); // el 2 no tiene datos
  });
});

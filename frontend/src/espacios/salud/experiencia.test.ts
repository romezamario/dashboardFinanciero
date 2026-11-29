import { describe, expect, it } from "vitest";
import { direccionDeslizar, estadoSubida, fechaVecina, nivelEficiencia, periodoInicial } from "./experiencia";

describe("estadoSubida", () => {
  const ahora = new Date("2026-11-29T12:00:00Z").getTime();
  it("al día, atrasada y vieja", () => {
    expect(estadoSubida("2026-11-29T11:30:00Z", ahora)).toEqual({ nivel: "al-dia", texto: "Actualizado hace 30 min" });
    expect(estadoSubida("2026-11-29T09:00:00Z", ahora)).toEqual({ nivel: "atrasada", texto: "Actualizado hace 3 h" });
    expect(estadoSubida("2026-11-29T05:00:00Z", ahora).nivel).toBe("vieja");
    expect(estadoSubida("2026-11-26T12:00:00Z", ahora).texto).toBe("Actualizado hace 3 días");
    expect(estadoSubida("2026-11-29T12:00:20Z", ahora).texto).toBe("Actualizado hace un momento");
  });
});

describe("fechaVecina", () => {
  const f = ["2026-11-26", "2026-11-27", "2026-11-28"];
  it("anterior, siguiente y bordes", () => {
    expect(fechaVecina(f, "2026-11-27", -1)).toBe("2026-11-26");
    expect(fechaVecina(f, "2026-11-27", 1)).toBe("2026-11-28");
    expect(fechaVecina(f, "2026-11-28", 1)).toBeNull();
    expect(fechaVecina(f, "2026-11-26", -1)).toBeNull();
    expect(fechaVecina(f, "2026-01-01", 1)).toBe("2026-11-28");
  });
});

describe("direccionDeslizar", () => {
  it("solo gestos claramente horizontales", () => {
    expect(direccionDeslizar(80, 5)).toBe(-1);
    expect(direccionDeslizar(-80, 5)).toBe(1);
    expect(direccionDeslizar(30, 0)).toBe(0);
    expect(direccionDeslizar(80, 70)).toBe(0);
  });
});

describe("nivelEficiencia y periodoInicial", () => {
  it("cortes 85 / 75", () => {
    expect(nivelEficiencia(90)).toBe("buena");
    expect(nivelEficiencia(85)).toBe("buena");
    expect(nivelEficiencia(80)).toBe("regular");
    expect(nivelEficiencia(60)).toBe("baja");
  });
  it("7 días en el teléfono", () => {
    expect(periodoInicial(true)).toBe(7);
    expect(periodoInicial(false)).toBe(30);
  });
});

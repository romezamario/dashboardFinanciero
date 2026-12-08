import { describe, expect, it } from "vitest";
import { desplazamientoJalar, GRUPOS, grupoDe, PESTANAS, pestanaAlTocarGrupo } from "./navegacion";

describe("navegación móvil de Salud", () => {
  it("cada pestaña está en exactamente un grupo", () => {
    for (const p of PESTANAS) {
      expect(GRUPOS.filter((g) => g.pestanas.some((x) => x.id === p.id))).toHaveLength(1);
    }
    expect(GRUPOS.flatMap((g) => g.pestanas)).toHaveLength(PESTANAS.length);
  });
  it("grupoDe", () => {
    expect(grupoDe("temperatura").id).toBe("corazon");
    expect(grupoDe("colector").id).toBe("mas");
  });
  it("tocar el grupo actual no cambia de pestaña", () => {
    expect(pestanaAlTocarGrupo("sueno", "sueno", {})).toBe("sueno");
  });
  it("tocar otro grupo abre la última vista o la primera", () => {
    expect(pestanaAlTocarGrupo("sueno", "hoy", {})).toBe("sueno-noche");
    expect(pestanaAlTocarGrupo("mas", "hoy", { mas: "viajes" })).toBe("viajes");
    expect(pestanaAlTocarGrupo("mas", "hoy", { mas: "hoy" })).toBe("mas");
  });
  it("tocar Más estando en una de sus vistas vuelve a la lista", () => {
    expect(pestanaAlTocarGrupo("mas", "viajes", {})).toBe("mas");
    expect(pestanaAlTocarGrupo("mas", "mas", {})).toBe("mas");
  });
  it("jalar con resistencia", () => {
    expect(desplazamientoJalar(-10)).toBe(0);
    expect(desplazamientoJalar(100)).toBe(50);
    expect(desplazamientoJalar(1000)).toBe(110);
  });
});

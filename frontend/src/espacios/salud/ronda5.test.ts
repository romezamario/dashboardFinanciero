// Ronda 5 de UX/UI de Salud (2026-12-14): metas, etiquetas del día, ¿te sirvió?,
// récords y rachas, y la noche que aún no llega.
import { afterEach, describe, expect, it } from "vitest";
import { fijarMetas, leerMetas, metas, textoHorasMeta } from "./metas";
import { alternarEtiqueta, efectosEtiquetas, type RegistroEtiquetas } from "./etiquetas";
import { resumirRespuestas, type RespuestaConsejo } from "./respuestasConsejo";
import { logrosDelDia, logrosDeSemana } from "./logros";
import { nocheEnCamino } from "./experiencia";
import { paraHoy, vsNormal } from "./consejo";
import { puntuacionActividad, puntuacionSueno } from "./puntuaciones";
import { restarDias, type DiaSalud } from "./salud";

const BASE = "2026-11-01";
const f = (i: number) => restarDias(BASE, -i);

afterEach(() => fijarMetas(null));

describe("metas", () => {
  it("lee horas como 8, 7.5 o 7:30 y valida los límites", () => {
    expect(leerMetas("7.5", "10,000")).toEqual({ metas: { suenoMin: 450, pasos: 10000 } });
    expect(leerMetas("7:30", "9000")).toEqual({ metas: { suenoMin: 450, pasos: 9000 } });
    expect(leerMetas("13", "9000")).toHaveProperty("error");
    expect(leerMetas("ocho", "9000")).toHaveProperty("error");
    expect(leerMetas("8", "500")).toHaveProperty("error");
    expect(textoHorasMeta(450)).toBe("7 h 30 min");
    expect(textoHorasMeta(480)).toBe("8 h");
  });

  it("las puntuaciones, vs. tu normal y Para hoy usan la meta en uso", () => {
    const dias: DiaSalud[] = [{ fecha: f(0), noche: { metrics: { asleep_min: 420 } }, actividad: { steps: 9000 } }];
    expect(puntuacionSueno(dias)!.componentes[0].puntos).toBe(80);
    expect(puntuacionActividad(dias)!.componentes[0].texto).toBe("9,000 de 8,000");
    fijarMetas({ suenoMin: 420, pasos: 12000 });
    expect(metas().pasos).toBe(12000);
    expect(puntuacionSueno(dias)!.componentes[0].puntos).toBe(100);
    expect(puntuacionSueno(dias)!.componentes[0].texto).toContain("de 7 h");
    expect(vsNormal(dias).find((x) => x.clave === "pasos")!.detalle).toBe("de 12,000");
    // Noche corta = una hora menos que la meta (meta 7 h → menos de 6 h).
    const cortas: DiaSalud[] = [0, 1, 2].map((i) => ({ fecha: f(i), noche: { metrics: { asleep_min: 350 } } }));
    expect(paraHoy(cortas, [], f(2))!.motivos.join(" ")).toContain("menos de 6 h");
  });
});

describe("etiquetas del día", () => {
  it("alternar agrega y quita, en el orden de la lista", () => {
    expect(alternarEtiqueta(["enfermo"], "alcohol")).toEqual(["alcohol", "enfermo"]);
    expect(alternarEtiqueta(["alcohol", "enfermo"], "alcohol")).toEqual(["enfermo"]);
  });

  it("compara la noche siguiente con y sin la etiqueta", () => {
    // 20 días: noches de 7 h 30 min y HRV 50; las que siguen a un día con
    // alcohol (días 3, 8, 13) duran 6 h 45 min con HRV 40.
    const conAlcohol = [3, 8, 13];
    const dias: DiaSalud[] = Array.from({ length: 20 }, (_, i) => {
      const despues = conAlcohol.includes(i - 1);
      return { fecha: f(i), noche: { hrv_ms: despues ? 40 : 50, rhr: 55, metrics: { asleep_min: despues ? 405 : 450 } } };
    });
    const registros: RegistroEtiquetas[] = conAlcohol.map((i) => ({ fecha: f(i), etiquetas: ["alcohol"] }));
    registros.push({ fecha: f(5), etiquetas: ["cafe_tarde"] });
    const [alcohol, cafe] = efectosEtiquetas(dias, registros, f(19));
    expect(alcohol.etiqueta).toBe("alcohol");
    expect(alcohol.dias).toBe(3);
    expect(alcohol.hrv).toBeCloseTo(-10);
    expect(alcohol.sueno).toBeCloseTo(-45);
    expect(alcohol.frase).toBe("Las noches después de tomar alcohol tu HRV baja 10 ms y duermes 45 min menos (3 noches).");
    expect(cafe.frase).toBe("Faltan 2 días con esta etiqueta para comparar.");
  });
});

describe("¿te sirvió?", () => {
  it("cuenta por tono y señala el que no coincide", () => {
    const r: RespuestaConsejo[] = [
      ...[1, 2, 3].map((i) => ({ fecha: f(i), tono: "descansa" as const, texto: "x", sirvio: i === 1 })),
      { fecha: f(4), tono: "listo", texto: "x", sirvio: true },
    ];
    const s = resumirRespuestas(r);
    expect(s.total).toBe(4);
    expect(s.porTono).toEqual([
      { tono: "descansa", total: 3, si: 1 },
      { tono: "listo", total: 1, si: 1 },
    ]);
    expect(s.frase).toBe('"Para hoy" te sirvió 2 de 4 veces. Hay que afinar los días de "tómalo con calma": no coinciden con cómo te sientes.');
    expect(resumirRespuestas([]).frase).toBeNull();
  });
});

describe("récords y rachas", () => {
  const historia = (n: number, ultima: Partial<NonNullable<DiaSalud["noche"]>>, pasos = 5000): DiaSalud[] =>
    Array.from({ length: n }, (_, i) => ({
      fecha: f(i),
      noche: i === n - 1 ? { hrv_ms: 50, rhr: 55, metrics: { asleep_min: 300 }, ...ultima } : { hrv_ms: 40 + (i % 5), rhr: 55, metrics: { asleep_min: 300 } },
      actividad: { steps: pasos },
    }));

  it("récord de HRV solo con 30 noches de historia", () => {
    expect(logrosDelDia(historia(31, { hrv_ms: 70 }), f(30), f(40)).map((l) => l.texto)).toContain("Tu mejor HRV en 90 días: 70 ms");
    expect(logrosDelDia(historia(10, { hrv_ms: 70 }), f(9), f(40))).toEqual([]);
  });

  it("racha de noches y de pasos; hoy no rompe la de pasos mientras va", () => {
    const dias: DiaSalud[] = [0, 1, 2, 3].map((i) => ({ fecha: f(i), noche: { metrics: { asleep_min: 430 } }, actividad: { steps: i === 3 ? 2000 : 9000 } }));
    const hoy = logrosDelDia(dias, f(3), f(3)).map((l) => l.texto);
    expect(hoy).toContain("4 noches seguidas de 7 h o más");
    expect(hoy).toContain("3 días seguidos con 8,000 pasos o más (hoy te faltan pasos para seguir)");
    expect(logrosDelDia(dias, f(3), f(10)).some((l) => l.tipo === "racha-pasos")).toBe(false);
  });

  it("la semana se queda con la racha más larga", () => {
    const dias: DiaSalud[] = Array.from({ length: 7 }, (_, i) => ({ fecha: restarDias("2026-11-02", -i), noche: { metrics: { asleep_min: 430 } } }));
    const s = logrosDeSemana(dias, "2026-11-02", "2026-11-20");
    expect(s.map((l) => l.texto)).toEqual(["7 noches seguidas de 7 h o más"]);
  });
});

describe("la noche aún no llega", () => {
  const dias = [{ fecha: "2026-12-13", noche: {} }, { fecha: "2026-12-14" }];
  const ahora = new Date("2026-12-14T14:00:00Z").getTime();
  it("en la mañana, sin la noche de hoy, dice cuándo es la próxima lectura", () => {
    expect(nocheEnCamino(dias, "2026-12-14", "2026-12-14T13:40:00Z", ahora, 8)).toEqual({
      texto: "Tu noche aún no llega. La próxima lectura es en ~40 min.",
      anterior: "2026-12-13",
    });
    expect(nocheEnCamino(dias, "2026-12-14", "2026-12-14T10:00:00Z", ahora, 8)!.texto).toContain("desde hace 4 h");
    expect(nocheEnCamino(dias, "2026-12-14", "2026-12-14T12:58:00Z", ahora, 8)!.texto).toContain("cualquier momento");
  });
  it("no avisa en la tarde ni si la noche ya llegó", () => {
    expect(nocheEnCamino(dias, "2026-12-14", null, ahora, 16)).toBeNull();
    expect(nocheEnCamino([{ fecha: "2026-12-14", noche: {} }], "2026-12-14", null, ahora, 8)).toBeNull();
  });
});

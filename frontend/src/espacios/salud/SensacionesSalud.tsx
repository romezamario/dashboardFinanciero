// "¿Cómo te sientes?" en Hoy y su comparación en Relaciones (ronda 3 de UX/UI,
// 2026-12-08, Mario: "Aplica todas"). Lógica en sensaciones.ts.
import { useMemo, useState } from "react";
import { compararSensaciones, fraseSensaciones, SENSACIONES, textoProgreso, type RegistroSensacion, type Sensacion } from "./sensaciones";
import type { DiaSalud } from "./salud";
import { fechaHumana } from "./experiencia";

/** Tres botones y una nota opcional para el día `fecha`. */
export function ComoTeSientes({
  fecha,
  hoy,
  registro,
  onGuardar,
  onBorrar,
  registros = [],
  ayer = null,
}: {
  fecha: string;
  hoy: string;
  registro: RegistroSensacion | undefined;
  /** Todos tus días anotados: para el contador "Llevas N de 21" (ronda 4). */
  registros?: readonly RegistroSensacion[];
  /** Día anterior sin anotar, para ofrecer "¿Y ayer?" (ronda 4). */
  ayer?: string | null;
  onGuardar: (r: RegistroSensacion) => Promise<void>;
  onBorrar: (fecha: string) => Promise<void>;
}) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [editandoNota, setEditandoNota] = useState(false);
  const textoNota = nota ?? registro?.nota ?? "";

  const guardar = async (sensacion: Sensacion, notaNueva = registro?.nota ?? null) => {
    setGuardando(true);
    setError(null);
    try {
      if (registro?.sensacion === sensacion && notaNueva === registro.nota) await onBorrar(fecha);
      else await onGuardar({ fecha, sensacion, nota: notaNueva });
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e inténtalo otra vez.");
    } finally {
      setGuardando(false);
    }
  };

  const cuando = fechaHumana(fecha, hoy);
  const pregunta = fecha === hoy ? "¿Cómo te sientes hoy?" : cuando === "Ayer" ? "¿Cómo te sentiste ayer?" : `¿Cómo te sentiste el ${cuando}?`;
  return (
    <div className="mt-3 border-t pt-3" style={{ borderColor: "var(--border)" }}>
      <p className="text-center text-xs" style={{ color: "var(--text-secondary)" }}>
        {pregunta}
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label={pregunta}>
        {SENSACIONES.map((s) => {
          const activo = registro?.sensacion === s.id;
          return (
            <button
              key={s.id}
              disabled={guardando}
              aria-pressed={activo}
              onClick={() => guardar(s.id)}
              className="flex min-h-11 flex-col items-center justify-center rounded-xl px-1 py-1.5 text-xs disabled:opacity-60"
              style={{
                border: `1px solid ${activo ? "var(--marca)" : "var(--border)"}`,
                background: activo ? "color-mix(in srgb, var(--marca) 12%, var(--surface-1))" : "transparent",
                color: activo ? "var(--text-primary)" : "var(--text-secondary)",
                fontWeight: activo ? 600 : 400,
              }}
            >
              <span aria-hidden="true" className="text-base leading-none">
                {s.emoji}
              </span>
              {s.etiqueta}
            </button>
          );
        })}
      </div>
      {registro && !editandoNota && (
        <p className="mt-2 text-center text-xs" style={{ color: "var(--text-muted)" }}>
          {registro.nota ? `“${registro.nota}” · ` : "Guardado. "}
          <button className="underline" style={{ color: "var(--marca)" }} onClick={() => setEditandoNota(true)}>
            {registro.nota ? "Cambiar nota" : "Agregar una nota"}
          </button>
        </p>
      )}
      {registro && editandoNota && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await guardar(registro.sensacion, textoNota.trim() || null);
            setEditandoNota(false);
            setNota(null);
          }}
        >
          <input
            value={textoNota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={280}
            placeholder="Dormí mal, me duele la cabeza…"
            aria-label="Nota del día"
            className="min-w-0 flex-1 rounded-lg px-2 py-1 text-sm"
            style={{ border: "1px solid var(--border)", background: "var(--surface-1)", color: "var(--text-primary)" }}
          />
          <button type="submit" disabled={guardando} className="rounded-lg px-3 text-xs font-medium" style={{ background: "var(--marca)", color: "white" }}>
            Guardar
          </button>
        </form>
      )}
      {ayer && (
        <div className="mt-2 flex items-center justify-center gap-1 text-xs" style={{ color: "var(--text-muted)" }}>
          <span>¿Y ayer?</span>
          {SENSACIONES.map((s) => (
            <button
              key={s.id}
              disabled={guardando}
              onClick={async () => {
                setGuardando(true);
                setError(null);
                try {
                  await onGuardar({ fecha: ayer, sensacion: s.id, nota: null });
                } catch {
                  setError("No se pudo guardar. Revisa tu conexión e inténtalo otra vez.");
                } finally {
                  setGuardando(false);
                }
              }}
              aria-label={`Ayer: ${s.etiqueta}`}
              title={s.etiqueta}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-sm disabled:opacity-60"
              style={{ border: "1px solid var(--border)" }}
            >
              <span aria-hidden="true">{s.emoji}</span>
            </button>
          ))}
        </div>
      )}
      <p className="mt-2 text-center text-xs" style={{ color: "var(--text-muted)" }}>
        {textoProgreso(registros)}
      </p>
      {error && (
        <p className="mt-2 text-center text-xs" style={{ color: "var(--status-critical)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Relaciones: tus puntuaciones promedio según cómo dijiste sentirte. */
export function ComparativaSensaciones({ dias, registros }: { dias: readonly DiaSalud[]; registros: readonly RegistroSensacion[] }) {
  const c = useMemo(() => compararSensaciones(dias, registros), [dias, registros]);
  if (!registros.length) {
    return (
      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
        Todavía no hay días anotados. Toca cómo te sientes en Hoy (un toque al día) y aquí verás si tus puntuaciones coinciden.
      </p>
    );
  }
  const max = 100;
  return (
    <div className="space-y-3">
      <p className="text-sm" style={{ color: "var(--text-primary)" }}>
        {fraseSensaciones(c)}
      </p>
      <ul className="space-y-2">
        {c.filas.map((f) => {
          const s = SENSACIONES.find((x) => x.id === f.sensacion)!;
          return (
            <li key={f.sensacion} className="text-xs" style={{ color: "var(--text-secondary)" }}>
              <div className="flex items-baseline justify-between">
                <span>
                  {s.emoji} {s.etiqueta} · {f.dias} {f.dias === 1 ? "día" : "días"}
                </span>
                <span className="tabular-nums" style={{ color: "var(--text-primary)" }}>
                  Recuperación {f.recuperacion ?? "—"} · Sueño {f.sueno ?? "—"}
                </span>
              </div>
              <span className="mt-1 block h-2 rounded-full" style={{ background: "var(--gridline)" }}>
                <span className="block h-2 rounded-full" style={{ width: `${((f.recuperacion ?? 0) / max) * 100}%`, background: "var(--series-1)" }} />
              </span>
            </li>
          );
        })}
      </ul>
      {c.coincidencia !== null && (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          En {c.coincidencia}% de los {c.total} días tu recuperación cayó en el nivel que esperarías (70 o más con energía, 50–69 normal, menos de 50 cansado).
        </p>
      )}
    </div>
  );
}

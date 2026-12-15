// Ronda 5 de UX/UI de Salud (2026-12-14, Mario: "aplica todas"): etiquetas
// del día y su efecto, "¿Te sirvió?" de Para hoy, metas tuyas, récords y
// rachas, y el aviso de la noche que aún no llega. Lógica en etiquetas.ts,
// respuestasConsejo.ts, metas.ts, logros.ts y experiencia.ts.
import { useMemo, useState } from "react";
import { alternarEtiqueta, efectosEtiquetas, ETIQUETAS, MINIMO_DIAS_ETIQUETA, type Etiqueta, type RegistroEtiquetas } from "./etiquetas";
import { nombreTono, resumirRespuestas, type RespuestaConsejo } from "./respuestasConsejo";
import { leerMetas, METAS_POR_DEFECTO, metas, textoHorasMeta, type Metas } from "./metas";
import type { Logro } from "./logros";
import type { TonoConsejo } from "./consejo";
import type { DiaSalud } from "./salud";

const ERROR_GUARDAR = "No se pudo guardar. Revisa tu conexión e inténtalo otra vez.";

// ------------------------------------------------------- etiquetas del día

/** Chips de un toque: qué pasó ese día que pudo afectar la noche. */
export function EtiquetasDelDia({
  fecha,
  registro,
  onGuardar,
}: {
  fecha: string;
  registro: RegistroEtiquetas | undefined;
  onGuardar: (r: RegistroEtiquetas) => Promise<void>;
}) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actuales = registro?.etiquetas ?? [];
  const tocar = async (e: Etiqueta) => {
    setGuardando(true);
    setError(null);
    try {
      await onGuardar({ fecha, etiquetas: alternarEtiqueta(actuales, e) });
    } catch {
      setError(ERROR_GUARDAR);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <div className="mt-3">
      <p className="text-center text-xs" style={{ color: "var(--text-secondary)" }}>
        ¿Algo que pudo afectar tu noche?
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Etiquetas del día">
        {ETIQUETAS.map((e) => {
          const activa = actuales.includes(e.id);
          return (
            <button
              key={e.id}
              disabled={guardando}
              aria-pressed={activa}
              onClick={() => tocar(e.id)}
              className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs disabled:opacity-60"
              style={{
                border: `1px solid ${activa ? "var(--marca)" : "var(--border)"}`,
                background: activa ? "color-mix(in srgb, var(--marca) 12%, var(--surface-1))" : "transparent",
                color: activa ? "var(--text-primary)" : "var(--text-secondary)",
                fontWeight: activa ? 600 : 400,
              }}
            >
              <span aria-hidden="true">{e.emoji}</span>
              {e.nombre}
            </button>
          );
        })}
      </div>
      {error && (
        <p className="mt-2 text-center text-xs" style={{ color: "var(--status-critical)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Relaciones: la noche siguiente a cada etiqueta contra los días sin ella. */
export function EfectosEtiquetas({ dias, registros, hoy }: { dias: readonly DiaSalud[]; registros: readonly RegistroEtiquetas[]; hoy: string }) {
  const efectos = useMemo(() => efectosEtiquetas(dias, registros, hoy), [dias, registros, hoy]);
  if (!efectos.length) {
    return (
      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
        Todavía no hay etiquetas. Tócalas en Hoy (alcohol, cena tarde, café tarde…) y, con {MINIMO_DIAS_ETIQUETA} días de cada una, aquí verás cómo
        cambia tu noche siguiente.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {efectos.map((e) => {
        const def = ETIQUETAS.find((x) => x.id === e.etiqueta)!;
        return (
          <li key={e.etiqueta} className="flex gap-2 text-sm" style={{ color: "var(--text-primary)" }}>
            <span aria-hidden="true">{def.emoji}</span>
            <span>
              <span className="font-medium">{def.nombre}</span>
              <span className="block text-[13px]" style={{ color: e.dias >= MINIMO_DIAS_ETIQUETA ? "var(--text-secondary)" : "var(--text-muted)" }}>
                {e.frase}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// ------------------------------------------------------ ¿te sirvió? (para hoy)

/** "¿Te sirvió?" al pie de Para hoy: sí / no va conmigo. Tocar otra vez la
 * misma respuesta la quita. */
export function TeSirvio({
  fecha,
  tono,
  texto,
  respuesta,
  onGuardar,
  onBorrar,
}: {
  fecha: string;
  tono: TonoConsejo;
  texto: string;
  respuesta: RespuestaConsejo | undefined;
  onGuardar: (r: RespuestaConsejo) => Promise<void>;
  onBorrar: (fecha: string) => Promise<void>;
}) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const responder = async (sirvio: boolean) => {
    setGuardando(true);
    setError(null);
    try {
      if (respuesta?.sirvio === sirvio) await onBorrar(fecha);
      else await onGuardar({ fecha, tono, texto, sirvio });
    } catch {
      setError(ERROR_GUARDAR);
    } finally {
      setGuardando(false);
    }
  };
  const boton = (sirvio: boolean, etiqueta: string) => {
    const activo = respuesta?.sirvio === sirvio;
    return (
      <button
        disabled={guardando}
        aria-pressed={activo}
        onClick={() => responder(sirvio)}
        className="min-h-8 rounded-full px-3 text-xs disabled:opacity-60"
        style={{
          border: `1px solid ${activo ? "var(--marca)" : "var(--border)"}`,
          background: activo ? "color-mix(in srgb, var(--marca) 14%, var(--surface-1))" : "var(--surface-1)",
          color: "var(--text-primary)",
          fontWeight: activo ? 600 : 400,
        }}
      >
        {etiqueta}
      </button>
    );
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-2" style={{ borderColor: "color-mix(in srgb, var(--border) 70%, transparent)" }}>
      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
        {respuesta ? "Gracias, con esto se afina." : "¿Te sirvió?"}
      </span>
      {boton(true, "Sí, encaja")}
      {boton(false, "No va conmigo")}
      {error && (
        <span className="w-full text-xs" style={{ color: "var(--status-critical)" }}>
          {error}
        </span>
      )}
    </div>
  );
}

/** Relaciones: cuántas veces Para hoy acertó, por tono. */
export function ResumenTeSirvio({ respuestas }: { respuestas: readonly RespuestaConsejo[] }) {
  const r = useMemo(() => resumirRespuestas(respuestas), [respuestas]);
  if (!r.frase) {
    return (
      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
        Aún no hay respuestas. Al pie de "Para hoy" toca "Sí, encaja" o "No va conmigo" y aquí verás qué consejos aciertan.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm" style={{ color: "var(--text-primary)" }}>
        {r.frase}
      </p>
      <ul className="space-y-1">
        {r.porTono.map((t) => (
          <li key={t.tono} className="flex justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
            <span>Días de "{nombreTono(t.tono)}"</span>
            <span className="tabular-nums" style={{ color: "var(--text-primary)" }}>
              {t.si} de {t.total} te sirvieron
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------- metas

/** Tarjeta en Más: horas de sueño y pasos al día. */
export function MetasSalud({ onGuardar, onRestablecer }: { onGuardar: (m: Metas) => Promise<void>; onRestablecer: () => Promise<void> }) {
  const actuales = metas();
  const [editando, setEditando] = useState(false);
  const [horas, setHoras] = useState("");
  const [pasos, setPasos] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const esDefecto = actuales.suenoMin === METAS_POR_DEFECTO.suenoMin && actuales.pasos === METAS_POR_DEFECTO.pasos;

  const abrir = () => {
    setHoras(String(Math.round((actuales.suenoMin / 60) * 100) / 100));
    setPasos(String(actuales.pasos));
    setError(null);
    setEditando(true);
  };
  const correr = async (accion: () => Promise<void>) => {
    setGuardando(true);
    setError(null);
    try {
      await accion();
      setEditando(false);
    } catch {
      setError(ERROR_GUARDAR);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="tarjeta rounded-2xl px-4 py-3 sm:rounded-lg">
      <div className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
            Tus metas
          </span>
          <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
            Dormir {textoHorasMeta(actuales.suenoMin)} · {actuales.pasos.toLocaleString("es-MX")} pasos al día
          </span>
        </span>
        {!editando && (
          <button onClick={abrir} className="min-h-9 rounded-full px-3 text-xs font-medium" style={{ border: "1px solid var(--border)", color: "var(--marca)" }}>
            Cambiar
          </button>
        )}
      </div>
      {editando && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const r = leerMetas(horas, pasos);
            if ("error" in r) setError(r.error);
            else void correr(() => onGuardar(r.metas));
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Horas de sueño
              <input
                value={horas}
                onChange={(e) => setHoras(e.target.value)}
                inputMode="decimal"
                className="mt-1 w-full rounded-lg px-2 py-1.5 text-sm"
                style={{ border: "1px solid var(--border)", background: "var(--surface-1)", color: "var(--text-primary)" }}
              />
            </label>
            <label className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Pasos al día
              <input
                value={pasos}
                onChange={(e) => setPasos(e.target.value)}
                inputMode="numeric"
                className="mt-1 w-full rounded-lg px-2 py-1.5 text-sm"
                style={{ border: "1px solid var(--border)", background: "var(--surface-1)", color: "var(--text-primary)" }}
              />
            </label>
          </div>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Las usan tus puntuaciones, "vs. tu normal", Para hoy y las barras. Una noche corta es una hora menos que tu meta. La deuda de sueño la
            calcula el anillo contra 8 h y no cambia.
          </p>
          {error && (
            <p className="text-xs" style={{ color: "var(--status-critical)" }}>
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={guardando} className="min-h-9 rounded-full px-4 text-xs font-medium disabled:opacity-60" style={{ background: "var(--marca)", color: "white" }}>
              Guardar
            </button>
            <button type="button" onClick={() => setEditando(false)} className="min-h-9 rounded-full px-3 text-xs" style={{ border: "1px solid var(--border)", color: "var(--text-secondary)" }}>
              Cancelar
            </button>
            {!esDefecto && (
              <button
                type="button"
                disabled={guardando}
                onClick={() => void correr(onRestablecer)}
                className="min-h-9 rounded-full px-3 text-xs disabled:opacity-60"
                style={{ color: "var(--text-secondary)" }}
              >
                Volver a 8 h y 8,000
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

// --------------------------------------------------------- récords y rachas

/** Una línea discreta por logro; nada si no hay. */
export function LineaLogros({ logros, className = "" }: { logros: readonly Logro[]; className?: string }) {
  if (!logros.length) return null;
  return (
    <ul className={`space-y-1 ${className}`} aria-label="Récords y rachas">
      {logros.map((l) => (
        <li key={`${l.tipo}-${l.fecha}`} className="flex items-start justify-center gap-1.5 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
          <span aria-hidden="true">{l.emoji}</span>
          <span>{l.texto}</span>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------- la noche aún no llega

export function AvisoNocheEnCamino({ texto, onVerAnterior }: { texto: string; onVerAnterior?: () => void }) {
  return (
    <div className="mb-3 rounded-xl px-3 py-2 text-[13px]" style={{ background: "color-mix(in srgb, var(--marca) 8%, var(--surface-1))", color: "var(--text-primary)" }} role="status">
      <span aria-hidden="true">🌙 </span>
      {texto}
      {onVerAnterior && (
        <button onClick={onVerAnterior} className="ml-1 font-medium underline" style={{ color: "var(--marca)" }}>
          Ver la noche anterior
        </button>
      )}
    </div>
  );
}

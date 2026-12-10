import { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ComparacionAlpaca } from "../../functions/api/agente-saldo";
import { aportesRelevantes, causasDeLaDiferencia, nombreActivo } from "../lib/agente";
import { estiloTooltip } from "../lib/estilos";
import { decimalFijo1, fechaCorta, fechaHora, porcentaje1, porcentajeConSigno1 } from "../lib/formato";
import { Tabla } from "./IndicadoresUI";

const COLOR_ALPACA = "var(--series-1)";
const COLOR_SIMULACION = "var(--series-2)";

/** Alpaca (paper) contra la simulación, las dos en dólares desde el primer día de Alpaca:
 * las curvas en base 100, por qué difieren y lo que aportó cada activo en cada una.
 * Lo calcula el agente (output/comparacion.json); aquí solo se dibuja. */
export function ComparacionAlpacaSeccion({ c }: { c: ComparacionAlpaca }) {
  const causas = useMemo(() => causasDeLaDiferencia(c), [c]);
  const aportes = useMemo(() => aportesRelevantes(c.aporte_por_activo), [c]);
  const r = c.rendimiento;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h3 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
          Alpaca contra la simulación
        </h3>
        <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
          Las dos cuentas en dólares desde el {fechaCorta(c.desde)} (primer día de Alpaca) hasta el{" "}
          {fechaCorta(c.hasta_simulacion)}. Calculado por el agente el {fechaHora(c.actualizado)}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Tile titulo="Alpaca (USD)" valor={<Pct valor={r.alpaca_usd} />} />
        <Tile
          titulo="Simulación (USD)"
          valor={<Pct valor={r.simulacion_usd} />}
          detalle={`En pesos: ${porcentajeConSigno1.format(r.simulacion_mxn)}`}
        />
        <Tile
          titulo="Diferencia (Alpaca − simulación)"
          valor={<Puntos valor={r.diferencia} />}
          detalle={`${c.ordenes.llenadas} órdenes llenadas · ${c.ordenes.canceladas} canceladas`}
        />
      </div>

      <div className="rounded-lg p-4 tarjeta">
        <h4 className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
          Valor de cada cuenta (base 100 el {fechaCorta(c.desde)})
        </h4>
        <div className="mt-3 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={c.serie}>
              <CartesianGrid vertical={false} stroke="var(--gridline)" strokeWidth={1} />
              <XAxis
                dataKey="date"
                tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                minTickGap={40}
                tickFormatter={(f: string) => fechaCorta(f)}
              />
              <YAxis
                tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => decimalFijo1.format(v)}
                width={48}
              />
              <ReferenceLine y={100} stroke="var(--baseline)" strokeDasharray="4 4" />
              <Tooltip
                contentStyle={estiloTooltip}
                itemStyle={{ color: "var(--text-primary)" }}
                labelFormatter={(f) => fechaCorta(String(f))}
                formatter={(v, nombre) => [decimalFijo1.format(Number(v)), nombre]}
              />
              <Legend wrapperStyle={{ fontSize: 12, color: "var(--text-secondary)" }} />
              {/* Alpaca no reporta fines de semana: se une la línea entre días hábiles. */}
              <Line type="linear" dataKey="alpaca" name="Alpaca" stroke={COLOR_ALPACA} strokeWidth={2} dot={false} connectNulls />
              <Line type="linear" dataKey="simulacion" name="Simulación" stroke={COLOR_SIMULACION} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <Tabla
        titulo="Por qué difieren (puntos de rendimiento; suman la diferencia)"
        vacio="Sin datos."
        encabezados={["Causa", "Puntos", "Qué es"]}
        filas={causas.map((x) => [x.causa, <Puntos key="p" valor={x.valor} />, x.detalle])}
      />

      <Tabla
        titulo="Lo que aportó cada activo (puntos de rendimiento de cada cuenta)"
        vacio="Ningún activo movió las cuentas en este periodo."
        encabezados={["Activo", "Simulación", "Alpaca", "Diferencia"]}
        filas={aportes.map((a) => [
          nombreActivo(a.activo),
          <Puntos key="s" valor={a.simulacion_pct} />,
          <Puntos key="a" valor={a.alpaca_pct} />,
          <Puntos key="d" valor={a.alpaca_pct - a.simulacion_pct} />,
        ])}
      />

      {c.pesos_hoy.length > 0 && (
        <Tabla
          titulo="Pesos de hoy en cada cuenta"
          vacio="Las dos cuentas están en efectivo."
          encabezados={["Activo", "Simulación", "Alpaca", "Diferencia"]}
          filas={c.pesos_hoy.map((p) => [
            nombreActivo(p.activo),
            porcentaje1.format(p.simulacion),
            porcentaje1.format(p.alpaca),
            <Puntos key="d" valor={p.diferencia} />,
          ])}
        />
      )}
    </section>
  );
}

function color(valor: number): string {
  return valor > 0 ? "var(--status-good)" : valor < 0 ? "var(--status-critical)" : "var(--text-secondary)";
}

/** Cambio como porcentaje con signo escrito (no solo color). */
function Pct({ valor }: { valor: number }) {
  return <span style={{ color: color(valor), fontVariantNumeric: "tabular-nums" }}>{porcentajeConSigno1.format(valor)}</span>;
}

/** Fracción como puntos porcentuales con signo: 0.012 → "+1.2 pts". */
function Puntos({ valor }: { valor: number }) {
  const texto = `${valor > 0 ? "+" : valor < 0 ? "−" : ""}${decimalFijo1.format(Math.abs(valor) * 100)} pts`;
  return <span style={{ color: color(valor), fontVariantNumeric: "tabular-nums" }}>{texto}</span>;
}

function Tile({ titulo, valor, detalle }: { titulo: string; valor: React.ReactNode; detalle?: string }) {
  return (
    <div className="rounded-lg p-3 tarjeta">
      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>{titulo}</div>
      <div className="mt-1 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>{valor}</div>
      {detalle && <div className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>{detalle}</div>}
    </div>
  );
}

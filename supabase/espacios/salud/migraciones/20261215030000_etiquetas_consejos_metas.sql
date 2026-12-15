-- Salud (2026-12-14, Mario aprobó la ronda 5 de UX/UI: "aplica todas").
--
-- 1) etiquetas_dia: chips de un toque junto a "¿Cómo te sientes?" (alcohol, cena
--    tarde, café tarde, enfermo, entreno fuerte, estrés de trabajo). Relaciones
--    compara la noche siguiente de los días con cada etiqueta contra los días sin
--    ella. Una fila por día; lista vacía = se borra la fila.
-- 2) consejos_respuesta: "¿Te sirvió?" al pie de "Para hoy" (sí / no va conmigo),
--    con el tono y el texto que se mostró, para afinar esas reglas con datos.
-- 3) metas: horas de sueño y pasos al día que usan las puntuaciones, barras y
--    frases (antes fijas en 8 h y 8,000).
--
-- RLS como el resto del esquema: solo el dueño (`auth.uid()`).

create table salud.etiquetas_dia (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fecha date not null,
  etiquetas text[] not null check (
    cardinality(etiquetas) between 1 and 12
    and array_to_string(etiquetas, ',') ~ '^[a-z_]{2,30}(,[a-z_]{2,30})*$'
  ),
  actualizado_en timestamptz not null default now(),
  primary key (user_id, fecha)
);

create table salud.consejos_respuesta (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fecha date not null,
  tono text not null check (tono in ('descansa', 'normal', 'listo')),
  texto text not null check (char_length(texto) <= 600),
  sirvio boolean not null,
  actualizado_en timestamptz not null default now(),
  primary key (user_id, fecha)
);

create table salud.metas (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  sueno_min integer not null check (sueno_min between 300 and 720),
  pasos integer not null check (pasos between 1000 and 40000),
  actualizado_en timestamptz not null default now()
);

-- Desde 2026-10-30 Supabase ya no da permisos automáticos a tablas nuevas.
grant select, insert, update, delete on salud.etiquetas_dia, salud.consejos_respuesta, salud.metas to authenticated;
grant all on salud.etiquetas_dia, salud.consejos_respuesta, salud.metas to service_role;

alter table salud.etiquetas_dia enable row level security;
alter table salud.consejos_respuesta enable row level security;
alter table salud.metas enable row level security;

create policy "etiquetas_dia_propias" on salud.etiquetas_dia
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "consejos_respuesta_propias" on salud.consejos_respuesta
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "metas_propias" on salud.metas
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

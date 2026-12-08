-- Salud (2026-12-08, Mario aprobó la ronda 3 de UX/UI: "Aplica todas").
--
-- "¿Cómo te sientes?": un toque al día en la pestaña Hoy (con energía / normal /
-- cansado y una nota opcional). Sirve para comparar las puntuaciones propias y
-- "Para hoy" (reglas de primera aproximación) contra cómo te sentiste de verdad,
-- y afinarlas con datos. Una fila por día; cambiar de opinión la reemplaza.
--
-- RLS como el resto del esquema: solo el dueño (`auth.uid()`).

create table salud.sensaciones (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fecha date not null,
  sensacion text not null check (sensacion in ('energia', 'normal', 'cansado')),
  nota text check (char_length(nota) <= 280),
  actualizado_en timestamptz not null default now(),
  primary key (user_id, fecha)
);

-- Desde 2026-10-30 Supabase ya no da permisos automáticos a tablas nuevas.
grant select, insert, update, delete on salud.sensaciones to authenticated;
grant all on salud.sensaciones to service_role;

alter table salud.sensaciones enable row level security;
create policy "sensaciones_propias" on salud.sensaciones
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

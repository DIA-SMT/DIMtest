-- D-023: quien tiene que volver a probar una corrección puede pasársela a otro relevador.
-- Desde entonces el pedido es de esa persona (si se borra su perfil, vuelve a quienes la probaron).
alter table revalidaciones
  add column asignada_a uuid references relevadores (id) on delete set null,
  add column asignada_por text,
  add column asignada_at timestamptz;

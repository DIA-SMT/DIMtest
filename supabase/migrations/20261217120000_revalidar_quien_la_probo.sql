-- D-021: un pedido de revalidación queda para quienes probaron esa incidencia (la observación
-- que la originó, las vinculadas y las revalidaciones anteriores). Si esa persona no está, el
-- equipo lo abre a todos los relevadores desde la incidencia.
alter table revalidaciones
  add column abierta_at timestamptz,
  add column abierta_por text;

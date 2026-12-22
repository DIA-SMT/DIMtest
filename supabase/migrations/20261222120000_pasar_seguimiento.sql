-- D-029: el equipo puede pasar el seguimiento de un relevador a otro (por ejemplo, cuando
-- alguien deja el relevamiento y una compañera sigue sus observaciones). Nada de lo registrado
-- cambia de autor: quien recibe el seguimiento ve esos expedientes como suyos, con sus novedades.
alter table relevadores
  add column seguimiento_lo_hace uuid references relevadores (id) on delete set null,
  add column seguimiento_pasado_at timestamptz,
  add column seguimiento_pasado_por text,
  add constraint relevadores_seguimiento_check check (seguimiento_lo_hace is null or seguimiento_lo_hace <> id);
create index relevadores_seguimiento_idx on relevadores (seguimiento_lo_hace) where seguimiento_lo_hace is not null;

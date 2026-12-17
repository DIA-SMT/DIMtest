-- D-022: el equipo puede indicar que dos perfiles de relevador son la misma persona. El perfil
-- unificado apunta al principal; nada de lo que registró se reescribe (ejecuciones y mensajes
-- son solo inserción): las consultas reconocen a la persona por cualquiera de sus perfiles.
alter table relevadores
  add column unificado_en uuid references relevadores (id) on delete set null,
  add column unificado_at timestamptz,
  add column unificado_por text,
  add constraint relevadores_unificado_check check (unificado_en is null or unificado_en <> id);
create index relevadores_unificado_idx on relevadores (unificado_en) where unificado_en is not null;

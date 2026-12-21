-- D-028: una sugerencia puede llevar archivos adjuntos (capturas o PDF), como una prueba.
-- Usa la misma tabla de evidencias: cada archivo es de una ejecución, de una incidencia o de
-- una sugerencia, nunca de más de una.

alter table evidencias add column sugerencia_id uuid references sugerencias (id);
create index evidencias_sugerencia_idx on evidencias (sugerencia_id);

-- La regla nueva incluye la anterior: primero se agrega, después se borra la vieja.
alter table evidencias
  add constraint evidencias_un_origen check (num_nonnulls(ejecucion_id, incidencia_id, sugerencia_id) = 1);
alter table evidencias drop constraint evidencias_origen_check;

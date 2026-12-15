-- Seguimiento con la DIM (D-019): cada observación amarilla o roja y cada sugerencia es un
-- pequeño expediente. El relevador ve en el portal en qué quedó, el equipo le responde y él
-- puede contestar. Solo agrega.

-- Mensajes del hilo, del equipo a la DIM o de un relevador al equipo. Cuelgan de la
-- observación (mientras no es incidencia), de la incidencia o de la sugerencia. Los
-- comentarios internos del equipo siguen en incidencia_eventos: acá va solo lo que ve la DIM.
create table mensajes_seguimiento (
  id integer generated always as identity primary key,
  ejecucion_id uuid references ejecuciones (id),
  incidencia_id uuid references incidencias (id),
  sugerencia_id uuid references sugerencias (id),
  autor text not null check (autor in ('equipo', 'relevador')),
  usuario_id uuid references usuarios_admin (id),
  relevador_id uuid references relevadores (id),
  -- El nombre al momento de escribir, como en ejecuciones.
  autor_nombre text not null,
  texto text not null check (char_length(btrim(texto)) between 1 and 2000),
  creado_at timestamptz not null default now(),
  constraint mensajes_seguimiento_un_expediente check (num_nonnulls(ejecucion_id, incidencia_id, sugerencia_id) = 1),
  constraint mensajes_seguimiento_autor check (
    (autor = 'relevador' and relevador_id is not null and usuario_id is null) or (autor = 'equipo' and relevador_id is null)
  )
);
create index mensajes_seguimiento_ejecucion_idx on mensajes_seguimiento (ejecucion_id) where ejecucion_id is not null;
create index mensajes_seguimiento_incidencia_idx on mensajes_seguimiento (incidencia_id) where incidencia_id is not null;
create index mensajes_seguimiento_sugerencia_idx on mensajes_seguimiento (sugerencia_id) where sugerencia_id is not null;
create index mensajes_seguimiento_relevador_idx on mensajes_seguimiento (relevador_id, creado_at) where relevador_id is not null;

-- Historial de estados de cada sugerencia (antes solo quedaba el último).
create table sugerencia_eventos (
  id integer generated always as identity primary key,
  sugerencia_id uuid not null references sugerencias (id),
  valor_anterior text,
  valor_nuevo text not null,
  usuario_id uuid references usuarios_admin (id),
  usuario_nombre text not null,
  creado_at timestamptz not null default now()
);
create index sugerencia_eventos_sugerencia_idx on sugerencia_eventos (sugerencia_id, creado_at);

-- Hasta cuándo vio cada relevador cada expediente, para avisarle lo nuevo.
create table seguimiento_vistos (
  relevador_id uuid not null references relevadores (id),
  expediente text not null check (expediente ~ '^(OBS|INC|SUG)-[0-9]+$'),
  visto_at timestamptz not null default now(),
  primary key (relevador_id, expediente)
);

create trigger mensajes_seguimiento_solo_insercion before update or delete on mensajes_seguimiento
  for each row execute function bloquear_cambios();
create trigger sugerencia_eventos_solo_insercion before update or delete on sugerencia_eventos
  for each row execute function bloquear_cambios();

alter table mensajes_seguimiento enable row level security;
alter table sugerencia_eventos enable row level security;
alter table seguimiento_vistos enable row level security;

-- Lo que ya existía pasa al hilo. Los cambios de estado de las sugerencias quedaron en la auditoría.
insert into sugerencia_eventos (sugerencia_id, valor_anterior, valor_nuevo, usuario_id, usuario_nombre, creado_at)
select s.id, a.detalle ->> 'estado_anterior', a.detalle ->> 'estado',
       (select u.id from usuarios_admin u where u.id = a.usuario_id), a.usuario_nombre, a.creado_at
  from auditoria a
  join sugerencias s on s.numero = (a.detalle ->> 'numero')::int
 where a.accion = 'sugerencia.respondida'
   and a.detalle ->> 'estado' is distinct from a.detalle ->> 'estado_anterior'
 order by a.id;

-- De la respuesta solo se guardaba la última: queda como el mensaje del equipo.
insert into mensajes_seguimiento (sugerencia_id, autor, usuario_id, autor_nombre, texto, creado_at)
select s.id, 'equipo', (select u.id from usuarios_admin u where u.nombre = s.respondida_por limit 1),
       coalesce(s.respondida_por, 'Equipo DIA'), btrim(s.respuesta), coalesce(s.respondida_at, s.creada_at)
  from sugerencias s
 where btrim(s.respuesta) <> ''
 order by s.numero;

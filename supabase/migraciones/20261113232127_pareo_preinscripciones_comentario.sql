alter table public.pareo_preinscripciones
  add column comentario text not null default '' check (char_length(comentario) <= 300),
  add column avisado timestamptz;

comment on column public.pareo_preinscripciones.comentario is
  'Lo que escribió quien organiza al aceptarla o rechazarla (el motivo, si la rechazó). Va en el correo a quien la mandó.';
comment on column public.pareo_preinscripciones.avisado is
  'Cuándo se le avisó por correo a quien la mandó; nula si su contacto no era un correo o si el correo no salió.';
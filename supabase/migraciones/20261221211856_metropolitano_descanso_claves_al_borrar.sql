-- El descanso pedido del Metropolitano no traba borrar una cuenta ni una inscripción.
--
-- 20261221203548_metropolitano_descanso_pedido creó tres claves a auth.users
-- sin «on delete» (anotado_por, cancelado_quien, cargado_por): borrar la cuenta
-- de quien anotó, anuló o cargó un descanso lo rechazaba la base («Database
-- error deleting user»). Solo dicen quién lo hizo: set null, y el descanso se
-- conserva. Lo encontró verificar-borrar-cuenta.js en el CI (ver «Borrar una
-- cuenta» en docs/decisiones/permisos-y-roles.md).
--
-- Y las claves a la inscripción y a la solicitud pasan a cascade, como las
-- demás tablas del Metropolitano: el descanso es de esa inscripción, y sin
-- esto pedir uno trababa borrarla.

alter table public.metropolitano_descanso_solicitudes drop constraint metropolitano_descanso_solicitudes_anotado_por_fkey;
alter table public.metropolitano_descanso_solicitudes add constraint metropolitano_descanso_solicitudes_anotado_por_fkey
  foreign key (anotado_por) references auth.users(id) on delete set null;

alter table public.metropolitano_descansos drop constraint metropolitano_descansos_cancelado_quien_fkey;
alter table public.metropolitano_descansos add constraint metropolitano_descansos_cancelado_quien_fkey
  foreign key (cancelado_quien) references auth.users(id) on delete set null;

alter table public.metropolitano_descansos drop constraint metropolitano_descansos_cargado_por_fkey;
alter table public.metropolitano_descansos add constraint metropolitano_descansos_cargado_por_fkey
  foreign key (cargado_por) references auth.users(id) on delete set null;

alter table public.metropolitano_descanso_solicitudes drop constraint metropolitano_descanso_solicitudes_inscripcion_fkey;
alter table public.metropolitano_descanso_solicitudes add constraint metropolitano_descanso_solicitudes_inscripcion_fkey
  foreign key (inscripcion) references public.metropolitano_inscripciones(id) on delete cascade;

alter table public.metropolitano_descansos drop constraint metropolitano_descansos_inscripcion_fkey;
alter table public.metropolitano_descansos add constraint metropolitano_descansos_inscripcion_fkey
  foreign key (inscripcion) references public.metropolitano_inscripciones(id) on delete cascade;

alter table public.metropolitano_descansos drop constraint metropolitano_descansos_solicitud_fkey;
alter table public.metropolitano_descansos add constraint metropolitano_descansos_solicitud_fkey
  foreign key (solicitud) references public.metropolitano_descanso_solicitudes(id) on delete cascade;

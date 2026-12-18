-- Los materiales y las listas del Metropolitano 2026, al instante en todas las
-- pantallas (metropolitano-materiales.html).
--
-- Pedido del dueño (18/12/2026): «lo que se apunte en una que se vea en
-- todas», y al instante en vez de esperar el minuto.
--
-- Las dos tablas entran a Realtime. La página no usa la fila que llega: solo
-- se entera de que algo cambió y vuelve a leer, así que lo que ve cada quien lo
-- sigue decidiendo lo de siempre. Cambian poco y las tienen abiertas pocas
-- personas.
--
-- · Cada una lleva la restrictiva verificacion_en_dos_pasos, como toda tabla de
--   Realtime (no pasa por el candado de PostgREST).
-- · Ver metropolitano_materiales se abre también a los ayudantes: Realtime solo
--   le avisa a quien puede leer la fila. No ven nada nuevo: esos mismos datos ya
--   se los da metropolitano_materiales_equipo(). Escribirla sigue siendo del
--   equipo.
--
-- Ver «Las listas, al instante» en docs/decisiones/cuentas-y-formularios.md.

alter policy metropolitano_materiales_ver on public.metropolitano_materiales
  using ((select interno.metropolitano_materiales_ayuda()));

create policy verificacion_en_dos_pasos on public.metropolitano_materiales
  as restrictive for all to authenticated
  using ((select interno.verificacion_al_dia()))
  with check ((select interno.verificacion_al_dia()));
create policy verificacion_en_dos_pasos on public.metropolitano_equipo_checklist
  as restrictive for all to authenticated
  using ((select interno.verificacion_al_dia()))
  with check ((select interno.verificacion_al_dia()));

alter publication supabase_realtime add table public.metropolitano_materiales, public.metropolitano_equipo_checklist;

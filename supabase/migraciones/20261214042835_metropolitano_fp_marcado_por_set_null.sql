-- Fair Play del Metropolitano: quien marcó un control puede borrarse sin trabar la cuenta.
-- Antes marcado_por era not null y sin «on delete»: borrar al admin que marcó
-- un control lo rechazaba la base («Database error deleting user»). Ahora la
-- columna admite nulo y la clave pone null al borrar la cuenta; el control
-- se conserva, con su motivo y su estado.

alter table public.metropolitano_fp_controles alter column marcado_por drop not null;

alter table public.metropolitano_fp_controles drop constraint metropolitano_fp_controles_marcado_por_fkey;
alter table public.metropolitano_fp_controles add constraint metropolitano_fp_controles_marcado_por_fkey
  foreign key (marcado_por) references public.profiles(id) on delete set null;

-- Metropolitano 2026: las habitaciones del albergue que comparten baño.
--
-- El dueño (10/12/2026) mandó el Excel «Habitaciones Albergue Estadio
-- Nacional» con la columna «Cantidad de personas» combinada de a dos
-- habitaciones: «Acá se ve cuáles comparten baño». En el 3.er piso, las de 4
-- individuales de a dos (301-302, 303-304, 305-306, 307-308); las king y las
-- matrimoniales tienen baño propio. En el 4.º, las de 6 individuales de a dos
-- (402-403, 404-405, 406-407, 410-411, 412-413, 414-415, 416-417, 418-419,
-- 422-423, 424-425, 426-427); las de 12 tienen el suyo.
--
-- 1. metropolitano_albergue_cuartos.bano: el baño que usa la habitación. Las
--    que tienen el mismo valor lo comparten (se pone el par, «301-302»); sin
--    valor, baño propio. metropolitano_albergue_ver ya lo devuelve (to_jsonb
--    de la fila).
-- 2. Los pares del Excel.
--
-- La página lo usa para decir con quién comparte el baño cada habitación y
-- avisar si esa noche hay hombres de un lado y mujeres del otro, y la
-- propuesta automática junta solo grupos compatibles (mismo sexo, ningún
-- menor con adultos de otra inscripción) en dos habitaciones con el mismo
-- baño. El cupo sigue siendo de cada habitación.
--
-- No reparte permisos, accesos ni dinero: no va a la bitácora de auditoría.
--
-- Ver «Las habitaciones que comparten baño» en
-- docs/decisiones/cuentas-y-formularios.md.

-- ------------------------------------------------------------- 1. la columna
alter table public.metropolitano_albergue_cuartos
  add column bano text check (bano is null or length(btrim(bano)) between 1 and 20);

-- ------------------------------------------------------------- 2. los pares del Excel
update public.metropolitano_albergue_cuartos c
   set bano = p.bano
  from (values
    ('301', '301-302'), ('302', '301-302'), ('303', '303-304'), ('304', '303-304'),
    ('305', '305-306'), ('306', '305-306'), ('307', '307-308'), ('308', '307-308'),
    ('402', '402-403'), ('403', '402-403'), ('404', '404-405'), ('405', '404-405'),
    ('406', '406-407'), ('407', '406-407'), ('410', '410-411'), ('411', '410-411'),
    ('412', '412-413'), ('413', '412-413'), ('414', '414-415'), ('415', '414-415'),
    ('416', '416-417'), ('417', '416-417'), ('418', '418-419'), ('419', '418-419'),
    ('422', '422-423'), ('423', '422-423'), ('424', '424-425'), ('425', '424-425'),
    ('426', '426-427'), ('427', '426-427')
  ) as p(numero, bano)
 where c.numero = p.numero;

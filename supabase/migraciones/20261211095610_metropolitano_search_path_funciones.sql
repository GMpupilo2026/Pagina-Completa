-- Metropolitano: fijar el search_path de tres funciones SQL de interno.
--
-- El asesor de seguridad de Supabase (function_search_path_mutable) marcó
-- estas tres funciones porque no tenían un search_path fijo: sin él, una
-- función puede resolver un nombre en un esquema que alguien haya puesto
-- delante. Ninguna cambia lo que calcula: solo fijan dónde buscan nombres.
--
-- - metropolitano_come: usa funciones de pg_catalog (jsonb_*, coalesce, any).
-- - metropolitano_parqueo_dias: usa generate_series y date (pg_catalog).
-- - metropolitano_parqueo_usd: además llama a interno.metropolitano_tc(),
--   que va con su nombre completo y por eso no necesita el esquema en la
--   ruta, pero se deja interno por claridad.
--
-- Probado en una transacción con rollback: los tres dan el mismo resultado
-- (5 días de parqueo, 67.35 USD por 2 días a 15000 CRC, y «sí» a la comida
-- del 26 de diciembre).
--
-- NO incluye la revocación de «execute» a anon de las funciones de permisos
-- (bajo_mi_coordinacion, soy_admin, coordinador_puede, estoy_inscrito_en,
-- plan_compartido_conmigo, soy_dueno_del_plan…): varias de ellas aparecen en
-- políticas que se aplican a anon o public, y quitarle execute rompería esas
-- consultas. Va aparte, con su propia prueba.

alter function interno.metropolitano_come(text[], date, date, jsonb, text, date)
  set search_path = pg_catalog, interno;

alter function interno.metropolitano_parqueo_dias()
  set search_path = pg_catalog;

alter function interno.metropolitano_parqueo_usd(integer, integer)
  set search_path = pg_catalog, interno;

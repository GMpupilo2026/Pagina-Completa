-- Metropolitano 2026: la licencia de un torneo (₡5 000) a quienes ya estaban
-- inscritos y juegan por Costa Rica sin la licencia de la FCA activa (o sin ID
-- FIDE). Pedido del dueño (1/12/2026): «sumarles los ₡5000» y avisarles por
-- correo. Va después de 20261201223201 y de la primera carga de la lista de la
-- FCA (8219 jugadores con ID FIDE, 1017 activos, lista del 1/12/2026), con las
-- mismas reglas que metropolitano_inscribir(): interno.metropolitano_licencia_crc.
--
-- El 1/12/2026 eran cinco: MET-0053, 0054 y 0055 (sin la licencia activa) y
-- MET-0082 y 0083 (sin ID FIDE). La que ya tenía el pago verificado vuelve a
-- «por revisar»: le falta pagar la licencia. licencia_avisar deja el correo
-- pendiente (metropolitano_licencia_aviso_tomar, en metropolitano-correo).
-- Ver «La licencia de un torneo» en docs/decisiones/cuentas-y-formularios.md.

update public.metropolitano_inscripciones m
   set licencia_crc = 5000,
       monto_usd = monto_usd + round(5000 / 460.0, 2),
       monto_crc = monto_crc + 5000,
       pago_estado = case when pago_estado in ('verificado', 'no_aplica') then 'por_revisar' else pago_estado end,
       licencia_avisar = true,
       nota_organizacion = coalesce(nota_organizacion || ' ', '')
         || '1/12/2026: se sumó la licencia FCA de un torneo (₡5 000): ' || case when m.fide_id is null then 'no tiene ID FIDE.' else 'según la lista de la FCA no la tiene activa.' end
 where m.estado = 'activa' and m.licencia_crc = 0
   and interno.metropolitano_licencia_crc(m.rol, m.titulo, m.federacion, m.origen,
         case when m.sin_fide then null else m.fide_id end, m.nacimiento::text) > 0;

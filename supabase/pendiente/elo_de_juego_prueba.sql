do $t$
declare
  P uuid := '30761e7a-cb28-49f2-ba55-4b89de9e41d3';
  al uuid[] := '{}'; x uuid; o text := ''; v text; s1 uuid; s2 uuid; s3 uuid;
begin
  select count(*) || ' filas/' || count(distinct player_id) || ' jugadores/' || round(min(elo)) || '-' || round(max(elo)) into v from public.elo_juego; o := o || 'carga=' || v;
  select count(*)::text || '/' || count(distinct room_id) into v from public.elo_juego_partidas; o := o || ' | historia=' || v;
  select string_agg(variant || ':' || n, ',' order by variant) into v from (select variant, count(*) n from public.elo_juego group by 1) q; o := o || ' | por-modalidad=' || v;
  select round(sum(elo - 1200))::text into v from public.elo_juego; o := o || ' | suma-desvios=' || v;

  for x in select a from interno.alumnos_de(P) a join public.profiles pr on pr.id = a and pr.role = 'alumno'
            where not exists (select 1 from public.elo_juego e where e.player_id = a and e.variant = 'vampiro') loop
    al := al || x; exit when cardinality(al) >= 3;
  end loop;
  o := o || ' | alumnos=' || cardinality(al);

  insert into public.game_rooms (variant, white_id, black_id, created_by, fen, moves) values ('vampiro', al[1], al[2], P, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '["e4","e5","Qh5"]') returning id into s1;
  insert into public.game_rooms (variant, white_id, black_id, created_by, fen, moves) values ('vampiro', al[1], al[2], P, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '["e4"]') returning id into s2;
  insert into public.game_rooms (variant, white_id, black_id, created_by, fen, moves) values ('vampiro', al[2], al[1], P, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '["e4","e5"]') returning id into s3;
  update public.game_rooms set status = 'finished', result = 'white' where id = s1;
  select string_agg(round(elo, 2) || '/' || partidas, ',' order by elo desc) into v from public.elo_juego where variant = 'vampiro' and player_id = any (al); o := o || ' | gana=' || v;
  update public.game_rooms set result = 'black' where id = s1;
  begin
    update public.game_rooms set status = 'playing' where id = s1;
    update public.game_rooms set status = 'finished' where id = s1;
    o := o || ' | reabierta=si';
  exception when others then o := o || ' | reabierta=no:' || sqlerrm; end;
  select string_agg(round(elo, 2) || '/' || partidas, ',' order by elo desc) into v from public.elo_juego where variant = 'vampiro' and player_id = any (al); o := o || ' | no-dos-veces=' || v;
  update public.game_rooms set status = 'finished', result = 'white' where id = s2;
  select string_agg(round(elo, 2) || '/' || partidas, ',' order by elo desc) into v from public.elo_juego where variant = 'vampiro' and player_id = any (al); o := o || ' | una-jugada-no-cuenta=' || v;
  update public.game_rooms set status = 'finished', result = 'draw' where id = s3;
  select string_agg(round(elo, 2) || '/' || partidas || '/' || round(mejor, 2), ',' order by elo desc) into v from public.elo_juego where variant = 'vampiro' and player_id = any (al); o := o || ' | tablas=' || v;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', al[1], 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(distinct player_id)::text into v from public.elo_juego; o := o || ' | alumna-ve-jugadores=' || v;
  select count(distinct player_id)::text into v from public.elo_juego_partidas; o := o || ' | alumna-ve-historias=' || v;
  select string_agg(elo || '/' || partidas || '/' || coalesce(cambio::text, 'nulo'), ',' order by elo desc) into v from public.elo_de_partida(s1); o := o || ' | de-partida=' || v;
  select string_agg(elo || '/' || coalesce(cambio::text, 'nulo'), ',' order by elo desc) into v from public.elo_de_partida(s2); o := o || ' | de-partida-sin-contar=' || v;
  begin update public.elo_juego set elo = 2900 where player_id = al[1]; o := o || ' | alumna-escribe=SI(MAL)'; exception when others then o := o || ' | alumna-escribe=no'; end;
  begin insert into public.elo_juego (player_id, variant, elo) values (al[1], 'cartas', 2900); o := o || ' | alumna-inserta=SI(MAL)'; exception when others then o := o || ' | alumna-inserta=no'; end;
  begin perform interno.elo_juego_aplicar(null, now()); o := o || ' | alumna-aplica=SI(MAL)'; exception when others then o := o || ' | alumna-aplica=no'; end;
  perform set_config('request.jwt.claims', json_build_object('sub', al[3], 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*)::text into v from public.elo_juego where player_id = any (al[1:2]); o := o || ' | otra-alumna-ve-la-tabla=' || v;
  perform set_config('request.jwt.claims', json_build_object('sub', P, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*)::text into v from public.elo_juego where variant = 'vampiro' and player_id = any (al); o := o || ' | profe-ve=' || v;
  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '', true);
  begin select count(*)::text into v from public.elo_juego; o := o || ' | anon-tabla=' || v || '(MAL)'; exception when others then o := o || ' | anon-tabla=no'; end;
  begin select count(*)::text into v from public.elo_de_partida(s1); o := o || ' | anon-funcion=' || v || '(MAL)'; exception when others then o := o || ' | anon-funcion=no'; end;
  execute 'reset role';
  raise exception 'RES: %', o;
end $t$;

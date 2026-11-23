---
name: planillas-a-pgn
description: Transcribe a PGN las partidas de un torneo de Pareo Integral a partir de las fotos de las planillas que subieron los árbitros (leyéndolas a ojo, celda por celda, y armando la partida legal con el reconstructor) y, si el dueño lo pide, las publica en Pareo Integral y en la página del torneo. Usar cuando pidan «subir las partidas que faltan», «transcribir las planillas», «pasar las fotos a PGN» o «las partidas del torneo».
---

# De la foto de las planillas al PGN, y a la página del torneo

Los árbitros suben desde la tablet UNA foto por mesa con las dos planillas (la de blancas y la de
negras). El lector automático (Google Vision) no pasa por aquí: las fotos se leen **a ojo**, celda por
celda, y lo leído pasa por `js/planilla-reconstruir.js`, que arma la partida legal que mejor explica lo
escrito en las dos hojas. El 22/11/2026 se hicieron así las 36 partidas de la Eliminatoria Cantonal de
Pérez Zeledón. El porqué de cada paso está en «Las partidas que faltan: de la foto al PGN, paso a paso»
(`docs/decisiones/juegos-y-torneos.md`).

**Nada de esto va al repositorio**: son fotos y nombres de menores de edad. Todo se trabaja en la
carpeta temporal (scratchpad) de la sesión: `S/fotos`, `S/entradas`, `S/salida`.

La base es el proyecto AjedrezIntegral (`bgtijpimpcokxatxxbki`), con `execute_sql`.

## 1. Qué falta

Los torneos del evento (el `tnr` de uno de Pareo es `p` + su id sin guiones):

```sql
select t.tnr, t.nombre, t.evento, e.dueno_id
  from centroamericano_torneos t join centroamericano_eventos e on e.evento = t.evento
 where t.fuente = 'pareo' and t.nombre ilike '%<parte del nombre>%';
```

Las mesas sin partida, con su foto (si la hay), sus jugadores y el resultado oficial. Sale un renglón
por mesa: `tnr|ronda|mesa|blancas|negras|resultado|foto`.

```sql
with j as (select t.tnr, x->>'id' id, x->>'nombre' nombre
             from centroamericano_torneos t join pareo_publicados p on p.id = t.pareo_id,
                  jsonb_array_elements(p.datos->'jugadores') x where t.tnr in (<los tnr>)),
     ms as (select t.tnr, r.ord::int ronda, m.ord::int mesa, m.m
              from centroamericano_torneos t join pareo_publicados p on p.id = t.pareo_id,
                   jsonb_array_elements(p.datos->'rondas') with ordinality r(r, ord),
                   jsonb_array_elements(r.r->'mesas') with ordinality m(m, ord)
             where t.tnr in (<los tnr>))
select string_agg(concat_ws('|', ms.tnr, ms.ronda, ms.mesa, jb.nombre, jn.nombre, ms.m->>'r',
         case when exists (select 1 from centroamericano_planillas f
                            where f.tnr = ms.tnr and f.ronda = ms.ronda and f.mesa = ms.mesa) then 'foto' else 'sin foto' end),
       E'\n' order by ms.tnr, ms.ronda, ms.mesa)
  from ms left join j jb on jb.tnr = ms.tnr and jb.id = ms.m->>'b'
          left join j jn on jn.tnr = ms.tnr and jn.id = ms.m->>'n'
 where ms.m->>'n' is not null and length(coalesce(ms.m->>'pgn', '')) <= 100;
```

- La mesa es la **física** (la de la foto). Si el torneo tiene `datos->>'mesaInicial'` mayor que 1, la
  mesa de la foto es el índice de aquí más `mesaInicial − 1`.
- Solo se pueden hacer las que dicen `foto`. De las demás se le dice al dueño cuáles son: falta que el
  árbitro suba la foto.
- Una mesa con una partida de menos de 100 caracteres (un par de jugadas de prueba) cuenta como sin
  partida: publicar la reemplaza.

## 2. Las fotos

Están en el Google Drive del dueño (la tablet las copia ahí). Con el conector de Drive:

```
search_files  query: mimeType contains 'image/' and title contains 'Planillas' and createdTime > '<día>T00:00:00Z'
```

El título dice la mesa y los jugadores («Mesa 07 - Apellidos, Nombre vs Apellidos, Nombre - Planillas
(las dos).jpg»); la ronda y el torneo se saben por la carpeta (`parentId`) y la hora. **Cada foto se
empareja con su renglón del paso 1 por la mesa Y los dos jugadores**, no solo por la mesa.

`download_file_content` con el `fileId` deja el JPEG original en disco: el resultado trae una línea
`[Image: source: <ruta>.jpg, original 2600x…]`. Se copia enseguida a `S/fotos/<etiqueta>.jpg` (el
nombre que le pone la herramienta no trae el `fileId`). La etiqueta: `<categoría>-r<ronda>-m<mesa a dos
cifras>`, por ejemplo `u12-r3-m01`.

Cada descarga mete la foto en la conversación de quien la hace. Con más de cuatro o cinco fotos, se
reparten en agentes (`Agent`, cinco fotos cada uno, en paralelo), que hacen los pasos 2 a 4 de su lote y
devuelven solo una tabla. Las instrucciones para cada agente son este archivo.

## 3. Leer cada foto, celda por celda

1. Con python3 y PIL: una vista reducida para ubicar cada hoja y sus bloques (1-20, 21-40, 41-60), y
   después recortes de unos 1000×620 px **del original, sin reducir** (diez u once renglones por
   recorte), que se miran con `Read`. Si la letra queda chica, el recorte se amplía al doble
   (`resize`, `LANCZOS`). Se leen TODOS los renglones escritos de cada hoja.

   ```python
   from PIL import Image
   im = Image.open("S/fotos/u12-r3-m01.jpg")
   im.crop((150, 380, 1150, 1000)).save("S/fotos/u12-r3-m01-a1.png")   # x0, y0, x1, y1
   ```

2. Se escribe lo que dice cada celda, **tal cual**, en orden: renglón 1 blancas, renglón 1 negras,
   renglón 2 blancas… siguiendo los números impresos (después del 20 sigue el 21 del bloque de al lado).
   - Una celda vacía en medio es `_`. Las vacías del final no se ponen. Sin espacios dentro de una celda.
   - **No se arregla nada a ojo.** «CxA» (caballo por alfil), «Ce7xAd5», un renglón repetido o una
     jugada imposible se copian igual: de eso se encarga el reconstructor. Si una letra es dudosa, va la
     mejor lectura.
   - De una jugada tachada con otra al lado, vale la que no está tachada.
   - Si la planilla anota el mate («#», «++»), se copia: decide entre partidas casi iguales.
3. `S/entradas/<etiqueta>.json`, con los jugadores y el resultado oficial del paso 1 (no el de la
   casilla de la planilla):

   ```json
   { "etiqueta": "u12-r3-m01", "tnr": "p316…", "torneo": "Eliminatoria Cantonal JDN CCDRPZ – U12",
     "fecha": "2026.11.22", "ronda": 3, "mesa": 1, "blancas": "Apellidos, Nombre", "negras": "Apellidos, Nombre",
     "oficial": "0-1",
     "hojas": ["e4 e5 Cf3 Cc6 …", "e4 e5 Cf3 Cc6 …"] }
   ```

   `oficial` va como `1-0`, `0-1` o `1/2-1/2` (en la base las tablas son `=`); si la mesa todavía no
   tiene resultado, se omite.

## 4. Armar las partidas

```
node herramientas/planillas-transcribir.js armar S/entradas S/salida
```

Deja `S/salida/pgn/<etiqueta>.pgn` y `S/salida/resumen.json`, y dice de cada mesa cuántas medias jugadas
salieron, cuántas quedaron corregidas (lo escrito no era exacto, o una hoja decía otra cosa) y dudosas, y
los avisos (⚠):

| Aviso | Qué hacer |
|---|---|
| se corta: ilegible desde la jugada N | Volver a mirar esas celdas en la foto. Si se había leído mal una letra, se corrige el JSON y se arma otra vez. |
| termina en mate X pero el resultado oficial es Y | Algo se leyó mal, o el resultado oficial está mal: se le dice al dueño. |
| una de cada cinco jugadas, o más, quedó dudosa | La partida es más reconstrucción que lectura: se le dice al dueño cuál es. |

Se revisan en la foto las celdas de las jugadas dudosas. **Máximo tres vueltas por foto**, y nunca se
cambia una celda solo para que la partida «cuadre» si la foto no dice eso. Lo que no tiene arreglo: una
partida con jugadas ilegales de verdad (un enroque pasando por jaque) y una planilla que se llena en la
jugada 60 con la partida sin terminar.

Al dueño se le entrega una tabla (mesa, medias jugadas, mate, corregidas, dudosas, avisos) y los PGN
(`SendUserFile`). Sin que lo pida, **no se publica nada**.

## 5. Publicar (solo si el dueño lo pide)

Publicar muestra al público partidas de menores con su nombre: se hace cuando el dueño lo pide en esa
conversación, y se le pregunta antes cuáles (todas, o solo las que no traen aviso).

```
node herramientas/planillas-transcribir.js sql S/salida <dueno_id del evento, del paso 1>
```

Deja `S/salida/publicar-N.sql` (doce partidas cada uno) y `huellas.json`. Cada archivo se manda **entero y
tal cual** con `execute_sql`. Usa `centroamericano_partida_aprobar`, la misma función de «Aprobar y
publicar», con la sesión de quien organiza el evento: comprueba la licencia, que el torneo sea suyo y que
la mesa exista en lo publicado, y deja la partida en `pareo_cola`. De ahí la toma el Pareo de la
computadora del árbitro principal (tiene que tener el torneo abierto) y la publicación automática la
lleva a `torneos-pareo.html`. Aprobar otra vez la misma mesa reemplaza a la anterior.

Después se comprueba que lo que quedó es idéntico a lo que se armó (un archivo de SQL se manda copiando
texto: una letra cambiada sería otra partida):

```sql
with ms as (select t.tnr, r.ord::int ronda, m.ord::int mesa, m.m->>'pgn' pgn
              from centroamericano_torneos t join pareo_publicados p on p.id = t.pareo_id,
                   jsonb_array_elements(p.datos->'rondas') with ordinality r(r, ord),
                   jsonb_array_elements(r.r->'mesas') with ordinality m(m, ord)
             where t.tnr in (<los tnr>))
select (select string_agg(tnr||'|'||ronda||'|'||mesa||'|'||md5(regexp_replace(regexp_replace(pgn, '\[[^\]]*\]', '', 'g'), '\s+', '', 'g')), ' ')
          from ms where length(coalesce(pgn, '')) > 100) publicadas,
       (select string_agg('p'||replace(c.publicado_id::text, '-', '')||'|'||c.ronda||'|'||(c.datos->>'mesa')||'|'||md5(regexp_replace(regexp_replace(c.datos->>'pgn', '\[[^\]]*\]', '', 'g'), '\s+', '', 'g')), ' ')
          from pareo_cola c where c.evento = 'partida') en_cola;
```

Cada huella tiene que ser la de `huellas.json` para esa mesa (en la cola, la mesa es el índice de Pareo:
la física menos `mesaInicial − 1`). Si una no coincide, se vuelve a mandar esa partida. Cuando la cola
queda vacía y todas están en `publicadas`, ya se ven en la página del torneo (pestaña «Partidas»).

## 6. Llevarlas a «Mis partidas» de cada alumno (solo si el dueño lo pide)

Cuando la cola quedó vacía, las partidas publicadas se copian a `partidas_alumno`, la tabla de «Mis
partidas» (`mis-partidas.html`), para que cada alumno analice las suyas y las comparta con su profe. Todo
pasa en la base: los PGN no salen de ahí. Ver «Mis partidas» en `docs/decisiones/entrenamiento.md`.

Primero se le muestra al dueño quién NO se empareja solo, y no se carga nada de esos hasta que diga a qué
cuenta va cada uno: los que no tienen una cuenta con el mismo nombre (las mismas palabras, sin tildes ni
orden) y los que tienen dos.

```sql
with t as (select t.tnr, t.nombre torneo, p.datos from centroamericano_torneos t join pareo_publicados p on p.id = t.pareo_id
            where t.tnr in (<los tnr>)),
pal as (select id, (select array_agg(w order by w) from unnest(regexp_split_to_array(lower(translate(full_name,
          'áéíóúñÁÉÍÓÚÑ,', 'aeiounAEIOUN ')), '\s+')) w where w <> '') pal from profiles where full_name is not null),
j as (select t.tnr, x->>'id' jid, (select array_agg(w order by w) from unnest(regexp_split_to_array(lower(translate(x->>'nombre',
          'áéíóúñÁÉÍÓÚÑ,', 'aeiounAEIOUN ')), '\s+')) w where w <> '') pal from t, jsonb_array_elements(t.datos->'jugadores') x),
-- solo quien tiene EXACTAMENTE una cuenta con su nombre; los que confirme el dueño se suman con un
-- «union all select '<tnr>', '<id del jugador en Pareo>', '<id de la cuenta>'::uuid»
cuenta as (select j.tnr, j.jid, (array_agg(pal.id))[1] perfil from j join pal on pal.pal = j.pal group by 1, 2 having count(*) = 1),
ms as (select t.tnr, t.torneo, r.o::int ronda, m.o::int mesa, m.m from t,
         jsonb_array_elements(t.datos->'rondas') with ordinality r(r, o),
         jsonb_array_elements(r.r->'mesas') with ordinality m(m, o) where length(coalesce(m.m->>'pgn', '')) > 100)
insert into partidas_alumno (alumno_id, torneo, fecha, ronda, mesa, color, blancas, negras, resultado, pgn, nota, origen)
select c.perfil, ms.torneo, date '<AAAA-MM-DD>', ms.ronda, ms.mesa, lado.color,
       substring(ms.m->>'pgn' from '\[White "([^"]*)"\]'), substring(ms.m->>'pgn' from '\[Black "([^"]*)"\]'),
       case ms.m->>'r' when '1-0' then '1-0' when '0-1' then '0-1' when '=' then '1/2-1/2' else '*' end,
       ms.m->>'pgn', null, 'pareo:' || ms.tnr || ':' || ms.ronda || ':' || ms.mesa
  from ms cross join lateral (values ('w', ms.m->>'b'), ('b', ms.m->>'n')) lado(color, jid)
  join cuenta c on c.tnr = ms.tnr and c.jid = lado.jid
on conflict (alumno_id, origen) do nothing;
```

- `nota` (en lugar de `null`): a las partidas que en el paso 4 quedaron con aviso se les pone «La planilla
  de esta partida fue difícil de leer…» o «La planilla se llenó antes de que terminara la partida…», para
  que el alumno lo sepa al analizarla.
- Volver a correrlo no duplica nada (`origen` es único por alumno), y no toca una partida que el alumno ya
  esté analizando.
- Al final se le dice al dueño cuántas partidas quedaron en cuántas cuentas y quiénes faltan.

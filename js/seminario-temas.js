/* Los temas del curso Árbitro Nacional para las clases de un seminario.
   LO ARMA herramientas/seminario-temas.js: no se edita a mano.
   El id es el nombre del archivo en cursos/recursos/arbitro-nacional/ sin «.pptx»
   (lo que guarda seminario_clases.leccion). Ver «Los seminarios de arbitraje»
   en docs/decisiones/permisos-y-roles.md. */
window.SeminarioTemas = (function () {
    "use strict";
    const CURSO = "arbitro-nacional";
    const TEMAS = [
        {
            "id": "01-cuando-una-jugada-queda-completada-y-que-obliga-a-jugar-la-pieza-tocada",
            "n": 1,
            "bloque": "Leyes del Ajedrez: la partida y el acto de mover (art. 1-5)",
            "titulo": "Cuándo una jugada queda completada, y qué obliga a jugar la pieza tocada"
        },
        {
            "id": "02-jaque-jaque-mate-ahogado-y-posicion-muerta-lo-que-termina-la-partida-sin-que-nadie-reclame",
            "n": 2,
            "bloque": "Leyes del Ajedrez: la partida y el acto de mover (art. 1-5)",
            "titulo": "Jaque, jaque mate, ahogado y posición muerta: lo que termina la partida sin que nadie reclame"
        },
        {
            "id": "03-puesta-en-marcha-incrementos-y-las-obligaciones-que-cambian-con-el-control-de-tiempo",
            "n": 3,
            "bloque": "El reloj y el control del tiempo (art. 6)",
            "titulo": "Puesta en marcha, incrementos y las obligaciones que cambian con el control de tiempo"
        },
        {
            "id": "04-la-caida-de-la-bandera-que-comprobar-antes-de-decidir-un-reclamo",
            "n": 4,
            "bloque": "El reloj y el control del tiempo (art. 6)",
            "titulo": "La caída de la bandera: qué comprobar antes de decidir un reclamo"
        },
        {
            "id": "05-jugada-ilegal-cuando-queda-completada-y-como-se-sanciona",
            "n": 5,
            "bloque": "Irregularidades: jugadas ilegales y posiciones incorrectas (art. 7)",
            "titulo": "Jugada ilegal: cuándo queda completada y cómo se sanciona"
        },
        {
            "id": "06-piezas-mal-colocadas-y-otras-incidencias-de-mesa",
            "n": 6,
            "bloque": "Irregularidades: jugadas ilegales y posiciones incorrectas (art. 7)",
            "titulo": "Piezas mal colocadas y otras incidencias de mesa"
        },
        {
            "id": "07-la-obligacion-de-anotar-y-sus-excepciones",
            "n": 7,
            "bloque": "Planilla y tablas: reclamos que hay que probar (art. 8-9)",
            "titulo": "La obligación de anotar y sus excepciones"
        },
        {
            "id": "08-reclamos-de-tablas-triple-repeticion-y-la-regla-de-las-50-jugadas",
            "n": 8,
            "bloque": "Planilla y tablas: reclamos que hay que probar (art. 8-9)",
            "titulo": "Reclamos de tablas: triple repetición y la regla de las 50 jugadas"
        },
        {
            "id": "09-dispositivos-electronicos-ayuda-externa-y-la-escala-de-sanciones",
            "n": 9,
            "bloque": "Conducta y los deberes de quien arbitra (art. 11-12)",
            "titulo": "Dispositivos electrónicos, ayuda externa y la escala de sanciones"
        },
        {
            "id": "10-los-deberes-y-poderes-de-la-persona-arbitra",
            "n": 10,
            "bloque": "Conducta y los deberes de quien arbitra (art. 11-12)",
            "titulo": "Los deberes y poderes de la persona árbitra"
        },
        {
            "id": "11-ajedrez-rapido-que-cambia-y-que-sigue-igual-respecto-al-control-clasico",
            "n": 11,
            "bloque": "Ritmos de juego: rápidas y relámpago (apéndices A y B)",
            "titulo": "Ajedrez rápido: qué cambia y qué sigue igual respecto al control clásico"
        },
        {
            "id": "12-ajedrez-relampago-cuando-el-arbitro-decide-sin-que-nadie-reclame",
            "n": 12,
            "bloque": "Ritmos de juego: rápidas y relámpago (apéndices A y B)",
            "titulo": "Ajedrez relámpago: cuándo el árbitro decide sin que nadie reclame"
        },
        {
            "id": "13-el-sistema-suizo-los-principios-del-sistema-holandes-dutch",
            "n": 13,
            "bloque": "Sistemas de competencia: emparejamientos y desempates (C.04, C.07)",
            "titulo": "El sistema suizo: los principios del sistema holandés (Dutch)"
        },
        {
            "id": "14-desempates-buchholz-sonneborn-berger-y-cuando-usar-cada-uno",
            "n": 14,
            "bloque": "Sistemas de competencia: emparejamientos y desempates (C.04, C.07)",
            "titulo": "Desempates: Buchholz, Sonneborn-Berger y cuándo usar cada uno"
        },
        {
            "id": "15-la-carrera-de-arbitro-de-arbitro-nacional-a-arbitro-internacional",
            "n": 15,
            "bloque": "El oficio del árbitro: títulos, deberes y formación continua (B.06)",
            "titulo": "La carrera de árbitro: de árbitro nacional a árbitro internacional"
        },
        {
            "id": "16-etica-imparcialidad-y-el-informe-del-arbitro",
            "n": 16,
            "bloque": "El oficio del árbitro: títulos, deberes y formación continua (B.06)",
            "titulo": "Ética, imparcialidad y el informe del árbitro"
        },
        {
            "id": "17-senales-de-alerta-y-el-protocolo-de-revision-sin-acusar-a-ciegas",
            "n": 17,
            "bloque": "Antitrampas: cuándo sospechar y qué hacer",
            "titulo": "Señales de alerta y el protocolo de revisión, sin acusar a ciegas"
        }
    ];
    const porId = (id) => TEMAS.find((t) => t.id === id) || null;
    const ruta = (id) => "cursos/recursos/" + CURSO + "/" + id + ".pptx";
    return { CURSO, TEMAS, porId, ruta };
})();

/*! rev bfb5bbb0d2d82f9f */

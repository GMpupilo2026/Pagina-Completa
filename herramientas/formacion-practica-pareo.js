#!/usr/bin/env node
/* El torneo de práctica de la Sesión 6 de «Formación Ajedrez», para Pareo Integral.
 *
 *   node herramientas/formacion-practica-pareo.js            escribe el torneo
 *   node herramientas/formacion-practica-pareo.js --revisar  dice si está al día (sin escribir)
 *   node herramientas/formacion-practica-pareo.js --ver      imprime las rondas 1 y 2 que salen
 *
 * La Sesión 6 recorre un evento de principio a fin con los números reales de la
 * Etapa Regional de los JDE 2026 en la DRE Alajuela, y los asesores lo practican
 * en Pareo Integral como si fuera de verdad: abren
 * pareo.html#practica=regional-alajuela-c-abierto, pasan lista, emparejan, se
 * reparten las mesas con los enlaces de adjunto, anotan resultados e ilegales y
 * emparejan la ronda 2. Ese torneo NO se publica nunca (ver «El modo práctica de
 * Pareo Integral» en docs/decisiones/juegos-y-torneos.md).
 *
 * De acá sale:
 *
 *   cursos/recursos/formacion-ajedrez/practica-pareo/regional-alajuela-c-abierto.json
 *       El torneo, en el formato 1 de Pareo Integral. Está en cursos/recursos/:
 *       lo entrega el worker solo a quien tiene acceso al curso.
 *
 * La Categoría C Abierto tuvo 30 inscritos (todos hombres) en la Regional: son
 * 30 en la práctica. **Los nombres son inventados**: el Excel de estadísticas
 * solo trae cuántos hubo por torneo y por centro, y los nombres de menores no
 * van a ningún lado. Los centros educativos sí son los de la hoja «Por centro»,
 * y los Elo, de ejemplo.
 *
 * Las respuestas de los ejercicios de la Sesión 6 (quién juega la mesa 1, qué
 * pasa en la ronda 2) salen de emparejar este torneo con el MISMO motor que la
 * página (bbpPairings en WebAssembly, el de js/pareo/cli.js), con la misma
 * acreditación y los mismos resultados que dicen las láminas.
 * verificar-formacion-practica-pareo.js comprueba que el curso diga lo que sale.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const T = require("../js/pareo/torneo.js");

const RAIZ = path.join(__dirname, "..");
const ID = "regional-alajuela-c-abierto";
const SALIDA = path.join(RAIZ, "cursos", "recursos", "formacion-ajedrez", "practica-pareo", ID + ".json");

/* Los 30 inscritos: nombre inventado, centro educativo real de la Regional y
   Elo de ejemplo (la mayoría de los estudiantes de los JDE no tiene). */
const INSCRITOS = [
  ["Sebastián Rojas Alfaro", "CENTRO EDUCATIVO GREDOS SAN DIEGO INTERNATIONAL SCHOOL COSTA RICA", 1612],
  ["Daniel Vargas Soto", "EXPERIMENTAL BILINGÜE DE GRECIA", 1544],
  ["Matías Jiménez Ugalde", "INSTITUTO EDUCATIVO SAN GERARDO", 1490],
  ["Andrés Chaves Murillo", "COLEGIO REDENTORISTA SAN ALFONSO", 1433],
  ["Kevin Araya Mora", "C.T.P. ATENAS", 1381],
  ["Felipe Castro Brenes", "COLEGIO MARISTA", 1302],
  ["Gabriel Salazar Porras", "CENTRO EDUCATIVO GREEN HOUSE SCHOOL", 1255],
  ["Adrián Alvarado Picado", "CENTRO EDUCATIVO GREDOS SAN DIEGO INTERNATIONAL SCHOOL COSTA RICA", 0],
  ["Alejandro Barrantes León", "SISTEMA EDUCATIVO SANTA FE PACIFIC", 0],
  ["Bryan Campos Villalobos", "LICEO CARRILLOS DE POÁS", 0],
  ["Carlos Cordero Arias", "INSTITUTO EDUCATIVO SAN GERARDO", 0],
  ["Diego Esquivel Méndez", "C.T.P. SAN RAFAEL DE POÁS", 0],
  ["Emanuel Fallas Rodríguez", "LICEO DE SANTA GERTRUDIS", 0],
  ["Esteban Guzmán Cascante", "COLEGIO GREGORIO JOSÉ RAMÍREZ CASTRO", 0],
  ["Fabián Herrera Zúñiga", "EXPERIMENTAL BILINGÜE DE GRECIA", 0],
  ["Ignacio Hidalgo Sánchez", "CENTRO EDUCATIVO SAINT JOHN BAPTIST", 0],
  ["Isaac Leiva Quirós", "C.T.P. RICARDO CASTRO BEER", 0],
  ["Joaquín Madrigal Vega", "LICEO DE TURRÚCARES", 0],
  ["José Pablo Marín Calderón", "CENTRO EDUCATIVO GREDOS SAN DIEGO INTERNATIONAL SCHOOL COSTA RICA", 0],
  ["Josué Mena Bolaños", "TIMOLEÓN MORERA SOTO", 0],
  ["Luis Diego Montero Segura", "COLEGIO EL CARMEN", 0],
  ["Mauricio Solano Quesada", "LICEO PACTO DEL JOCOTE", 0],
  ["Néstor Navarro Céspedes", "COLEGIO SANTA TERESA", 0],
  ["Óscar Obando Valverde", "INSTITUTO EDUCATIVO SAN GERARDO", 0],
  ["Pablo Pérez Corrales", "C.T.P. INVU LAS CAÑAS", 0],
  ["Rodrigo Ramírez Gamboa", "COLEGIO TUETAL NORTE", 0],
  ["Samuel Sibaja Arce", "EXPERIMENTAL BILINGÜE DE GRECIA", 0],
  ["Santiago Solís Badilla", "UNIDAD PEDAGÓGICA MARÍA VARGAS RODRÍGUEZ", 0],
  ["Thiago Ulate Monge", "CENTRO EDUCATIVO HUMMINGBIRD SCHOOL", 0],
  ["Valentino Zamora Fonseca", "LICEO SAN RAFAEL", 0],
];

/* Lo que pasa en la práctica, igual que en las láminas de la Sesión 6. */
const NO_LLEGAN = ["Kevin Araya Mora", "Mauricio Solano Quesada"]; // a la ronda 1
const LLEGA_A_LA_2 = "Kevin Araya Mora";
// Los resultados de la ronda 1, mesa por mesa (la 4 ya corregida: la hoja decía
// 1-0 y las dos planillas firmadas, tablas; la 11 la decide la segunda ilegal).
const RESULTADOS_1 = ["1-0", "0-1", "=", "=", "1-0", "1-0", "0-1", "1-0", "0-1", "=", "0-1", "1-0", "0-1", "1-0"];
const MESA_CORREGIDA = 4;          // la hoja decía 1-0
const MESA_PRIMERA_ILEGAL = 6;     // ilegal de las negras: +1 minuto a las blancas (rápidas)
const MESA_SEGUNDA_ILEGAL = 11;    // segunda ilegal de las blancas: pierden

function torneoInicial() {
  return T.nuevo({
    nombre: "Categoría C Abierto",
    ciudad: "Alajuela",
    federacion: "CRC",
    sistema: "suizo",
    // Sin la configuración de los JDE todavía: el ejercicio es aplicarla y
    // dejar las 7 rondas que acordó el congresillo (Pareo pone el mínimo, 5).
    rondasTotales: 5,
    ritmo: "",
    practica: { id: ID, curso: "formacion-ajedrez" },
    jugadores: INSCRITOS.map(([nombre, institucion, elo], i) => ({
      id: "p" + String(i + 1).padStart(2, "0"),
      nombre, institucion, elo, eloFide: 0, eloNac: elo, titulo: "", fed: "CRC", fideId: "",
      sexo: "m", nacimiento: "", categoria: "C", retiradoDespuesDe: null,
    })),
  });
}

const idDe = (t, nombre) => {
  const j = t.jugadores.find((x) => x.nombre === nombre);
  if (!j) throw new Error("No está en la lista: " + nombre);
  return j.id;
};

// El mismo motor que pareo.html y la línea de comandos (js/pareo/cli.js).
let moduloMotor = null;
async function motor(trf) {
  const crear = require(path.join(RAIZ, "js", "vendor", "bbppairings", "bbppairings.js"));
  let salida = "";
  const m = await crear({ print: () => {}, printErr: () => {} });
  m.FS.writeFile("entrada.trf", trf);
  let codigo;
  try { codigo = m.callMain(["--dutch", "entrada.trf", "-p", "salida.txt"]); } catch (x) { codigo = x && x.status != null ? x.status : 2; }
  if (codigo !== 0) throw new Error("El motor no emparejó (código " + codigo + ")");
  salida = new TextDecoder().decode(m.FS.readFile("salida.txt"));
  moduloMotor = m;
  return salida;
}

// Lo mismo que emparejar() de js/pareo/pagina-rondas.js para un suizo individual.
async function emparejar(t, ausencias) {
  const r = t.rondas.length;
  if (r === 0 && !Array.isArray(t.numeracion)) T.fijarNumeracion(t);
  const trf = T.aTrf(t, { hasta: r, proxima: { ausencias } });
  const mesas = T.leerPareo(t, await motor(trf));
  t.rondas.push({ mesas, ausencias: Object.assign({}, ausencias) });
  return mesas;
}

/* Arma el torneo y lo juega como dice la práctica. Devuelve el torneo que se
   entrega (sin rondas) y lo que tiene que salir en cada paso. */
async function armar() {
  const entrega = torneoInicial();
  const t = JSON.parse(JSON.stringify(entrega));
  // El primer ejercicio: la configuración de los JDE con las 7 rondas del
  // congresillo (lo que pone «Aplicar la configuración de los JDE», y 7).
  Object.assign(t, { rondasTotales: 7, ritmo: "10 min + 2 s por jugada" });
  const nombre = (id) => t.jugadores.find((j) => j.id === id).nombre;
  const num = () => T.numeros(t);

  // Ronda 1: pasaron lista y no llegaron dos.
  const aus1 = Object.fromEntries(NO_LLEGAN.map((n) => [idDe(t, n), "Z"]));
  const r1 = await emparejar(t, aus1);
  if (r1.length !== RESULTADOS_1.length) throw new Error("La ronda 1 salió con " + r1.length + " mesas y la práctica tiene " + RESULTADOS_1.length + " resultados");
  r1.forEach((m, i) => { m.r = RESULTADOS_1[i]; });

  // Ronda 2: llegó uno de los dos; el otro sigue sin venir.
  const aus2 = Object.fromEntries(NO_LLEGAN.filter((n) => n !== LLEGA_A_LA_2).map((n) => [idDe(t, n), "Z"]));
  const r2 = await emparejar(t, aus2);

  const ver = (mesas) => mesas.map((m, i) => ({
    mesa: i + 1, blancas: nombre(m.b), negras: m.n ? nombre(m.n) : null,
    numBlancas: num().get(m.b), numNegras: m.n ? num().get(m.n) : null,
  }));
  const puntos1 = T.puntosPorId ? T.puntosPorId(t, 1) : null;
  return {
    entrega,
    numeroUno: nombre(T.ordenInicial(t)[0]),
    ronda1: ver(r1),
    ronda2: ver(r2),
    resultados1: RESULTADOS_1.slice(),
    noLlegan: NO_LLEGAN.slice(),
    llegaALa2: LLEGA_A_LA_2,
    mesaCorregida: MESA_CORREGIDA,
    mesaPrimeraIlegal: MESA_PRIMERA_ILEGAL,
    mesaSegundaIlegal: MESA_SEGUNDA_ILEGAL,
    puntosTrasLa1: puntos1 ? Object.fromEntries([...puntos1].map(([id, p]) => [nombre(id), p])) : null,
  };
}

function texto(entrega) {
  return JSON.stringify(entrega, null, 1) + "\n";
}

async function principal() {
  const a = await armar();
  if (process.argv.includes("--ver")) {
    console.log("N.º 1 de la lista inicial: " + a.numeroUno);
    console.log("\nRonda 1 (" + a.ronda1.length + " mesas):");
    a.ronda1.forEach((m, i) => console.log("  " + m.mesa + ". " + m.blancas + " (" + m.numBlancas + ") - " + (m.negras || "bye") + " (" + m.numNegras + ")  " + a.resultados1[i]));
    console.log("\nRonda 2 (" + a.ronda2.length + " mesas):");
    a.ronda2.forEach((m) => console.log("  " + m.mesa + ". " + m.blancas + " (" + m.numBlancas + ") - " + (m.negras || "bye") + " (" + m.numNegras + ")"));
    return;
  }
  const nuevo = texto(a.entrega);
  const viejo = fs.existsSync(SALIDA) ? fs.readFileSync(SALIDA, "utf8") : "";
  if (process.argv.includes("--revisar")) {
    if (nuevo !== viejo) { console.error("El torneo de práctica no está al día: node herramientas/formacion-practica-pareo.js"); process.exit(1); }
    console.log("El torneo de práctica está al día.");
    return;
  }
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, nuevo);
  console.log("Escrito " + path.relative(RAIZ, SALIDA));
}

module.exports = { armar, texto, SALIDA, ID };
if (require.main === module) principal().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */

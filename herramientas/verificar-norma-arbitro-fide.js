/* Los certificados de norma de árbitro de FIDE, llenos (js/norma-arbitro-fide.js):
   el FA1 y el IA1 del Anexo 1 del B.06.1 de 2026.

   Lo que comprueba, leyendo lo que se escribe en el lienzo (fillText):
   - cada uno lleva su título, su código y su frase de certificación, tal
     cual las imprime FIDE («a FIDE Arbiter» y «an International Arbiter»,
     sin repetir palabras), y la nota de las apelaciones con su título;
   - todos los rótulos del formulario, en su orden;
   - los datos del árbitro y del evento van escritos, y los que faltan no
     dejan nada inventado (ni «undefined» ni «null»);
   - la hoja es un A4 vertical, y el PDF empieza como un PDF.

       node herramientas/verificar-norma-arbitro-fide.js                    */
const { chromium } = require("playwright");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function cierto(nombre, valor, detalle) {
  if (valor) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle ? "\n      " + detalle : "")); fallos += 1; }
}

function igual3(nombre, real, esperado) { cierto(nombre, JSON.stringify(real) === JSON.stringify(esperado), JSON.stringify(real)); }

const ROTULOS = ["Last Name:", "First Name:", "FIDE ID Number:", "Federation:", "Name of event:", "FRS event code(s):",
  "Federation of event:", "Venue:", "Date of first round:", "Date of last round:", "System:", "Number of rounds:",
  "Number of players:", "Number of FIDE rated players:", "Number of federations represented:", "Number of titled players:",
  "Time control:", "Name:", "Signature:", "Position:", "Federation:", "Date:", "Name and position of Authenticating Federation official:"];

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
  for (const s of ["js/tabla-imagen.js", "js/reporte-pdf.js", "js/norma-arbitro-fide.js"]) await page.addScriptTag({ url: BASE + "/" + s });

  const r = await page.evaluate(async () => {
    const escrito = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...resto) { escrito.push(String(t)); return original.call(this, t, ...resto); };
    const d = { apellidos: "Mora Solís", nombre: "Ana", fideId: "6400000", federacion: "CRC", evento: "Metropolitano A", frs: "",
      fedEvento: "CRC", sede: "Estadio Nacional, San José", primera: "26/12/2026", ultima: "30/12/2026", sistema: "Swiss", rondas: "9",
      jugadores: "38", conElo: "38", federaciones: "7", titulados: "29", ritmo: "90 minutes + 30 seconds increment per move, starting from move 1",
      principal: { nombre: "Árbitro Principal", cargo: "Chief Arbiter", federacion: "CRC" } };
    const salida = {};
    for (const t of ["af", "ai"]) {
      escrito.length = 0;
      const c = await window.NormaArbitroFIDE.dibujar(t, d);
      salida[t] = { textos: escrito.slice(), ancho: c.width, alto: c.height };
    }
    const b = await window.NormaArbitroFIDE.pdf("ai", d);
    salida.pdf = new TextDecoder().decode((await b.arrayBuffer()).slice(0, 5));
    // El IT3, con una tabla armada por tablaIT3.
    const jug = [{ elo: 2400, titulo: "GM", fed: "CUB" }, { elo: 2300, titulo: "IM", fed: "CRC" }, { elo: 0, fed: "CRC" }, { elo: 1900, titulo: "WFM", fed: "gua" }];
    const tabla = window.NormaArbitroFIDE.tablaIT3(jug, "CRC");
    escrito.length = 0;
    const c3 = await window.NormaArbitroFIDE.dibujarIT3({ federacion: "CRC", torneo: "Metropolitano A", lugar: "Costa Rica, San José", inicio: "26/12/2026", fin: "30/12/2026",
      organizador: "Federación Costarricense de Ajedrez", rondas: "9", porDia: "2, 2, 2, 2, 1", ritmo: "90 minutes", tipo: "Individual Swiss",
      sistemaSuizo: "Dutch System (FIDE C.04.3)", programa: "Swiss-Manager", tabla, principal: "Árbitro Principal", arbitros: ["Uno", "Dos", "Tres", "Cuatro"] });
    salida.it3 = { textos: escrito.slice(), tabla, ancho: c3.width, alto: c3.height };
    salida.it3pdf = new TextDecoder().decode((await (await window.NormaArbitroFIDE.pdfIT3({ torneo: "X" })).arrayBuffer()).slice(0, 5));
    CanvasRenderingContext2D.prototype.fillText = original;
    return salida;
  });

  for (const [t, codigo, titulo, nivel, sigla] of [["af", "FA1", "FIDE Arbiter Norm Report Form", "a FIDE Arbiter", "FA"], ["ai", "IA1", "International Arbiter Norm Report Form", "an International Arbiter", "IA"]]) {
    console.log("\n" + codigo);
    const x = r[t], todo = x.textos.join(" ");
    cierto("lleva su título y su código", x.textos.includes(titulo) && x.textos.includes(codigo));
    cierto("la frase de certificación es la de FIDE, sin palabras repetidas",
      /I hereby confirm that the Arbiter’s performance was of the required standard for/.test(todo) && todo.includes("for " + nivel + ".") && !/International International/.test(todo), todo.slice(0, 600));
    cierto("la nota de las apelaciones nombra su título", todo.includes("When applying for the " + sigla + " title"));
    const faltan = ROTULOS.filter((k) => !x.textos.includes(k) && !(t === "af" && (k === "Signature:" || k === "Date:") && x.textos.includes(k.slice(0, -1))));
    cierto("trae todos los rótulos del formulario", faltan.length === 0, "faltan: " + faltan.join(", "));
    cierto("los datos van escritos", ["Mora Solís", "Ana", "6400000", "Metropolitano A", "26/12/2026", "30/12/2026", "Swiss", "38", "29", "Árbitro Principal", "Chief Arbiter"].every((v) => x.textos.includes(v)));
    cierto("lo que falta no deja nada inventado", !x.textos.some((v) => /undefined|null|NaN/.test(v)), x.textos.filter((v) => /undefined|null|NaN/.test(v)).join(" | "));
    cierto("es un A4 vertical", x.ancho === 1240 && x.alto === 1754, x.ancho + "×" + x.alto);
  }
  cierto("\nel PDF empieza como un PDF", r.pdf === "%PDF-", r.pdf);

  console.log("\nIT3");
  const t3 = r.it3.textos;
  cierto("lleva su título y su código", t3.includes("Tournament Report Form") && t3.includes("IT3"));
  const rot3 = ["Federation", "Name of Tournament", "Country and Place of Tournament", "Starting date", "Ending date", "Organizer of the Tournament",
    "Number of Rounds", "Schedule (number of rounds/day)", "Rate(s) of play", "Tournament Type", "Swiss System Tournament", "Program used",
    "Special Remarks (exceptions in pairing, restart option,...)", "Rated", "Unrated", "GM", "WGM", "IM", "WIM", "FM", "WFM",
    "Chief Arbiter and contact information for Chief Arbiter (Email)", "Deputy Chief Arbiter", "Arbiter"];
  const faltan3 = rot3.filter((k) => !t3.includes(k));
  cierto("trae todos los rótulos del formulario", faltan3.length === 0, "faltan: " + faltan3.join(", "));
  igual3("la tabla cuenta por tipo: cuántos, de cuántas federaciones, de la anfitriona y de las demás (la federación en minúscula también cuenta)",
    [r.it3.tabla.Rated, r.it3.tabla.Unrated, r.it3.tabla.GM, r.it3.tabla.IM, r.it3.tabla.WFM, r.it3.tabla.FM], [["3", "3", "1", "2"], ["1", "1", "1", "0"], ["1", "1", "0", "1"], ["1", "1", "1", "0"], ["1", "1", "0", "1"], ["0", "0", "0", "0"]]);
  cierto("los datos van escritos, y con más de tres árbitros el último renglón junta a los que sobran",
    ["CRC", "Metropolitano A", "26/12/2026", "Swiss-Manager", "Dutch System (FIDE C.04.3)", "Árbitro Principal", "Uno", "Dos", "Tres; Cuatro"].every((v) => t3.includes(v)), t3.join(" | ").slice(0, 500));
  cierto("lo que falta no deja nada inventado", !t3.some((v) => /undefined|null|NaN/.test(v)));
  cierto("es un A4 vertical, y el PDF empieza como un PDF", r.it3.ancho === 1240 && r.it3.alto === 1754 && r.it3pdf === "%PDF-");
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await browser.close();
  console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */

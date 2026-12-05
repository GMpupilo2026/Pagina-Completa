#!/usr/bin/env node
/* La hoja del grupo del Metropolitano, subida tal como la guarda Excel
 * (sin navegador).
 *
 * El 4/12/2026 un delegado subió la plantilla llena y salió «la fecha de
 * nacimiento «41135» no se entiende» en las 15 filas. Excel guarda una fecha
 * como un número (días desde 1899) con un estilo de fecha, y el lector
 * (js/reporte-excel.js) no veía el estilo: su expresión para las etiquetas
 * leía `<xf .../>` seguido de `<xf ...><alignment/></xf>` como UNA sola, los
 * estilos quedaban corridos y la celda de la fecha llegaba como número. La
 * misma expresión unía una celda vacía `<c .../>` con la siguiente.
 *
 * Aquí se arma un .xlsx con lo que de verdad escribe Excel (estilos mezclados,
 * celdas vacías con estilo) y se comprueba que la fecha llega como fecha, que
 * ninguna celda se corre y que la plantilla entiende también el número suelto.
 *
 *   node herramientas/verificar-metropolitano-plantilla.js
 */
"use strict";
globalThis.window = globalThis;
require("../js/reporte-excel.js");
const TablaExcel = require("../js/tabla-excel.js");
const P = require("../js/metropolitano-plantilla.js");

let fallas = 0;
function igual(nombre, real, esperado) {
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  if (!ok) fallas++;
  console.log((ok ? "  ✓ " : "  ✗ ") + nombre + (ok ? "" : "\n      esperado " + JSON.stringify(esperado) + "\n      llegó    " + JSON.stringify(real)));
}

(async () => {
  console.log("La plantilla entiende la fecha");
  igual("DD/MM/AAAA", P.fecha("14/8/2012"), "2012-08-14");
  igual("el número de Excel (41135 = 14/08/2012)", P.fecha("41135"), "2012-08-14");
  igual("el número de Excel (43347 = 04/09/2018)", P.fecha("43347"), "2018-09-04");
  igual("una fecha imposible sigue sin entenderse", P.fecha("31/02/2012"), null);

  console.log("El lector de Excel, con la hoja como la guarda Excel");
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<numFmts count="1"><numFmt numFmtId="164" formatCode="d/m/yyyy"/></numFmts>'
    + '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>'
    + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/></cellXfs></styleSheet>';
  const compartidos = ["Nombre", "Apellidos", "Fecha de nacimiento", "Sexo", "Torneo clásico", "Ana", "Mora Solís", "U14"];
  const sst = '<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + compartidos.map((s) => "<si><t>" + s + "</t></si>").join("") + "</sst>";
  const hoja = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c></row>'
    + '<row r="2"><c r="A2" s="1" t="s"><v>5</v></c><c r="B2" s="3" t="s"><v>6</v></c><c r="C2" s="2"><v>41135</v></c><c r="D2" s="3"/><c r="E2" s="1" t="s"><v>7</v></c></row>'
    + "</sheetData></worksheet>";
  const xlsx = TablaExcel.zip([
    { nombre: "[Content_Types].xml", texto: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
    { nombre: "xl/styles.xml", texto: styles },
    { nombre: "xl/sharedStrings.xml", texto: sst },
    { nombre: "xl/worksheets/sheet1.xml", texto: hoja },
  ]);
  const archivo = { name: "grupo.xlsx", arrayBuffer: async () => xlsx.buffer.slice(xlsx.byteOffset, xlsx.byteOffset + xlsx.byteLength) };
  const leida = await window.ReporteExcel.leer(archivo);
  igual("la fecha llega como fecha, no como 41135", leida.filas[1][2], "14/08/2012");
  igual("la celda vacía con estilo no se come a la siguiente", leida.filas[1], ["Ana", "Mora Solís", "14/08/2012", "", "U14"]);

  const { personas, errores } = P.leerFilas(leida.filas, 15);
  igual("la plantilla la carga sin errores", errores, []);
  igual("con su fecha y su torneo", [personas[0].nacimiento, personas[0].clasico], ["2012-08-14", "U14"]);

  console.log(fallas ? "\n" + fallas + " falla(s)." : "\nTodo bien.");
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */

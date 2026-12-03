#!/usr/bin/env node
/* Verifica la lógica de la puesta al día diaria de los confirmados 2027 de la
   proyección JDN (supabase/functions/jdn-2027-diario/cambios.ts), sin red ni
   base: el CSV del visor de reportes del ICODER, quién cambia, quién entra,
   quién se va y cuándo NO se quita a nadie. Las personas son inventadas.

   Uso:  node herramientas/verificar-jdn-2027-diario.js

   Ver «Los confirmados 2027 se ponen al día solos» en
   docs/decisiones/juegos-y-torneos.md. */
const path = require("path");
const { pathToFileURL } = require("url");

let fallos = 0;
function igual(nombre, hallado, esperado) {
    const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
    if (a === b) console.log("  ✓ " + nombre);
    else { fallos++; console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); }
}

// Una fila del informe tal como la baja el visor (20 columnas, en pares).
const fila = (comite, tipo, cat, ced, nombre, nac, estado) =>
    ["Agrupación Deportiva:", comite, "Deporte:", "Ajedrez", "Tipo Inscripción:", tipo, "Categoría:", cat, "Edición:", "ICODER 2027",
        "Identificación", "Nacimiento", "Nombre Completo", "Estado", "Etapa", ced, nombre, nac, estado, "Eliminatoria"]
        .map((x) => (/[,"]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x)).join(",");

(async () => {
    const m = await import(pathToFileURL(path.join(__dirname, "..", "supabase", "functions", "jdn-2027-diario", "cambios.ts")).href);

    console.log("=== El CSV del informe ===");
    igual("leerCsv: comillas, comas adentro, comillas dobles y \\r\\n",
        m.leerCsv('a,"b, c","d ""e"""\r\nx,y,z\r\n'), [["a", "b, c", 'd "e"'], ["x", "y", "z"]]);
    const csv = ["textBox1,textBox2,textBox3",
        fila("Escazú", "Atleta", "U-12 INDIVIDUAL", "900000201", "ANA PRUEBA UNO", "05/03/2016", "REGISTRADO"),
        fila("Escazú", "Entrenador", "CUERPO TÉCNICO", "900000299", "PROFE PRUEBA", "01/01/1980", "REGISTRADO"),
        fila("León Cortes", "Atleta", "U-16 INDIVIDUAL", "900000202", "BETO PRUEBA DOS", "1/2/2012", "APROBADO ICODER")].join("\r\n");
    const informe = m.atletasDelInforme(m.leerCsv(csv));
    igual("solo los atletas, con la fecha en AAAA-MM-DD (sin pasar por Date) y la cabecera fuera",
        informe, [
            { ced: "900000201", comite: "Escazú", categoria: "U-12 INDIVIDUAL", nombre: "ANA PRUEBA UNO", nacimiento: "2016-03-05", estado: "REGISTRADO" },
            { ced: "900000202", comite: "León Cortes", categoria: "U-16 INDIVIDUAL", nombre: "BETO PRUEBA DOS", nacimiento: "2012-02-01", estado: "APROBADO ICODER" },
        ]);
    const corrido = m.leerCsv(csv).map((f) => [f[1], ...f.slice(0, 1), ...f.slice(2)]);
    igual("si el informe cambia el orden de sus columnas, no se lee nada (mejor nada que cambiar mal la base)", m.atletasDelInforme(corrido), []);
    igual("tituloNombre: «SAUL ADRIAN …» → «Saul Adrian …», con tildes", m.tituloNombre("JOSÉ ÁNGEL MORA-SOLÍS"), "José Ángel Mora-Solís");

    console.log("\n=== El plan ===");
    const base = [
        { identificacion: "900000201", nombre: "Ana Prueba Uno", nacimiento: "2016-03-05", comite_2025: null, comite_2026: "Escazú", comite_2027: "Escazú", categoria_2027: "U-12 INDIVIDUAL", estado_2027: "REGISTRADO" },
        { identificacion: "90000020", nombre: "Beto Prueba Dos", nacimiento: "2012-02-01", comite_2025: "León Cortés", comite_2026: null, comite_2027: "León Cortés", categoria_2027: "U-16 INDIVIDUAL", estado_2027: "REGISTRADO" },
        { identificacion: "900000203", nombre: "Caro Prueba Tres", nacimiento: "2010-07-07", comite_2025: null, comite_2026: "Naranjo", comite_2027: "Naranjo", categoria_2027: "U-20 INDIVIDUAL", estado_2027: "REGISTRADO" },
        { identificacion: "900000204", nombre: "Dani Prueba Cuatro", nacimiento: "2011-01-01", comite_2025: "Naranjo", comite_2026: null, comite_2027: null, categoria_2027: null, estado_2027: null },
    ];
    const conocidos = ["Escazú", "León Cortés", "Naranjo"];
    const nuevoInforme = informe.concat([
        { ced: "900000205", comite: "Naranjo", categoria: "U-20 INDIVIDUAL", nombre: "ELI PRUEBA CINCO", nacimiento: "2009-09-09", estado: "REGISTRADO" },
        { ced: "900000204", comite: "naranjo", categoria: "U-16 POR EQUIPOS", nombre: "DANI PRUEBA CUATRO", nacimiento: "2011-01-01", estado: "REGISTRADO" },
    ]);
    const plan = m.planear({ informe: nuevoInforme, base, comitesConocidos: conocidos });
    igual("Ana, igual que ayer, no cambia", plan.actualizar.some((c) => c.identificacion === "900000201"), false);
    igual("Beto: la cédula del ICODER trae un cero de más; se le encuentra por nombre y nacimiento, se le deja la suya y solo cambia el estado; «León Cortes» se escribe «León Cortés»",
        [plan.unidos, plan.actualizar.find((c) => c.identificacion === "90000020")],
        [[{ informe: "900000202", base: "90000020" }],
            { identificacion: "90000020", nombre: "Beto Prueba Dos", antes: { comite: "León Cortés", categoria: "U-16 INDIVIDUAL", estado: "REGISTRADO" }, comite_2027: "León Cortés", categoria_2027: "U-16 INDIVIDUAL", estado_2027: "APROBADO ICODER" }]);
    igual("Dani (jugó 2025, no estaba inscrito en 2027) se inscribe: cambia, no es nuevo; el comité como está en la base",
        plan.actualizar.find((c) => c.identificacion === "900000204"),
        { identificacion: "900000204", nombre: "Dani Prueba Cuatro", antes: { comite: null, categoria: null, estado: null }, comite_2027: "Naranjo", categoria_2027: "U-16 POR EQUIPOS", estado_2027: "REGISTRADO" });
    igual("Eli es nuevo, con el nombre en letra normal",
        plan.nuevos, [{ identificacion: "900000205", nombre: "Eli Prueba Cinco", nacimiento: "2009-09-09", comite_2027: "Naranjo", categoria_2027: "U-20 INDIVIDUAL", estado_2027: "REGISTRADO" }]);
    igual("Caro ya no sale en el informe: se le quita la inscripción de 2027", [plan.quitar, plan.sinQuitar], [[{ identificacion: "900000203", nombre: "Caro Prueba Tres", comite: "Naranjo" }], 0]);

    const muchos = Array.from({ length: 10 }, (_, i) => ({ identificacion: "9100000" + i, nombre: "Persona " + i, nacimiento: "2010-01-01", comite_2027: "Escazú", categoria_2027: "U-20 INDIVIDUAL", estado_2027: "REGISTRADO" }));
    const aMedias = m.planear({ informe: [{ ced: "91000000", comite: "Escazú", categoria: "U-20 INDIVIDUAL", nombre: "PERSONA 0", nacimiento: "2010-01-01", estado: "REGISTRADO" }], base: muchos, comitesConocidos: ["Escazú"] });
    // El caso real del 26/11: cédula con un cero de más Y el nacimiento corrido un día.
    const corrida = m.planear({
        informe: [{ ced: "9000000600", comite: "Naranjo", categoria: "U-20 INDIVIDUAL", nombre: "FELI PRUEBA SEIS", nacimiento: "2010-02-25", estado: "REGISTRADO" }],
        base: [{ identificacion: "900000060", nombre: "Feli Prueba Seis", nacimiento: "2010-02-26", comite_2027: "Naranjo", categoria_2027: "U-20 INDIVIDUAL", estado_2027: "REGISTRADO" }],
        comitesConocidos: ["Naranjo"] });
    igual("cédula distinta y nacimiento corrido un día: es la misma persona, ni nueva ni quitada",
        [corrida.unidos, corrida.nuevos.length, corrida.quitar.length, corrida.actualizar.length], [[{ informe: "9000000600", base: "900000060" }], 0, 0, 0]);
    const lejos = m.planear({
        informe: [{ ced: "9000000700", comite: "Naranjo", categoria: "U-20 INDIVIDUAL", nombre: "GABI PRUEBA SIETE", nacimiento: "2010-06-01", estado: "REGISTRADO" }],
        base: [{ identificacion: "900000070", nombre: "Gabi Prueba Siete", nacimiento: "2010-02-01", comite_2027: null, categoria_2027: null, estado_2027: null }],
        comitesConocidos: ["Naranjo"] });
    igual("mismo nombre pero nacida meses después: es otra persona (nueva)", [lejos.unidos.length, lejos.nuevos.length], [0, 1]);
    const dos = m.planear({
        informe: [{ ced: "9000000800", comite: "Naranjo", categoria: "U-12 INDIVIDUAL", nombre: "HUGO PRUEBA OCHO", nacimiento: "2016-05-02", estado: "REGISTRADO" }],
        base: [{ identificacion: "900000081", nombre: "Hugo Prueba Ocho", nacimiento: "2016-05-01", comite_2027: null }, { identificacion: "900000082", nombre: "Hugo Prueba Ocho", nacimiento: "2016-05-03", comite_2027: null }],
        comitesConocidos: ["Naranjo"] });
    igual("si dos personas de la base calzan (gemelos con el mismo nombre), no se adivina: entra como nuevo", [dos.unidos.length, dos.nuevos.length], [0, 1]);
    igual("si el informe trae menos del 80 % de los que había, no se quita a nadie y se cuenta a cuántos se habría quitado",
        [aMedias.quitar.length, aMedias.sinQuitar], [0, 9]);

    console.log("\n=== El aviso por correo ===");
    igual("una hora sin inscritos nuevos no escribe", m.aviso({ atletas: 34, nuevos: [], cambios: [], quitados: [], sin_quitar: 0 }, false), null);
    const a1 = m.aviso({ atletas: 36, nuevos: [{ nombre: "Eli Prueba Cinco", comite: "Naranjo", categoria: "U-20 INDIVIDUAL", elo: 1500 }], quitados: [{ nombre: "Caro Prueba Tres", comite: "Naranjo" }], sin_quitar: 0, cambios: [
        { nombre: "Ana Prueba Uno", antes: { comite: null, categoria: null, estado: null }, ahora: { comite: "Goicoechea", categoria: "U-20 POR EQUIPOS", estado: "REGISTRADO" } },
        { nombre: "Beto Prueba Dos", antes: { comite: "León Cortés", categoria: "U-16 INDIVIDUAL", estado: "REGISTRADO" }, ahora: { comite: "León Cortés", categoria: "U-16 INDIVIDUAL", estado: "APROBADO ICODER" } }] }, false);
    igual("el asunto dice cuántos inscritos nuevos hay y el total", a1.asunto, "Confirmados JDN 2027: 2 inscritos nuevos (36 atletas)");
    igual("el correo trae solo la lista de nuevos: quien ya estaba en la herramienta y quien es nuevo en ella; no los cambios de estado ni quien ya no sale",
        a1.secciones, [{ titulo: "Los inscritos nuevos", lineas: ["Ana Prueba Uno: Goicoechea · U-20 POR EQUIPOS · REGISTRADO", "Eli Prueba Cinco: Naranjo · U-20 INDIVIDUAL (nuevo en la herramienta, Elo nacional 1500)"] }]);
    igual("solo un cambio de estado o alguien que ya no sale: no escribe",
        m.aviso({ atletas: 36, nuevos: [], quitados: [{ nombre: "Caro Prueba Tres", comite: "Naranjo" }], sin_quitar: 0, cambios: [{ nombre: "Beto Prueba Dos", antes: { comite: "León Cortés" }, ahora: { comite: "León Cortés", estado: "APROBADO ICODER" } }] }, true), null);
    igual("un error escribe solo en la última revisión del día (5 p. m.), no cada hora",
        [m.aviso({ error: "El visor de reportes contestó 500" }, false), m.aviso({ error: "El visor de reportes contestó 500" }, true).asunto], [null, "⚠️ No se pudieron poner al día los confirmados JDN 2027"]);
    igual("un informe corto también, solo a las 5 p. m.",
        [m.aviso({ atletas: 5, nuevos: [], cambios: [], quitados: [], sin_quitar: 9 }, false), m.aviso({ atletas: 5, nuevos: [], cambios: [], quitados: [], sin_quitar: 9 }, true).asunto],
        [null, "Confirmados JDN 2027: revisar, el informe vino corto (5 atletas)"]);

    console.log("\n=== Reconocer a la persona en la lista nacional ===");
    igual("mismos apellidos y nombre, aunque la lista traiga un segundo nombre («Prueba Dos, Axel Jose» es «Axel Prueba Dos»)", m.esElMismo("Axel Prueba Dos", "Prueba Dos, Axel Jose"), true);
    igual("la inicial en la lista con otro nombre que coincide («Prueba Uno, A. Lucia» es «Ana Lucia Prueba Uno»)", m.esElMismo("Ana Lucia Prueba Uno", "Prueba Uno, A. Lucia"), true);
    igual("con una sola inicial y nada más que coincida, no", m.esElMismo("Ana Prueba Uno", "Prueba Uno, A."), false);
    igual("otro primer nombre con los mismos apellidos (un hermano), no", m.esElMismo("Bruno Prueba Uno", "Prueba Uno, Carlos"), false);
    igual("un apellido en otro lugar («Otro Prueba, Alvaro Josue» no es «Adrian Josue Prueba Tres»), no", m.esElMismo("Adrian Josue Prueba Tres", "Otro Prueba, Alvaro Josue"), false);
    igual("con un solo apellido, el «No» del ICODER no estorba", m.esElMismo("Lucas Prueba No", "Prueba, Lucas"), true);
    igual("sin las tildes ni mayúsculas", m.esElMismo("JOSÉ ÁNGEL PRUEBA CUATRO", "Prueba Cuatro, Jose Angel"), true);
    igual("si dos filas de la lista son la misma persona posible, no se elige ninguna",
        m.elegirFila("Axel Prueba Dos", [{ fideId: "1", nombre: "Prueba Dos, Axel" }, { fideId: "2", nombre: "Prueba Dos, Axel Jose" }]), null);
    igual("si una sola cumple, esa", m.elegirFila("Axel Prueba Dos", [{ fideId: "1", nombre: "Prueba Dos, Axel" }, { fideId: "2", nombre: "Prueba Dos, Bruno" }]).fideId, "1");
    igual("un código de más de 8 cifras es una cédula, no un código FIDE", [m.esCodigoFide("6580548"), m.esCodigoFide("121760165"), m.esCodigoFide("")], [true, false, false]);

    console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
    process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */

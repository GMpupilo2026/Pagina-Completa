/* Quiénes pueden venir al torneo de cierre de Campeones Colegiales 2026
   (campeones-cierre.html): todos los inscritos al proyecto, también los que
   se dieron de baja.

   Sale de «Información Total.xlsx» del Drive del proyecto (100 estudiantes, al
   23/11/2026). De ahí se copió SOLO nombre, apellidos, Dirección Regional y
   colegio: la hoja trae también correos, cédulas, usuarios y contraseñas de la
   plataforma, y esta lista va en una página pública. Nada de eso se agrega acá.

   Lo que se corrigió al copiar (el estudiante lo puede cambiar en el
   formulario igual):
   - Las DR con su nombre del MEP («SJ Central» → «San José Central»,
     «Guapiles» → «Guápiles», «Grande de Terraba» → «Grande de Térraba»).
   - Mayúsculas de nombres y apellidos («solano» → «Solano»).
   - Colegios que la hoja traía mal: el de Fabio Leitón traía su nombre
     pegado, el de Isaac Sequeira traía sus apellidos y el de Jean Jarrín
     decía «(no registrada)»: los dos últimos quedan en blanco para que lo
     escriban; «LEBCBA» se escribió entero. */
(function () {
    "use strict";
    // [nombre, apellido 1, apellido 2, DR, colegio]
    const FILAS = [
        ["José", "Arroyo", "Orias", "Nicoya", "CTP de Hojancha"],
        ["Josué", "Solano", "Chaves", "Cartago", "Liceo de Paraíso"],
        ["Josimar", "Sánchez", "Reyes", "Guápiles", "Colegio Liceo de Pocora"],
        ["Fabio", "Leitón", "Méndez", "Pérez Zeledón", "CTP Pejibaye"],
        ["Carlos", "Vargas", "García", "Alajuela", "Instituto Superior Julio Acosta García"],
        ["Kiara", "Gutiérrez", "Porras", "San José Central", "Liceo Edgar Cervantes Villalta"],
        ["Kendric", "Zapata", "Carrillo", "Aguirre", "Colegio Técnico Profesional de Quepos"],
        ["Jared", "Pérez", "Mora", "Nicoya", "Liceo de Nicoya"],
        ["Saray", "Valerio", "Gutiérrez", "Turrialba", "Liceo Santa Teresita"],
        ["Ismael", "Salinas", "Villalobos", "San José Central", "Colegio Nuestra Señora de los Desamparados"],
        ["Héctor", "Arroyo", "Moya", "Puntarenas", "Liceo José Martí"],
        ["Winston", "Méndez", "Córdoba", "Aguirre", "Colegio Técnico Profesional de Quepos"],
        ["Kimberly", "Marín", "Jiménez", "Puntarenas", "Jorge Volio Jiménez"],
        ["Ana", "Bustos", "Aguilera", "San José Central", "Colegio Técnico Profesional del Este"],
        ["Leiner", "Steller", "Gordon", "Guápiles", "Liceo de Pocora"],
        ["Cristofer", "Fallas", "Muñoz", "San Carlos", "Liceo Académico San Carlos"],
        ["Sebastián", "Pérez", "Arias", "Nicoya", "Colegio Técnico Profesional de Hojancha"],
        ["Katerine", "Monge", "Sánchez", "Alajuela", "Instituto Superior Julio Acosta García"],
        ["Luis", "Gutiérrez", "Ellis", "Turrialba", "Omar Salazar Obando"],
        ["Juan", "Carrillo", "Castro", "Nicoya", "CTP de Hojancha"],
        ["Derek", "Brenes", "Bolaños", "Pérez Zeledón", "Colegio Jorge Volio Jiménez"],
        ["Raquel", "Rivera", "Vargas", "Los Santos", "Liceo Académico San Carlos"],
        ["Diego", "Quesada", "González", "Puriscal", "Colegio de Tabarcia"],
        ["Alejandro", "Navas", "Naranjo", "Coto", "Colegio Técnico Profesional Agropecuario de Sabalito"],
        ["Karel", "Alvarado", "Jiménez", "Sulá", "Colegio Indígena Shiroles"],
        ["Cristopher", "Campos", "Lazo", "San José Central", "Liceo San José de Alajuela"],
        ["Keylor", "Monge", "Bermúdez", "Coto", "Colegio Académico Jorge Volio Jiménez"],
        ["Lily", "Cantarero", "Fuentes", "San José Oeste", "International Royal School"],
        ["Karen", "Hurtado", "Rojas", "Grande de Térraba", "Liceo Rural Yeri"],
        ["Fariany", "Figueroa", "Rojas", "Grande de Térraba", "Liceo Rural Yeri"],
        ["Cristofer", "Barrantes", "Rojas", "Alajuela", "Liceo de la Amistad"],
        ["Raúl", "Murillo", "Picado", "Los Santos", "Liceo de Tarrazú"],
        ["Leonela", "Baltodano", "Angulo", "Liberia", "CTP Barrio Irvin"],
        ["Dylan", "Mata", "Mena", "Heredia", "Colegio Técnico Profesional del Este"],
        ["Amy", "Villarreal", "Chavarría", "Liberia", "Colegio Técnico Profesional Barrio Irvin"],
        ["Alex", "Rosales", "García", "Liberia", "Instituto de Guanacaste"],
        ["Emmanuel", "Santamaría", "Hernández", "Heredia", "Colegio Técnico Profesional de Santo Domingo"],
        ["Lucas", "Morún", "Moreira", "Puntarenas", "CTP Santa Elena"],
        ["Santiago", "Solano", "Méndez", "San José Norte", "Liceo Anastasio Alfaro"],
        ["Sussy", "Acuña", "Badilla", "Pérez Zeledón", "Liceo Fernando Volio Jiménez"],
        ["Gabriel", "Rivas", "Cerdas", "Puriscal", "Liceo Académico de Puriscal"],
        ["Yulisa", "Castro", "Barrantes", "Pérez Zeledón", "Escuela y Colegio del Valle"],
        ["Joseph", "Díaz", "Navarro", "Turrialba", "Omar Salazar Obando"],
        ["Isaac", "Arguedas", "Matamoros", "Pérez Zeledón", "Liceo Sinaí"],
        ["Sergio", "Solano", "Valerio", "Turrialba", "Liceo Santa Teresita"],
        ["Marco", "Álvarez", "Segura", "San Carlos", "Liceo Experimental Bilingüe Claudio Bonilla Arcón"],
        ["Samuel", "García", "Cordero", "Turrialba", "Liceo Santa Teresita"],
        ["Josué", "Turcios", "Flores", "Heredia", "CTP de Santo Domingo"],
        ["María", "Guerra", "Abrego", "Los Santos", "Liceo de Tarrazú"],
        ["Ezequiel", "Ureña", "Monge", "Los Santos", "Liceo de Tarrazú"],
        ["María", "Salazar", "Quirós", "Desamparados", "Liceo Monseñor Rubén Odio Herrera"],
        ["Ángel", "Cascante", "Araya", "Turrialba", "Liceo Santa Teresita"],
        ["Zayan", "Van", "Roy", "Pérez Zeledón", "Escuela y Colegio El Valle"],
        ["Sara", "Ferreto", "Sandí", "Pérez Zeledón", "Colegio Técnico Profesional San Isidro"],
        ["Javier", "Pérez", "Chaves", "Nicoya", "CTP de Hojancha"],
        ["Josué", "Barrantes", "Agüero", "Coto", "CTPA de Sabalito"],
        ["Mathias", "Zúñiga", "Sáenz", "Heredia", "CTP del Este"],
        ["Matías", "Arosemena", "Acuña", "San José Central", "Colegio Técnico Profesional de Granadilla"],
        ["Sofía", "Arias", "Salazar", "Occidente", "SEP International School"],
        ["Clever", "Samuels", "Bogantes", "Coto", "Jorge Volio Jiménez"],
        ["Sebastián", "Ulate", "Morales", "Occidente", "SEP International School"],
        ["Colette", "Oses", "Luna", "Alajuela", "CTPR San Carlos"],
        ["Joseph", "Maccourtney", "Bonilla", "San José Oeste", "International Royal School"],
        ["Alessandro", "Loaiza", "Peña", "Cartago", "Liceo de Paraíso"],
        ["Isaac", "Zeledón", "Chong", "Puntarenas", "CTP Sabalito"],
        ["Mathias", "Flores", "Elizondo", "Desamparados", "CTP Braulio Odio Herrera"],
        ["John", "Vargas", "Rodríguez", "San Carlos", "Liceo de la Amistad"],
        ["Alana", "Castro", "Campos", "San José Norte", "Liceo Anastasio Alfaro"],
        ["Víctor", "Arauz", "Morales", "Puriscal", "Liceo de Puriscal"],
        ["David", "Aguirre", "Moya", "Pérez Zeledón", "CTP San Isidro"],
        ["Isaac", "Sequeira", "Sánchez", "Desamparados", ""],
        ["Alex", "Duarte", "Reyes", "San Carlos", "Liceo Experimental Bilingüe Claudio Bonilla Arcón"],
        ["Efraín", "Muñoz", "Calderón", "San José Central", "Escuela Liceo María Auxiliadora"],
        ["Emmanuel", "Solano", "Zúñiga", "San Carlos", "Liceo Experimental Bilingüe Claudio Bonilla Arcón"],
        ["Jean", "Jarrín", "Carranza", "Alajuela", ""],
        ["Javier", "Chinchilla", "Solís", "Pérez Zeledón", "Liceo Sinaí"],
        ["Moisés", "Romero", "Cerdas", "Turrialba", "Colegio Técnico Profesional La Suiza"],
        ["Shane", "Sequeira", "Solís", "Pérez Zeledón", "Liceo Sinaí"],
        ["Emanuel", "Álvarez", "Ramírez", "Alajuela", "Liceo Pacto del Jocote"],
        ["Isaac", "Sotela", "Godínez", "Aguirre", "CTP Quepos"],
        ["Cristopher", "Álvarez", "González", "Puriscal", "Liceo de Puriscal"],
        ["Joan", "Varela", "Rodríguez", "Occidente", "Liceo Experimental Bilingüe San Isidro"],
        ["José", "Salas", "Rojas", "Pérez Zeledón", "Liceo Sinaí"],
        ["Mattew", "Serrano", "Espinoza", "Occidente", "Liceo Experimental Bilingüe de Grecia"],
        ["Violeth", "Erf", "Vargas", "Pérez Zeledón", "Colegio Técnico Profesional San Isidro"],
        ["Adrián", "Badilla", "Júnez", "Liberia", "Instituto de Guanacaste"],
        ["Ian", "Masís", "Vindas", "Nicoya", "Liceo de Nicoya"],
        ["Karina", "Martínez", "Morales", "Pérez Zeledón", "Colegio Técnico Profesional de Pejibaye"],
        ["Mattías", "Rodríguez", "González", "Puntarenas", "Colegio Técnico Profesional de Santa Elena"],
        ["Samuel", "Gutiérrez", "Solano", "Desamparados", "Liceo Monseñor Rubén Odio Herrera"],
        ["Santiago", "Rosales", "Mata", "Heredia", "CTP del Este de San Miguel de Santo Domingo de Heredia"],
        ["Andrew", "Pérez", "Franco", "Puntarenas", "Benemérito Liceo José Martí"],
        ["Daniel", "Campos", "Morales", "Desamparados", "Liceo de Higuito"],
        ["Elizabeth", "Badilla", "Mena", "Pérez Zeledón", "Liceo Fernando Volio Jiménez"],
        ["Ariana", "Vargas", "Chavarría", "Coto", "Colegio Técnico Profesional de Sabalito"],
        ["Jeremy", "Chavarría", "Coro", "Aguirre", "Colegio Técnico Profesional de Quepos"],
        ["Víctor", "Colina", "Calderón", "Cartago", "Colegio Técnico Profesional de Granadilla"],
        ["Gabriel", "Cambronero", "Vega", "Cartago", "Liceo de Paraíso"],
        ["Jorge", "Quirós", "Castillo", "Nicoya", "Colegio Técnico Profesional de Hojancha"],
        ["Yasir", "Arias", "Pérez", "Guápiles", "Liceo de Pocora"],
    ];

    // Las 27 Direcciones Regionales de Educación del MEP, para quien no está
    // en la lista o quiere corregir la suya.
    const DIRECCIONES_REGIONALES = [
        "Aguirre", "Alajuela", "Cañas", "Cartago", "Coto", "Desamparados",
        "Grande de Térraba", "Guápiles", "Heredia", "Liberia", "Limón",
        "Los Santos", "Nicoya", "Occidente", "Peninsular", "Pérez Zeledón",
        "Puntarenas", "Puriscal", "San Carlos", "San José Central",
        "San José Norte", "San José Oeste", "Santa Cruz", "Sarapiquí", "Sulá",
        "Turrialba", "Zona Norte-Norte",
    ];

    const ESTUDIANTES = FILAS.map(([nombre, ap1, ap2, dr, colegio]) => ({
        nombre: [nombre, ap1, ap2].filter(Boolean).join(" "),
        dr, colegio,
    })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));

    window.CampeonesCierreLista = { ESTUDIANTES, DIRECCIONES_REGIONALES };
})();

/*! rev bfb5bbb0d2d82f9f */

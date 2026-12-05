/* Ajedrez Integral — las condiciones del hospedaje del Metropolitano 2026.
 *
 * Quien se queda en el hospedaje del Estadio Nacional usa instalaciones
 * públicas, con condiciones estrictas: la puerta se cierra a las 10:30 p.m.
 * y nadie entra ni sale después, silencio, nada de caminar alrededor del
 * estadio ni entrar a la cancha, y se da solo el espacio y la cama (sin ropa
 * de cama ni cortinas). A los invitados especiales (GM, IM y WGM) la
 * organización les da la ropa de cama; todo lo demás les aplica igual.
 *
 * Una sola copia del texto, en español, inglés y francés: la usan la
 * inscripción (donde se aceptan, y la base lo exige y guarda VERSION) y la
 * página del torneo (la ficha «Hospedaje en el Estadio Nacional», para
 * leerlas antes de decidir). Cambiar una condición sube VERSION.
 *
 * Ver «Las condiciones del hospedaje» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetropolitanoHospedaje = (function () {
  "use strict";
  const VERSION = "metropolitano-2026-hospedaje-v2";   // v2 (27/11): el gafete visible y nada en las ventanas, del oficio del INS Estadio.
  // El 5/12 la lista pasó a la redacción oficial de la organización (las mismas 14 condiciones, otras palabras): no sube.

  const TX = {
    es: {
      titulo: "Hospedaje en el Estadio Nacional",
      ficha: "Las condiciones para quedarse en el hospedaje del Estadio: la puerta se cierra a las 10:30 p.m., silencio y cada persona trae su propia ropa de cama.",
      fichaAccion: "Leer las condiciones →",
      cerrar: "Cerrar",
      intro: "El hospedaje está dentro del Estadio Nacional, que es una instalación pública: hay que cuidarla. Al aceptar el hospedaje, cada participante y su responsable se comprometen a cumplir las siguientes disposiciones:",
      reglas: [
        ["Horario de ingreso y salida:", "La puerta se cerrará a las 10:30 p. m. Después de esa hora no se permitirá entrar ni salir de las instalaciones, sin excepciones. Quien llegue tarde perderá el derecho a ingresar y a hospedarse esa noche."],
        ["Silencio y respeto:", "Se deberá mantener un ambiente de respeto y evitar el ruido en todo momento, especialmente durante la noche, para que los jugadores descansen antes de sus rondas."],
        ["Uso de las instalaciones:", "No se permite deambular por las demás áreas del estadio. Únicamente podrán utilizarse las zonas de hospedaje y la sala de juego, y deberán respetarse todas las áreas de acceso restringido."],
        ["Áreas deportivas:", "Está prohibido ingresar a la cancha y a las graderías."],
        ["Prohibiciones:", "No se permite fumar, vapear, consumir bebidas alcohólicas ni consumir drogas en ninguna parte del estadio."],
        ["Dormitorios:", "Está prohibido cocinar o utilizar aparatos que generen calor, como cocinas, planchas o calentadores. Tampoco se permite pegar, fijar o colgar objetos en las paredes."],
        ["Limpieza y daños:", "Cada persona deberá mantener el orden y depositar la basura en los basureros. Cualquier daño a las instalaciones o a sus bienes deberá pagarlo quien lo cause."],
        ["Personas autorizadas:", "Únicamente podrán hospedarse las personas inscritas y autorizadas para ello. No se permiten visitas en los dormitorios ni el ingreso de mascotas."],
        ["Identificación:", "El gafete deberá portarse de manera visible en todo momento dentro del área de hospedaje, por disposición del INS Estadio."],
        ["Ventanas y zonas comunes:", "No se permite colocar ropa, toallas, cobijas u otros objetos en las ventanas, ni dejar pertenencias personales en las áreas comunes."],
        ["Responsabilidad sobre menores:", "Los menores de edad deberán permanecer siempre bajo la supervisión de su responsable o del delegado de su equipo, quienes responderán por ellos."],
        ["Pertenencias personales:", "Cada participante será responsable de sus objetos personales. La organización no se hace responsable por pérdidas ni robos."],
        ["Cumplimiento de instrucciones:", "Todos deberán acatar las indicaciones de la organización y del personal de seguridad del estadio."],
        ["Incumplimiento:", "El incumplimiento de cualquiera de estas disposiciones podrá ocasionar la pérdida del derecho al hospedaje, sin devolución del monto pagado. Asimismo, la organización se reserva el derecho de informar la situación a la delegación correspondiente."],
      ],
      ropaTitulo: "Debes traer tu propia ropa de cama",
      ropa: "La organización da solo el espacio para dormir y la cama. No da sábanas, almohada, cobija, toalla ni cortinas. Cada persona debe traer sábanas, almohada, cobija o saco de dormir, toalla y sus artículos de aseo. Un antifaz ayuda a dormir.",
      ropaTitulado: "Esto vale para todas las personas, también para los invitados especiales (GM, IM y WGM): la organización les da el hospedaje y la alimentación, pero no la ropa de cama. Ellos también deben traer la suya.",
      cierre: "Al pedir el hospedaje se aceptan estas condiciones: después no se podrá decir que no se sabían.",
      acepto: "Leí y acepto las condiciones del hospedaje en el Estadio Nacional: la puerta se cierra a las 10:30 p.m. y después no se entra ni se sale. La organización da solo el espacio y la cama: cada persona trae sus sábanas, almohada, cobija y toalla.",
      aceptoTitulado: "Leí y acepto las condiciones del hospedaje en el Estadio Nacional: la puerta se cierra a las 10:30 p.m. y después no se entra ni se sale. La organización da solo el espacio y la cama: cada persona trae sus sábanas, almohada, cobija y toalla.",
    },
    en: {
      titulo: "Lodging at the Estadio Nacional",
      ficha: "The conditions for staying at the Stadium lodging: the door closes at 10:30 p.m., quiet, and everyone brings their own bedding.",
      fichaAccion: "Read the conditions →",
      cerrar: "Close",
      intro: "The lodging is inside the Estadio Nacional, a public facility that we must take care of. By accepting the lodging, each participant and their guardian agree to comply with the following rules:",
      reglas: [
        ["Entry and exit hours:", "The door closes at 10:30 p.m. After that time nobody may enter or leave the facilities, with no exceptions. Anyone who arrives late loses the right to enter and stay that night."],
        ["Quiet and respect:", "A respectful atmosphere must be kept and noise avoided at all times, especially at night, so that players can rest before their rounds."],
        ["Use of the facilities:", "Wandering around the other areas of the stadium is not allowed. Only the lodging areas and the playing hall may be used, and all restricted areas must be respected."],
        ["Sports areas:", "Entering the pitch and the stands is forbidden."],
        ["Prohibitions:", "Smoking, vaping, drinking alcohol and using drugs are not allowed anywhere in the stadium."],
        ["Bedrooms:", "Cooking or using heat-producing appliances, such as stoves, irons or heaters, is forbidden. Sticking, fixing or hanging objects on the walls is not allowed either."],
        ["Cleanliness and damage:", "Everyone must keep things tidy and put rubbish in the bins. Any damage to the facilities or their property must be paid for by whoever causes it."],
        ["Authorised people:", "Only registered and authorised people may stay. No visitors in the bedrooms and no pets."],
        ["Identification:", "The badge must be worn visibly at all times inside the lodging area, as required by the INS Estadio."],
        ["Windows and common areas:", "Clothes, towels, blankets or other objects may not be placed on the windows, and personal belongings may not be left in the common areas."],
        ["Responsibility for minors:", "Minors must always remain under the supervision of their guardian or of their team's delegate, who are responsible for them."],
        ["Personal belongings:", "Each participant is responsible for their personal belongings. The organisers are not liable for losses or theft."],
        ["Following instructions:", "Everyone must follow the instructions of the organisers and of the stadium security staff."],
        ["Non-compliance:", "Breaking any of these rules may lead to the loss of the right to lodging, with no refund of the amount paid. The organisers also reserve the right to report the situation to the delegation concerned."],
      ],
      ropaTitulo: "You must bring your own bedding",
      ropa: "The organisers provide only the space to sleep and the bed. They do not provide sheets, pillows, blankets, towels or curtains. Each person must bring sheets, a pillow, a blanket or sleeping bag, a towel and their toiletries. An eye mask helps you sleep.",
      ropaTitulado: "This applies to everyone, including special guests (GM, IM and WGM): the organisers provide their lodging and meals, but not their bedding. They must also bring their own.",
      cierre: "Asking for lodging means accepting these conditions: nobody can say afterwards that they did not know them.",
      acepto: "I have read and accept the conditions of the lodging at the Estadio Nacional: the door closes at 10:30 p.m. and nobody enters or leaves after that. The organisers provide only the space and the bed: each person brings their own sheets, pillow, blanket and towel.",
      aceptoTitulado: "I have read and accept the conditions of the lodging at the Estadio Nacional: the door closes at 10:30 p.m. and nobody enters or leaves after that. The organisers provide only the space and the bed: each person brings their own sheets, pillow, blanket and towel.",
    },
    fr: {
      titulo: "Hébergement au Stade national",
      ficha: "Les conditions pour loger au Stade : la porte ferme à 22 h 30, le silence, et chaque personne apporte son propre linge de lit.",
      fichaAccion: "Lire les conditions →",
      cerrar: "Fermer",
      intro: "L’hébergement se trouve à l’intérieur du Stade national, une installation publique dont il faut prendre soin. En acceptant l’hébergement, chaque participant et son responsable s’engagent à respecter les dispositions suivantes :",
      reglas: [
        ["Horaires d’entrée et de sortie :", "La porte ferme à 22 h 30. Après cette heure, il ne sera plus permis d’entrer ni de sortir, sans exception. Qui arrive en retard perd le droit d’entrer et d’être hébergé cette nuit-là."],
        ["Silence et respect :", "Il faut maintenir une ambiance respectueuse et éviter le bruit à tout moment, surtout la nuit, pour que les joueurs se reposent avant leurs rondes."],
        ["Utilisation des installations :", "Il est interdit de circuler dans les autres zones du stade. Seuls les espaces d’hébergement et la salle de jeu peuvent être utilisés, et toutes les zones à accès restreint doivent être respectées."],
        ["Zones sportives :", "Il est interdit d’entrer sur la pelouse et dans les tribunes."],
        ["Interdictions :", "Il est interdit de fumer, de vapoter, de boire de l’alcool et de consommer des drogues dans tout le stade."],
        ["Dortoirs :", "Il est interdit de cuisiner ou d’utiliser des appareils qui produisent de la chaleur, comme des réchauds, des fers à repasser ou des radiateurs. Il est également interdit de coller, fixer ou accrocher des objets aux murs."],
        ["Propreté et dégâts :", "Chaque personne doit garder l’ordre et jeter les déchets dans les poubelles. Tout dégât causé aux installations ou à leurs biens doit être payé par la personne qui l’a causé."],
        ["Personnes autorisées :", "Seules les personnes inscrites et autorisées peuvent être hébergées. Pas de visites dans les dortoirs ni d’animaux."],
        ["Identification :", "Le badge doit être porté de façon visible en permanence dans la zone d’hébergement, à la demande de l’INS Estadio."],
        ["Fenêtres et espaces communs :", "Il est interdit de mettre des vêtements, serviettes, couvertures ou autres objets aux fenêtres, ou de laisser des affaires personnelles dans les espaces communs."],
        ["Responsabilité envers les mineurs :", "Les mineurs doivent toujours rester sous la surveillance de leur responsable ou du délégué de leur équipe, qui répondent d’eux."],
        ["Affaires personnelles :", "Chaque participant est responsable de ses affaires personnelles. L’organisation ne répond pas des pertes ni des vols."],
        ["Respect des consignes :", "Tous doivent suivre les indications de l’organisation et du personnel de sécurité du stade."],
        ["Non-respect :", "Le non-respect de l’une de ces dispositions peut entraîner la perte du droit à l’hébergement, sans remboursement du montant payé. L’organisation se réserve aussi le droit d’en informer la délégation concernée."],
      ],
      ropaTitulo: "Vous devez apporter votre propre linge de lit",
      ropa: "L’organisation fournit uniquement l’espace pour dormir et le lit. Elle ne fournit ni draps, ni oreiller, ni couverture, ni serviette, ni rideaux. Chaque personne doit apporter draps, oreiller, couverture ou sac de couchage, serviette et affaires de toilette. Un masque de nuit aide à dormir.",
      ropaTitulado: "Cela vaut pour tout le monde, y compris les invités spéciaux (GM, IM et WGM) : l’organisation leur fournit l’hébergement et les repas, mais pas le linge de lit. Eux aussi doivent apporter le leur.",
      cierre: "Demander l’hébergement, c’est accepter ces conditions : personne ne pourra dire ensuite qu’il ne les connaissait pas.",
      acepto: "J’ai lu et j’accepte les conditions de l’hébergement au Stade national : la porte ferme à 22 h 30 et personne n’entre ni ne sort ensuite. L’organisation fournit uniquement l’espace et le lit : chaque personne apporte ses draps, son oreiller, sa couverture et sa serviette.",
      aceptoTitulado: "J’ai lu et j’accepte les conditions de l’hébergement au Stade national : la porte ferme à 22 h 30 et personne n’entre ni ne sort ensuite. L’organisation fournit uniquement l’espace et le lit : chaque personne apporte ses draps, son oreiller, sa couverture et sa serviette.",
    },
  };

  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }

  // Las condiciones en `caja`: la intro, la lista, qué traer y el cierre.
  // `titulado`: la ropa de cama tampoco se la da la organización; se le recuerda.
  function pintar(caja, idioma, opciones) {
    const T = TX[idioma] || TX.es;
    const titulado = !!(opciones && opciones.titulado);
    caja.textContent = "";
    caja.append(el("p", "", T.intro));
    const ol = el("ol", "list-decimal pl-5 space-y-1.5 mt-3");
    for (const [fuerte, resto] of T.reglas) {
      const li = el("li"); li.append(el("strong", "", fuerte), " " + resto); ol.append(li);
    }
    caja.append(ol);
    caja.append(el("p", "font-semibold mt-3", T.ropaTitulo));
    caja.append(el("p", "", T.ropa));
    if (titulado || !(opciones && opciones.soloUno)) caja.append(el("p", "text-sm mt-1", T.ropaTitulado));
    caja.append(el("p", "font-semibold mt-3", T.cierre));
  }

  // La ficha de «Todo el torneo» y su ventanita, en la página del torneo.
  function pintarPagina(idioma, cajaFicha) {
    const T = TX[idioma] || TX.es;
    let d = document.getElementById("hospedaje");
    if (!d) {
      d = el("dialog", "metro-ventana"); d.id = "hospedaje"; d.setAttribute("aria-labelledby", "hospedaje-titulo"); d.setAttribute("data-no-traducir", "");
      const cab = el("div", "metro-ventana-cabeza"); const h2 = el("h2"); h2.id = "hospedaje-titulo";
      const b = el("button", "metro-boton"); b.type = "button"; b.dataset.cerrar = ""; b.id = "hospedaje-cerrar";
      cab.append(h2, b);
      const cu = el("div", "metro-ventana-cuerpo"); cu.id = "hospedaje-condiciones";
      d.append(cab, cu);
      document.querySelector("main").append(d);
    }
    document.getElementById("hospedaje-titulo").textContent = "🛏️ " + T.titulo;
    document.getElementById("hospedaje-cerrar").textContent = T.cerrar;
    pintar(document.getElementById("hospedaje-condiciones"), idioma);
    if (cajaFicha) {
      cajaFicha.textContent = "";
      const a = el("a", "metro-ficha"); a.href = "#hospedaje"; a.dataset.tono = "2";
      const e = el("span", "metro-ficha-emoji", "🛏️"); e.setAttribute("aria-hidden", "true");
      a.append(e, el("span", "metro-ficha-titulo", T.titulo), el("span", "metro-ficha-texto", T.ficha), el("span", "metro-ficha-accion", T.fichaAccion));
      cajaFicha.append(a);
    }
  }

  return { VERSION, TX, pintar, pintarPagina };
})();

/*! rev bfb5bbb0d2d82f9f */

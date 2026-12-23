/* «¿Te ayudo?»: el profe Oscar en la página del Metropolitano 2026.
 * Un botón con su cara abajo a la derecha; al tocarlo, lo que más se pregunta
 * del torneo, y cada respuesta lleva a su lugar de la página. El botón y el
 * panel son los de js/profe-ayuda.js (armar); aquí van solo las preguntas, en
 * los tres idiomas de la página.
 *
 * - Lo que cambia con los días no se escribe aquí: la próxima ronda y el plazo
 *   de inscripción se leen de lo que la página ya pintó (#hoy-principal y
 *   #plazo) al abrir la respuesta. Con la inscripción cerrada, esa pregunta
 *   ya no sale.
 * - Respuestas fijas, sacadas de las bases y de esta página: sin inteligencia
 *   artificial.
 * - Siempre el profe Oscar (rutaDe), también para quien es de una academia con
 *   su propio profe: es la página de un torneo.
 *
 * Ver «El orden de la página y el profe Oscar» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const MAPA = "https://www.google.com/maps/search/?api=1&query=Estadio+Nacional+de+Costa+Rica+La+Sabana";
  const dice = (id) => { const e = document.getElementById(id); return e ? e.textContent.trim() : ""; };
  const T = {
    es: {
      textos: { globo: "¿Te ayudo?", etiqueta: "¿Te ayudo? El profe Oscar contesta lo que más se pregunta del torneo", titulo: "¡Hola! Soy el profe Oscar",
        intro: "Te ayudo a encontrar lo que buscas del Metropolitano. ¿Qué necesitas?", cerrar: "Cerrar", volver: "← Otras preguntas" },
      sigue: ["¿Qué sigue y a qué hora?", "Todas las horas son de Costa Rica.", "Ver el calendario"],
      mesa: ["¿Cuál es mi mesa y contra quién juego?", "Busca tu nombre en «Mi ronda y mi mesa»: ahí salen tu mesa, tu color y tu rival cuando se publica el emparejamiento de la ronda.", "Buscar mi mesa"],
      vivo: ["¿Dónde veo las partidas en vivo y los ejercicios?", "En «¡Se viene lo mejor!», debajo de la cuenta regresiva: las partidas en directo y los ejercicios de cada ronda. Se habilitan durante el torneo.", "Ir a verlo"],
      tarde: ["¿Qué pasa si llego tarde?", "El tiempo de espera es de 30 minutos en los clásicos y de 3 minutos en el blitz. Quien llega al tablero después pierde la partida, salvo que el árbitro decida otra cosa.", "Ver el reglamento"],
      descanso: ["¿Puedo no jugar una ronda?", "Sí: pide un descanso, que suma 0 puntos, hasta 1 hora antes de la ronda y si el emparejamiento todavía no ha salido. Cuenta solo cuando lo confirmas desde el correo. El blitz no tiene descansos.", "Pedir un descanso"],
      inscribir: ["¿Todavía me puedo inscribir?", "El comprobante del pago se sube en la misma inscripción.", "Ir a la inscripción"],
      comida: ["¿Dónde como durante el torneo?", "El menú del 26 al 30 de diciembre lo ofrece Angie: se le pide y se le paga directamente a ella.", "Ver el menú"],
      dormir: ["¿Cómo es el hospedaje en el Estadio?", "La puerta se cierra a las 10:30 p. m. y cada persona trae su propia ropa de cama. Lee todas las condiciones antes de llegar.", "Leer las condiciones"],
      llegar: ["¿Dónde es el torneo?", "En el Estadio Nacional de Costa Rica, Parque Metropolitano La Sabana, San José.", "Abrir el mapa (otra pestaña)"],
      otra: ["Tengo otra pregunta", "Mira las preguntas frecuentes, más abajo. Si no está ahí, escribe a metropolitano@fcacostarica.com.", "Ver las preguntas frecuentes"],
    },
    en: {
      textos: { globo: "Need help?", etiqueta: "Need help? Coach Oscar answers the most common questions about the tournament", titulo: "Hi! I’m Coach Oscar",
        intro: "I’ll help you find what you need about the Metropolitano. What are you looking for?", cerrar: "Close", volver: "← Other questions" },
      sigue: ["What’s next, and at what time?", "All times are Costa Rica time.", "See the schedule"],
      mesa: ["Which is my board and who do I play?", "Search for your name in “My round and my board”: it shows your board, your colour and your opponent once the pairings of the round are published.", "Find my board"],
      vivo: ["Where can I see the live games and the puzzles?", "In “The best is yet to come!”, below the countdown: the live games and the puzzles of each round. They open during the tournament.", "Take me there"],
      tarde: ["What if I arrive late?", "The waiting time is 30 minutes in the classical events and 3 minutes in the blitz. Anyone who arrives at the board later loses the game, unless the arbiter decides otherwise.", "See the rules"],
      descanso: ["Can I skip a round?", "Yes: request a bye, worth 0 points, up to 1 hour before the round and as long as its pairings are not out yet. It only counts once you confirm it from the email. There are no byes in the blitz.", "Request a bye"],
      inscribir: ["Can I still register?", "You upload the payment receipt in the registration itself.", "Go to registration"],
      comida: ["Where can I eat during the tournament?", "The menu from 26 to 30 December is offered by Angie: you order and pay her directly.", "See the menu"],
      dormir: ["What is the Stadium lodging like?", "The door closes at 10:30 p.m. and everyone brings their own bedding. Read all the conditions before you arrive.", "Read the conditions"],
      llegar: ["Where is the tournament?", "At the National Stadium of Costa Rica, La Sabana Metropolitan Park, San José.", "Open the map (new tab)"],
      otra: ["I have another question", "Check the frequently asked questions further down. If it is not there, write to metropolitano@fcacostarica.com.", "See the FAQ"],
    },
    fr: {
      textos: { globo: "Besoin d’aide ?", etiqueta: "Besoin d’aide ? Le prof Oscar répond aux questions les plus fréquentes sur le tournoi", titulo: "Bonjour ! Je suis le prof Oscar",
        intro: "Je vous aide à trouver ce que vous cherchez sur le Metropolitano. De quoi avez-vous besoin ?", cerrar: "Fermer", volver: "← Autres questions" },
      sigue: ["Quelle est la suite, et à quelle heure ?", "Toutes les heures sont celles du Costa Rica.", "Voir le calendrier"],
      mesa: ["Quelle est ma table et contre qui je joue ?", "Cherchez votre nom dans « Ma ronde et ma table » : votre table, votre couleur et votre adversaire y apparaissent dès la publication des appariements.", "Trouver ma table"],
      vivo: ["Où voir les parties en direct et les exercices ?", "Dans « Le meilleur arrive ! », sous le compte à rebours : les parties en direct et les exercices de chaque ronde. Ils ouvrent pendant le tournoi.", "Y aller"],
      tarde: ["Que se passe-t-il si j’arrive en retard ?", "Le délai d’attente est de 30 minutes dans les tournois classiques et de 3 minutes au blitz. Qui arrive plus tard à l’échiquier perd la partie, sauf décision contraire de l’arbitre.", "Voir le règlement"],
      descanso: ["Puis-je ne pas jouer une ronde ?", "Oui : demandez une exemption, qui vaut 0 point, jusqu’à 1 heure avant la ronde et tant que ses appariements ne sont pas sortis. Elle ne compte qu’une fois confirmée depuis le courriel. Il n’y en a pas au blitz.", "Demander une exemption"],
      inscribir: ["Puis-je encore m’inscrire ?", "Le reçu du paiement s’envoie dans l’inscription elle-même.", "Aller à l’inscription"],
      comida: ["Où manger pendant le tournoi ?", "Le menu du 26 au 30 décembre est l’affaire d’Angie : on commande et on paie directement auprès d’elle.", "Voir le menu"],
      dormir: ["Comment est l’hébergement au Stade ?", "La porte ferme à 22 h 30 et chaque personne apporte son propre linge de lit. Lisez toutes les conditions avant d’arriver.", "Lire les conditions"],
      llegar: ["Où se joue le tournoi ?", "Au Stade national du Costa Rica, Parc métropolitain La Sabana, San José.", "Ouvrir la carte (autre onglet)"],
      otra: ["J’ai une autre question", "Consultez les questions fréquentes, plus bas. Si elle n’y est pas, écrivez à metropolitano@fcacostarica.com.", "Voir les questions fréquentes"],
    },
  };
  // [clave, icono, a dónde lleva, dibujo]
  const ORDEN = [
    ["sigue", "🗓️", "#calendario", "reloj-de-ajedrez"],
    ["mesa", "🎯", "#mi-ronda", "te-toca"],
    ["vivo", "📺", "#estelares", "que-jugadon"],
    ["tarde", "⏱️", "#reglamento", "tiempo"],
    ["descanso", "🛌", "metropolitano-descanso.html", "atencion"],
    ["inscribir", "📝", "inscripcion-metropolitano.html", "tu-puedes"],
    ["comida", "🍽️", "#alimentacion", "bien-hecho"],
    ["dormir", "🛏️", "#hospedaje", "silencio"],
    ["llegar", "📍", MAPA, "nos-vemos"],
    ["otra", "💬", "#preguntas", "arbitro"],
  ];
  const DE_LA_PAGINA = { sigue: "hoy-principal", inscribir: "plazo" };

  function pintar(idioma) {
    const A = window.AvatarProfeOscar;
    if (!A || !window.ProfeAyuda) return;
    const L = T[idioma] || T.es;
    const abierta = window.MetropolitanoReglas.abierto(window.HoraCR.hoy()).blitz;
    const preguntas = {};
    ORDEN.forEach(([k, icono, href, pose]) => {
      if (k === "inscribir" && !abierta) return;
      const [pregunta, respuesta, accion] = L[k];
      const id = DE_LA_PAGINA[k];
      const destino = k === "inscribir" && idioma !== "es" ? href + "?lang=" + idioma : href;
      preguntas[k] = [icono, pregunta, id ? () => dice(id) + " " + respuesta : respuesta, accion, destino, pose];
    });
    window.ProfeAyuda.armar({ preguntas, ruta: (pose) => A.rutaDe("oscar", pose), clave: "metro_profe_visto", textos: L.textos });
  }

  window.MetroProfe = { pintar, T, ORDEN };
})();

/*! rev bfb5bbb0d2d82f9f */

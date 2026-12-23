/* «Qué hacer en el tiempo libre»: los paseos alrededor de La Sabana para las
 * familias y los jugadores de un torneo en San José, en español, inglés y
 * francés. Salen de la ficha del Centroamericano 2026 (centroamericano-2026.html,
 * con sus traducciones), que se juega en el Gimnasio Nacional, en el mismo
 * parque que el Estadio Nacional del Metropolitano.
 *
 * Sin horarios ni precios: cambian y no hay de dónde confirmarlos; el mapa de
 * cada lugar trae los del día (ver «Qué hacer en el tiempo libre» en
 * docs/decisiones/juegos-y-torneos.md).
 *
 * Lo que sí lleva fecha es la AGENDA de fin de año (Villa Navideña, tope,
 * conciertos): cada actividad con su fuente, y desaparece sola cuando pasa su
 * último día (`hasta`, hora de Costa Rica).
 *
 *   PaseosSabana.pintarAgenda(caja, idioma)  arma la agenda en `caja`; la deja
 *                                      escondida cuando ya pasó todo.
 *   PaseosSabana.pintar(caja, idioma)  arma los filtros y la lista en `caja`
 *                                      (marcada data-no-traducir: va en su idioma).
 */
window.PaseosSabana = (function () {
  "use strict";
  const LISTA = [
    {
      "emoji": "🌳",
      "etiquetas": [
        "cerca",
        "ninos"
      ],
      "nombre": {
        "es": "Parque Metropolitano La Sabana",
        "en": "La Sabana Metropolitan Park",
        "fr": "Parc métropolitain La Sabana"
      },
      "lugar": {
        "es": "Cerca de la sala · Para niños",
        "en": "Near the venue · For kids",
        "fr": "Près de la salle · Pour les enfants"
      },
      "texto": {
        "es": "El parque de la sala: el lago, zonas verdes, canchas y juegos para niños. Para despejarse entre rondas.",
        "en": "The venue's park: the lake, green areas, sports fields and a playground. To clear your head between rounds.",
        "fr": "Le parc de la salle : le lac, des espaces verts, des terrains de sport et des jeux pour enfants. Pour se changer les idées entre les rondes."
      },
      "consulta": "Parque Metropolitano La Sabana San José Costa Rica"
    },
    {
      "emoji": "🎨",
      "etiquetas": [
        "cerca",
        "techo"
      ],
      "nombre": {
        "es": "Museo de Arte Costarricense",
        "en": "Costa Rican Art Museum",
        "fr": "Musée d'art costaricien"
      },
      "lugar": {
        "es": "Cerca de la sala · Bajo techo",
        "en": "Near the venue · Indoors",
        "fr": "Près de la salle · À l'intérieur"
      },
      "texto": {
        "es": "En la antigua terminal del aeropuerto, al este de La Sabana: arte costarricense y el Salón Dorado, con su mural de relieves dorados.",
        "en": "In the old airport terminal, on the east side of La Sabana: Costa Rican art and the Golden Hall, with its gilded relief mural.",
        "fr": "Dans l'ancien terminal de l'aéroport, à l'est de La Sabana : l'art costaricien et le Salon doré, avec sa fresque en relief dorée."
      },
      "consulta": "Museo de Arte Costarricense La Sabana San José Costa Rica"
    },
    {
      "emoji": "🦕",
      "etiquetas": [
        "cerca",
        "ninos",
        "techo"
      ],
      "nombre": {
        "es": "Museo de Ciencias Naturales La Salle",
        "en": "La Salle Natural Science Museum",
        "fr": "Musée des sciences naturelles La Salle"
      },
      "lugar": {
        "es": "Cerca de la sala · Para niños · Bajo techo",
        "en": "Near the venue · For kids · Indoors",
        "fr": "Près de la salle · Pour les enfants · À l'intérieur"
      },
      "texto": {
        "es": "En Sabana Sur: animales disecados, fósiles y minerales de todo el mundo. A los niños les encanta.",
        "en": "In Sabana Sur: stuffed animals, fossils and minerals from all over the world. Kids love it.",
        "fr": "À Sabana Sur : animaux naturalisés, fossiles et minéraux du monde entier. Les enfants adorent."
      },
      "consulta": "Museo de Ciencias Naturales La Salle San José Costa Rica"
    },
    {
      "emoji": "🛍️",
      "etiquetas": [
        "cerca",
        "techo"
      ],
      "nombre": {
        "es": "Plaza Mayor (Rohrmoser)",
        "en": "Plaza Mayor (Rohrmoser)",
        "fr": "Plaza Mayor (Rohrmoser)"
      },
      "lugar": {
        "es": "Cerca de la sala · Bajo techo",
        "en": "Near the venue · Indoors",
        "fr": "Près de la salle · À l'intérieur"
      },
      "texto": {
        "es": "Centro comercial al oeste de La Sabana, con restaurantes y cine. Para un día de lluvia.",
        "en": "A shopping mall west of La Sabana, with restaurants and a cinema. For a rainy day.",
        "fr": "Centre commercial à l'ouest de La Sabana, avec restaurants et cinéma. Pour un jour de pluie."
      },
      "consulta": "Centro Comercial Plaza Mayor Rohrmoser San José Costa Rica"
    },
    {
      "emoji": "🧒",
      "etiquetas": [
        "centro",
        "ninos",
        "techo"
      ],
      "nombre": {
        "es": "Museo de los Niños",
        "en": "Children's Museum",
        "fr": "Musée des enfants"
      },
      "lugar": {
        "es": "En taxi, 10–20 min · Para niños · Bajo techo",
        "en": "By taxi, 10–20 min · For kids · Indoors",
        "fr": "En taxi, 10–20 min · Pour les enfants · À l'intérieur"
      },
      "texto": {
        "es": "En el antiguo Centro Penal: salas para tocar, jugar y probar. Ideal para los más pequeños.",
        "en": "In the old prison building: hands-on rooms to touch, play and try things out. Ideal for the little ones.",
        "fr": "Dans l'ancienne prison : des salles pour toucher, jouer et essayer. Idéal pour les plus petits."
      },
      "consulta": "Museo de los Niños San José Costa Rica"
    },
    {
      "emoji": "🏛️",
      "etiquetas": [
        "centro",
        "ninos",
        "techo"
      ],
      "nombre": {
        "es": "Museo Nacional de Costa Rica",
        "en": "National Museum of Costa Rica",
        "fr": "Musée national du Costa Rica"
      },
      "lugar": {
        "es": "En taxi, 10–20 min · Para niños · Bajo techo",
        "en": "By taxi, 10–20 min · For kids · Indoors",
        "fr": "En taxi, 10–20 min · Pour les enfants · À l'intérieur"
      },
      "texto": {
        "es": "En el antiguo Cuartel Bellavista: la historia del país y un mariposario.",
        "en": "In the old Bellavista barracks: the country's history and a butterfly garden.",
        "fr": "Dans l'ancienne caserne Bellavista : l'histoire du pays et un jardin de papillons."
      },
      "consulta": "Museo Nacional de Costa Rica San José"
    },
    {
      "emoji": "🏺",
      "etiquetas": [
        "centro",
        "techo"
      ],
      "nombre": {
        "es": "Museo del Oro Precolombino",
        "en": "Pre-Columbian Gold Museum",
        "fr": "Musée de l'or précolombien"
      },
      "lugar": {
        "es": "En taxi, 10–20 min · Bajo techo",
        "en": "By taxi, 10–20 min · Indoors",
        "fr": "En taxi, 10–20 min · À l'intérieur"
      },
      "texto": {
        "es": "Bajo la Plaza de la Cultura: el oro de los pueblos originarios y la historia de la moneda.",
        "en": "Under the Plaza de la Cultura: the gold of the Indigenous peoples and the history of money.",
        "fr": "Sous la Plaza de la Cultura : l'or des peuples autochtones et l'histoire de la monnaie."
      },
      "consulta": "Museo del Oro Precolombino San José Costa Rica"
    },
    {
      "emoji": "🎭",
      "etiquetas": [
        "centro",
        "techo"
      ],
      "nombre": {
        "es": "Teatro Nacional",
        "en": "National Theater",
        "fr": "Théâtre national"
      },
      "lugar": {
        "es": "En taxi, 10–20 min · Bajo techo",
        "en": "By taxi, 10–20 min · Indoors",
        "fr": "En taxi, 10–20 min · À l'intérieur"
      },
      "texto": {
        "es": "El teatro de 1897, frente a la Plaza de la Cultura. Tiene visitas guiadas y un café.",
        "en": "The 1897 theater, facing the Plaza de la Cultura. It has guided tours and a café.",
        "fr": "Le théâtre de 1897, face à la Plaza de la Cultura. Il propose des visites guidées et un café."
      },
      "consulta": "Teatro Nacional de Costa Rica San José"
    },
    {
      "emoji": "🍲",
      "etiquetas": [
        "centro",
        "techo"
      ],
      "nombre": {
        "es": "Mercado Central",
        "en": "Central Market",
        "fr": "Marché central"
      },
      "lugar": {
        "es": "En taxi, 10–20 min · Bajo techo",
        "en": "By taxi, 10–20 min · Indoors",
        "fr": "En taxi, 10–20 min · À l'intérieur"
      },
      "texto": {
        "es": "Desde 1880: sodas con casado y gallo pinto, y el helado de sorbetera.",
        "en": "Since 1880: small eateries serving casado and gallo pinto, and the famous sorbetera ice cream.",
        "fr": "Depuis 1880 : petits restaurants avec casado et gallo pinto, et la célèbre glace « de sorbetera »."
      },
      "consulta": "Mercado Central San José Costa Rica"
    },
    {
      "emoji": "🎢",
      "etiquetas": [
        "centro",
        "ninos"
      ],
      "nombre": {
        "es": "Parque de Diversiones",
        "en": "Amusement park (Parque de Diversiones)",
        "fr": "Parc d'attractions (Parque de Diversiones)"
      },
      "lugar": {
        "es": "En taxi, 10–20 min · Para niños",
        "en": "By taxi, 10–20 min · For kids",
        "fr": "En taxi, 10–20 min · Pour les enfants"
      },
      "texto": {
        "es": "En La Uruca: juegos mecánicos para todas las edades.",
        "en": "In La Uruca: rides for all ages.",
        "fr": "À La Uruca : manèges pour tous les âges."
      },
      "consulta": "Parque de Diversiones La Uruca San José Costa Rica"
    },
    {
      "emoji": "🛒",
      "etiquetas": [
        "centro",
        "techo"
      ],
      "nombre": {
        "es": "Multiplaza Escazú",
        "en": "Multiplaza Escazú",
        "fr": "Multiplaza Escazú"
      },
      "lugar": {
        "es": "En taxi, 10–20 min · Bajo techo",
        "en": "By taxi, 10–20 min · Indoors",
        "fr": "En taxi, 10–20 min · À l'intérieur"
      },
      "texto": {
        "es": "Centro comercial grande, con restaurantes y cine. Para un día de lluvia.",
        "en": "A large shopping mall, with restaurants and a cinema. For a rainy day.",
        "fr": "Grand centre commercial, avec restaurants et cinéma. Pour un jour de pluie."
      },
      "consulta": "Multiplaza Escazú Costa Rica"
    },
    {
      "emoji": "🌋",
      "etiquetas": [
        "excursion"
      ],
      "nombre": {
        "es": "Volcán Poás",
        "en": "Poás Volcano",
        "fr": "Volcan Poás"
      },
      "lugar": {
        "es": "Excursión de medio día",
        "en": "Half-day trip",
        "fr": "Excursion d'une demi-journée"
      },
      "texto": {
        "es": "El cráter, a una hora y media. La entrada se compra antes en línea, y se ve mejor temprano. Cierra cuando el volcán está activo: revisa antes.",
        "en": "The crater, an hour and a half away. Tickets are bought online in advance, and it's best seen early. It closes when the volcano is active: check first.",
        "fr": "Le cratère, à une heure et demie. L'entrée s'achète à l'avance en ligne, et on le voit mieux tôt le matin. Il ferme quand le volcan est actif : vérifiez avant."
      },
      "consulta": "Parque Nacional Volcán Poás Costa Rica"
    },
    {
      "emoji": "⛰️",
      "etiquetas": [
        "excursion"
      ],
      "nombre": {
        "es": "Volcán Irazú",
        "en": "Irazú Volcano",
        "fr": "Volcan Irazú"
      },
      "lugar": {
        "es": "Excursión de medio día",
        "en": "Half-day trip",
        "fr": "Excursion d'une demi-journée"
      },
      "texto": {
        "es": "El volcán más alto del país, a una hora y media. La entrada se compra antes en línea. Lleva abrigo: arriba hace frío.",
        "en": "The country's highest volcano, an hour and a half away. Tickets are bought online in advance. Bring a jacket: it's cold at the top.",
        "fr": "Le plus haut volcan du pays, à une heure et demie. L'entrée s'achète à l'avance en ligne. Prenez une veste : il fait froid en haut."
      },
      "consulta": "Parque Nacional Volcán Irazú Costa Rica"
    },
    {
      "emoji": "🦋",
      "etiquetas": [
        "excursion",
        "ninos"
      ],
      "nombre": {
        "es": "La Paz Waterfall Gardens",
        "en": "La Paz Waterfall Gardens",
        "fr": "La Paz Waterfall Gardens"
      },
      "lugar": {
        "es": "Excursión de medio día · Para niños",
        "en": "Half-day trip · For kids",
        "fr": "Excursion d'une demi-journée · Pour les enfants"
      },
      "texto": {
        "es": "Cataratas, mariposario, aves y colibríes, a una hora y media.",
        "en": "Waterfalls, a butterfly garden, birds and hummingbirds, an hour and a half away.",
        "fr": "Cascades, jardin de papillons, oiseaux et colibris, à une heure et demie."
      },
      "consulta": "La Paz Waterfall Gardens Costa Rica"
    }
  ];
  const AGENDA = [
    {
      "emoji": "🎄",
      "hasta": "2026-12-27",
      "nombre": {
        "es": "Villa Navideña en La Sabana",
        "en": "Christmas Village in La Sabana",
        "fr": "Village de Noël à La Sabana"
      },
      "lugar": {
        "es": "Hasta el domingo 27 · 4:00 a 10:00 p. m. (el 25, de 10:00 a. m. a 4:00 p. m.; el 24, cerrada)",
        "en": "Until Sunday the 27th · 4:00 to 10:00 p.m. (on the 25th, 10:00 a.m. to 4:00 p.m.; closed on the 24th)",
        "fr": "Jusqu’au dimanche 27 · 16 h à 22 h (le 25, de 10 h à 16 h ; fermé le 24)"
      },
      "texto": {
        "es": "Pista de patinaje, tren, carrusel y espectáculos, gratis y con reservación. Las entradas están agotadas: ve solo si ya tienes la tuya. Está en las canchas de béisbol del parque.",
        "en": "Skating rink, train, carousel and shows, free with a reservation. It is fully booked: go only if you already have yours. It is at the park’s baseball fields.",
        "fr": "Patinoire, train, carrousel et spectacles, gratuits sur réservation. C’est complet : allez-y seulement si vous avez déjà la vôtre. Aux terrains de baseball du parc."
      },
      "consulta": "Canchas de béisbol Parque Metropolitano La Sabana San José Costa Rica",
      "fuente": "https://villadospinos.specialticket.net/"
    },
    {
      "emoji": "🎶",
      "hasta": "2026-12-25",
      "nombre": {
        "es": "Fiesta de Navidad en La Sabana",
        "en": "Christmas party in La Sabana",
        "fr": "Fête de Noël à La Sabana"
      },
      "lugar": {
        "es": "Viernes 25 · desde las 2:00 p. m. · Gratis",
        "en": "Friday the 25th · from 2:00 p.m. · Free",
        "fr": "Vendredi 25 · dès 14 h · Gratuit"
      },
      "texto": {
        "es": "Espectáculo para niños, pasacalles a las 3:30 p. m. y conciertos desde las 4:30 p. m.: Charlene Stewart, marimba, swing criollo, Colectivo Manteca y Los Tererema. Detrás del Museo de Arte Costarricense.",
        "en": "A children’s show, a street parade at 3:30 p.m. and concerts from 4:30 p.m.: Charlene Stewart, marimba, swing criollo, Colectivo Manteca and Los Tererema. Behind the Costa Rican Art Museum.",
        "fr": "Spectacle pour enfants, parade à 15 h 30 et concerts dès 16 h 30 : Charlene Stewart, marimba, swing criollo, Colectivo Manteca et Los Tererema. Derrière le Musée d’art costaricien."
      },
      "consulta": "Museo de Arte Costarricense La Sabana San José Costa Rica",
      "fuente": "https://www.infobae.com/costa-rica/2026/12/23/costa-rica-celebrara-la-navidad-con-una-gran-fiesta-cultural-gratuita-en-la-sabana-esta-es-la-programacion/"
    },
    {
      "emoji": "🎡",
      "hasta": "2027-01-03",
      "nombre": {
        "es": "Fiestas de Zapote",
        "en": "Zapote Festival",
        "fr": "Fêtes de Zapote"
      },
      "lugar": {
        "es": "Del viernes 25 de diciembre al 3 de enero · 12:00 mediodía a 1:00 a. m.",
        "en": "Friday, December 25 to January 3 · 12:00 noon to 1:00 a.m.",
        "fr": "Du vendredi 25 décembre au 3 janvier · midi à 1 h"
      },
      "texto": {
        "es": "La feria de fin de año: juegos mecánicos, chinamos de comida, conciertos, zona familiar y toros a la tica (con entrada pagada). En taxi, al otro lado de la ciudad.",
        "en": "The year-end fair: rides, food stalls, concerts, a family area and Costa Rican-style bull shows (paid ticket). By taxi, across the city.",
        "fr": "La foire de fin d’année : manèges, stands de nourriture, concerts, espace familial et spectacles taurins à la costaricienne (entrée payante). En taxi, de l’autre côté de la ville."
      },
      "consulta": "Campo Ferial de Zapote San José Costa Rica",
      "fuente": "https://crhoy.com/nacionales/video-zapote-arranca-sus-festejos-este-jueves-asi-estan-los-ultimos-preparativos/"
    },
    {
      "emoji": "🐎",
      "hasta": "2026-12-26",
      "nombre": {
        "es": "Tope Nacional",
        "en": "Tope Nacional (horse parade)",
        "fr": "Tope Nacional (défilé de chevaux)"
      },
      "lugar": {
        "es": "Sábado 26 · sale a las 12:00 mediodía",
        "en": "Saturday the 26th · starts at 12:00 noon",
        "fr": "Samedi 26 · départ à midi"
      },
      "texto": {
        "es": "El desfile de caballistas: sale de Plaza Víquez, pasa por la avenida segunda y el Paseo Colón, y termina en La Sabana.",
        "en": "The riders set off from Plaza Víquez, go along Avenida Segunda and Paseo Colón, and finish in La Sabana.",
        "fr": "Les cavaliers partent de Plaza Víquez, suivent l’Avenida Segunda et le Paseo Colón, et arrivent à La Sabana."
      },
      "consulta": "Paseo Colón San José Costa Rica",
      "fuente": "https://ticotimes.net/2026/12/20/tope-nacional-2026-san-jose-road-closures"
    },
    {
      "emoji": "🎤",
      "hasta": "2026-12-26",
      "nombre": {
        "es": "Concierto después del tope",
        "en": "Concert after the horse parade",
        "fr": "Concert après le défilé"
      },
      "lugar": {
        "es": "Sábado 26 · desde las 3:30 p. m., hasta la noche · Gratis",
        "en": "Saturday the 26th · from 3:30 p.m. into the night · Free",
        "fr": "Samedi 26 · dès 15 h 30, jusque dans la nuit · Gratuit"
      },
      "texto": {
        "es": "Arlene Elizondo, Jecsinior Jara con Punto y Aparte, El Gatillazo, Calypson y Elena Umaña. Detrás del Museo de Arte Costarricense, en La Sabana.",
        "en": "Arlene Elizondo, Jecsinior Jara with Punto y Aparte, El Gatillazo, Calypson and Elena Umaña. Behind the Costa Rican Art Museum, in La Sabana.",
        "fr": "Arlene Elizondo, Jecsinior Jara avec Punto y Aparte, El Gatillazo, Calypson et Elena Umaña. Derrière le Musée d’art costaricien, à La Sabana."
      },
      "consulta": "Museo de Arte Costarricense La Sabana San José Costa Rica",
      "fuente": "https://crhoy.com/entretenimiento/tope-nacional-finalizara-con-concierto-de-artistas-nacionales-en-la-sabana/"
    },
    {
      "emoji": "🥁",
      "hasta": "2026-12-27",
      "nombre": {
        "es": "Desfile y concierto «Costa Rica de Fiesta»",
        "en": "“Costa Rica de Fiesta” parade and concert",
        "fr": "Défilé et concert « Costa Rica de Fiesta »"
      },
      "lugar": {
        "es": "Domingo 27 · desfile a las 12:00 mediodía, concierto a las 4:30 p. m. · Gratis",
        "en": "Sunday the 27th · parade at 12:00 noon, concert at 4:30 p.m. · Free",
        "fr": "Dimanche 27 · défilé à midi, concert à 16 h 30 · Gratuit"
      },
      "texto": {
        "es": "Ocho bandas y autos antiguos, de la Plaza de la Democracia a La Sabana. Después, detrás del Museo de Arte Costarricense: Los Golobios, Letty Lioness y Erick León.",
        "en": "Eight marching bands and vintage cars, from Plaza de la Democracia to La Sabana. Then, behind the Costa Rican Art Museum: Los Golobios, Letty Lioness and Erick León.",
        "fr": "Huit fanfares et des voitures anciennes, de la Plaza de la Democracia à La Sabana. Ensuite, derrière le Musée d’art costaricien : Los Golobios, Letty Lioness et Erick León."
      },
      "consulta": "Museo de Arte Costarricense La Sabana San José Costa Rica",
      "fuente": "https://delfino.cr/2026/12/cultura-ofrecera-actividades-gratuitas-en-san-jose-durante-navidad-y-el-fin-de-semana"
    },
    {
      "emoji": "🖼️",
      "hasta": "2026-12-31",
      "nombre": {
        "es": "Museos abiertos en estos días",
        "en": "Museums open these days",
        "fr": "Musées ouverts ces jours-ci"
      },
      "lugar": {
        "es": "26, 27, 29 y 30 de diciembre",
        "en": "December 26, 27, 29 and 30",
        "fr": "26, 27, 29 et 30 décembre"
      },
      "texto": {
        "es": "Museo de Arte Costarricense, en La Sabana: 9:00 a. m. a 4:00 p. m., gratis. Museo Nacional: 8:30 a. m. a 4:30 p. m. (el domingo, desde las 9:00), y también el 31.",
        "en": "Costa Rican Art Museum, in La Sabana: 9:00 a.m. to 4:00 p.m., free. National Museum: 8:30 a.m. to 4:30 p.m. (Sunday from 9:00), and on the 31st as well.",
        "fr": "Musée d’art costaricien, à La Sabana : 9 h à 16 h, gratuit. Musée national : 8 h 30 à 16 h 30 (dimanche dès 9 h), et aussi le 31."
      },
      "consulta": "Museo de Arte Costarricense La Sabana San José Costa Rica",
      "fuente": "https://delfino.cr/2026/12/cultura-ofrecera-actividades-gratuitas-en-san-jose-durante-navidad-y-el-fin-de-semana"
    }
  ];
  // Las calles cerradas por el tope: les importa a todos los que llegan a jugar ese día.
  const CIERRE = {"hasta": "2026-12-26", "titulo": {"es": "El sábado 26 hay calles cerradas de 6:00 a. m. a 9:00 p. m.", "en": "On Saturday the 26th, streets are closed from 6:00 a.m. to 9:00 p.m.", "fr": "Le samedi 26, des rues sont fermées de 6 h à 21 h"}, "texto": {"es": "Es por el Tope Nacional, entre Plaza Víquez, el Paseo Colón y La Sabana. Si juegas ese día, sal con más tiempo y evita llegar por el Paseo Colón. El domingo 27 también habrá presas por otro desfile.", "en": "It is because of the Tope Nacional, between Plaza Víquez, Paseo Colón and La Sabana. If you play that day, leave earlier and avoid coming along Paseo Colón. On Sunday the 27th another parade will also cause heavy traffic.", "fr": "C’est à cause du Tope Nacional, entre Plaza Víquez, le Paseo Colón et La Sabana. Si vous jouez ce jour-là, partez plus tôt et évitez le Paseo Colón. Le dimanche 27, un autre défilé provoquera aussi des embouteillages."}};
  const FILTROS = [["todos", {"es": "Todos", "en": "All", "fr": "Tous"}], ["cerca", {"es": "Cerca de la sala", "en": "Near the venue", "fr": "Près de la salle"}], ["centro", {"es": "En el centro de San José", "en": "In downtown San José", "fr": "Dans le centre de San José"}], ["ninos", {"es": "Para niños", "en": "For kids", "fr": "Pour les enfants"}], ["techo", {"es": "Si llueve", "en": "If it rains", "fr": "S'il pleut"}], ["excursion", {"es": "Excursión de medio día", "en": "Half-day trip", "fr": "Excursion d'une demi-journée"}]];
  const TEXTOS = {"agenda": {"es": "En estos días", "en": "These days", "fr": "Ces jours-ci"}, "siempre": {"es": "Paseos para cualquier día", "en": "Outings for any day", "fr": "Sorties pour tous les jours"}, "fuente": {"es": "Más información →", "en": "More information →", "fr": "Plus d’informations →"}, "mapa": {"es": "Ver en el mapa →", "en": "See on the map →", "fr": "Voir sur la carte →"}, "llegar": {"es": "Cómo llegar →", "en": "Directions →", "fr": "Itinéraire →"}, "mostrar": {"es": "Mostrar", "en": "Show", "fr": "Afficher"}, "otra": {"es": " (se abre en otra pestaña)", "en": " (opens in a new tab)", "fr": " (s’ouvre dans un nouvel onglet)"}};
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const mapa = (q, ruta) => "https://www.google.com/maps/" + ruta + encodeURIComponent(q).replace(/%20/g, "+");

  // Una tarjeta: el nombre, dónde o cuándo, el texto y sus enlaces.
  function tarjeta(p, t) {
    const li = el("li", "paseo");
    const h = el("h4", "font-bold text-lg"); const e = el("span", "", p.emoji + " "); e.setAttribute("aria-hidden", "true"); h.append(e, t(p.nombre));
    const enlaces = el("p", "mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold");
    const enlace = (txt, url) => {
      const a = el("a", "underline underline-offset-2 hover:no-underline", t(txt));
      a.href = url; a.target = "_blank"; a.rel = "noopener";
      a.append(el("span", "sr-only", " " + t(p.nombre) + t(TEXTOS.otra)));
      enlaces.append(a);
    };
    enlace(TEXTOS.mapa, mapa(p.consulta, "search/?api=1&query="));
    if (p.fuente) enlace(TEXTOS.fuente, p.fuente); else enlace(TEXTOS.llegar, mapa(p.consulta, "dir/?api=1&destination="));
    li.append(h, el("p", "mt-1 text-xs font-bold paseo-etiquetas", t(p.lugar)), el("p", "mt-2 text-sm", t(p.texto)), enlaces);
    return li;
  }

  let filtro = "todos";
  function pintar(caja, idioma) {
    const t = (o) => o[idioma] || o.es;
    caja.textContent = "";
    const grupo = el("div", "flex flex-wrap gap-2"); grupo.setAttribute("role", "group"); grupo.setAttribute("aria-label", t(TEXTOS.mostrar));
    const ul = el("ul", "mt-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4");
    const aplicar = () => {
      grupo.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.filtro === filtro ? "true" : "false"));
      ul.querySelectorAll("li").forEach((li) => { li.hidden = filtro !== "todos" && li.dataset.etiquetas.split(" ").indexOf(filtro) === -1; });
    };
    FILTROS.forEach(([k, nombre]) => {
      const b = el("button", "paseo-filtro", t(nombre)); b.type = "button"; b.dataset.filtro = k;
      b.addEventListener("click", () => { filtro = k; aplicar(); });
      grupo.append(b);
    });
    LISTA.forEach((p) => {
      const li = tarjeta(p, t); li.dataset.etiquetas = p.etiquetas.join(" ");
      ul.append(li);
    });
    caja.append(el("h3", "metro-grupo", t(TEXTOS.siempre)), grupo, ul);
    aplicar();
  }

  // Lo que falta: con el día de hoy en Costa Rica, lo que ya pasó no sale.
  function pintarAgenda(caja, idioma) {
    const t = (o) => o[idioma] || o.es;
    const hoy = window.HoraCR.hoy();
    const quedan = AGENDA.filter((a) => a.hasta >= hoy);
    caja.textContent = "";
    caja.hidden = !quedan.length;
    if (!quedan.length) return;
    caja.append(el("h3", "metro-grupo", t(TEXTOS.agenda)));
    if (CIERRE.hasta >= hoy) {
      const aviso = el("div", "metro-caja paseo-cierre text-sm");
      const titulo = el("p", "font-bold"); const e = el("span", "", "🚧 "); e.setAttribute("aria-hidden", "true"); titulo.append(e, t(CIERRE.titulo));
      aviso.append(titulo, el("p", "mt-1", t(CIERRE.texto)));
      caja.append(aviso);
    }
    const ul = el("ul", "mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-4");
    quedan.forEach((a) => ul.append(tarjeta(a, t)));
    caja.append(ul);
  }
  return { pintar, pintarAgenda, LISTA, AGENDA };
})();

/*! rev bfb5bbb0d2d82f9f */

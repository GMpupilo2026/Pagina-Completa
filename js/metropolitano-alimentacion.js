/* Ajedrez Integral — la alimentación del Metropolitano 2026: el menú de Angie.
 *
 * Pedido del dueño (2/12/2026): la alimentación la ofrece Angie («Donde
 * Angie to go»), por aparte: se le pide y se le paga directamente a ella, y
 * la organización no la vende ni la cobra; solo ayuda a darla a conocer. Lo
 * que la organización sí da sale de este mismo menú: a los GM, IM y WGM
 * invitados, sus comidas (para que sepan lo que van a comer), y a los
 * árbitros, el almuerzo.
 *
 * Una sola copia del menú (del PDF «Menú Navideño – Torneo Metropolitano»,
 * del 26 al 30 de diciembre) en español, inglés y francés: la usan la página
 * del torneo (la ficha «Alimentación» y su ventana) y la inscripción (dentro
 * de «Alimentación», debajo del contacto de Angie). Lo pinta este módulo en
 * el idioma de la página: va con data-no-traducir.
 *
 * Ver «La alimentación es de Angie» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetropolitanoAlimentacion = (function () {
  "use strict";
  const TELEFONO = "8863-6822";
  const TEL = "+50688636822";
  const WHATSAPP = "https://wa.me/50688636822";

  /* Los desayunos son los mismos los cinco días; el almuerzo y la cena cambian.
     Cada plato: [es, en, fr]. Los precios, en colones, como en el PDF. */
  const DESAYUNOS = [
    { precio: 2500, platos: [["Gallo pinto, huevo revuelto, natilla, rodajas de pan y porción de fruta", "Gallo pinto (rice and beans), scrambled eggs, sour cream, sliced bread and a portion of fruit", "Gallo pinto (riz et haricots), œufs brouillés, crème aigre, tranches de pain et une portion de fruits"]] },
    { precio: 2000, platos: [["Sándwich de jamón y queso (lechuga, tomate, salsas), porción de fruta y bebida: café con crema, té, aguadulce o té frío", "Ham and cheese sandwich (lettuce, tomato, sauces), a portion of fruit and a drink: coffee with cream, tea, aguadulce or iced tea", "Sandwich jambon-fromage (laitue, tomate, sauces), une portion de fruits et une boisson : café à la crème, thé, aguadulce ou thé glacé"]] },
  ];
  const DIAS = [
    { dia: "2026-12-26",
      almuerzo: ["Arroz blanco, frijoles arreglados, pollo en salsa, plátano maduro, ensalada con aderezo y refresco natural o té frío", "White rice, seasoned beans, chicken in sauce, ripe plantain, salad with dressing and natural fruit drink or iced tea", "Riz blanc, haricots cuisinés, poulet en sauce, banane plantain mûre, salade avec vinaigrette et jus naturel ou thé glacé"],
      cena: ["Espagueti en salsa boloñesa, rodajas de pan, ensalada verde con aderezo y refresco natural o té frío", "Spaghetti bolognese, sliced bread, green salad with dressing and natural fruit drink or iced tea", "Spaghetti bolognaise, tranches de pain, salade verte avec vinaigrette et jus naturel ou thé glacé"] },
    { dia: "2026-12-27",
      almuerzo: ["Arroz con pollo, frijoles molidos, ensalada verde, tortillas tostadas y refresco natural o té frío", "Rice with chicken, refried beans, green salad, toasted tortillas and natural fruit drink or iced tea", "Riz au poulet, purée de haricots, salade verte, tortillas grillées et jus naturel ou thé glacé"],
      cena: ["Pasta tornillitos con jamón, hongos y maíz dulce en salsa bechamel, ensalada verde y refresco natural o té frío", "Fusilli with ham, mushrooms and sweet corn in béchamel sauce, green salad and natural fruit drink or iced tea", "Fusilli au jambon, champignons et maïs doux en sauce béchamel, salade verte et jus naturel ou thé glacé"] },
    { dia: "2026-12-28",
      almuerzo: ["Arroz blanco, filete de pechuga, frijoles arreglados, plátano maduro, ensalada verde y refresco o té frío", "White rice, chicken breast fillet, seasoned beans, ripe plantain, green salad and a drink or iced tea", "Riz blanc, filet de blanc de poulet, haricots cuisinés, banane plantain mûre, salade verte et boisson ou thé glacé"],
      cena: ["Arroz blanco, frijoles arreglados, tortas de carne, ensalada criolla, plátanos maduros y refresco o té frío", "White rice, seasoned beans, beef patties, Creole salad, ripe plantains and a drink or iced tea", "Riz blanc, haricots cuisinés, galettes de viande, salade créole, bananes plantains mûres et boisson ou thé glacé"] },
    { dia: "2026-12-29",
      almuerzo: ["Puré de papa, filete de pescado, vegetales salteados con aderezo y refresco natural o té frío", "Mashed potatoes, fish fillet, sautéed vegetables with dressing and natural fruit drink or iced tea", "Purée de pommes de terre, filet de poisson, légumes sautés avec vinaigrette et jus naturel ou thé glacé"],
      cena: ["Arroz blanco, frijoles tiernos con carne de cerdo, pico de gallo, tortillas tostadas y refresco natural o té frío", "White rice, fresh beans with pork, pico de gallo, toasted tortillas and natural fruit drink or iced tea", "Riz blanc, haricots frais au porc, pico de gallo, tortillas grillées et jus naturel ou thé glacé"] },
    { dia: "2026-12-30",
      almuerzo: ["Arroz blanco, carne en salsa, ensalada verde, tortillas tostadas y refresco natural o té frío", "White rice, beef in sauce, green salad, toasted tortillas and natural fruit drink or iced tea", "Riz blanc, bœuf en sauce, salade verte, tortillas grillées et jus naturel ou thé glacé"],
      cena: null },
  ];
  const PRECIO_ALMUERZO = 3000, PRECIO_CENA = 3000;
  const I = { es: 0, en: 1, fr: 2 };
  const LOCALES = { es: "es-CR", en: "en-GB", fr: "fr-FR" };

  const TX = {
    es: {
      titulo: "Alimentación",
      ficha: "El menú del 26 al 30 de diciembre lo ofrece Angie: se le pide y se le paga directamente a ella.",
      fichaAccion: "Ver el menú →",
      cerrar: "Cerrar",
      deAngie: "La alimentación la ofrece Angie, por aparte",
      deAngieResto: ": se le pide y se le paga directamente a ella. La organización no la vende ni la cobra; solo te ayuda a encontrarla.",
      llamar: "Llamar al " + TELEFONO,
      whatsapp: "Escribirle por WhatsApp",
      otraPestana: " (se abre en otra pestaña)",
      quien: [
        ["GM, IM y WGM invitados:", "la organización les da la alimentación, y es la de este menú: así saben lo que van a comer."],
        ["Árbitros:", "el almuerzo de este menú es el que les da la organización, sin costo."],
        ["Todas las demás personas:", "contacten a Angie para pedir y pagar sus comidas."],
      ],
      menuDe: "Menú del 26 al 30 de diciembre",
      desayunos: "Desayuno, todos los días (dos opciones)",
      opcion: (n) => "Opción " + n,
      desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena",
      sinCena: "Este día no hay cena: el torneo termina.",
      precios: "Precios en colones, de Angie. Cualquier cambio o pedido especial (dieta, alergias), directamente con ella.",
    },
    en: {
      titulo: "Meals",
      ficha: "The menu from 26 to 30 December is offered by Angie: you order and pay her directly.",
      fichaAccion: "See the menu →",
      cerrar: "Close",
      deAngie: "Meals are offered separately by Angie",
      deAngieResto: ": you order and pay her directly. The organisers do not sell or charge for meals; they only help you find her.",
      llamar: "Call +506 " + TELEFONO,
      whatsapp: "Message her on WhatsApp",
      otraPestana: " (opens in a new tab)",
      quien: [
        ["Invited GM, IM and WGM:", "the organisers provide their meals, from this menu: so they know what they will eat."],
        ["Arbiters:", "the lunch on this menu is the one the organisers provide, at no cost."],
        ["Everyone else:", "contact Angie to order and pay for your meals."],
      ],
      menuDe: "Menu from 26 to 30 December",
      desayunos: "Breakfast, every day (two options)",
      opcion: (n) => "Option " + n,
      desayuno: "Breakfast", almuerzo: "Lunch", cena: "Dinner",
      sinCena: "No dinner on this day: the tournament ends.",
      precios: "Prices in Costa Rican colones, set by Angie. Any change or special request (diet, allergies), directly with her.",
    },
    fr: {
      titulo: "Repas",
      ficha: "Le menu du 26 au 30 décembre est proposé par Angie : on commande et on paie directement auprès d'elle.",
      fichaAccion: "Voir le menu →",
      cerrar: "Fermer",
      deAngie: "Les repas sont proposés à part par Angie",
      deAngieResto: " : on commande et on paie directement auprès d'elle. L'organisation ne vend ni ne facture les repas ; elle aide seulement à la trouver.",
      llamar: "Appeler le +506 " + TELEFONO,
      whatsapp: "Lui écrire sur WhatsApp",
      otraPestana: " (s'ouvre dans un nouvel onglet)",
      quien: [
        ["GM, IM et WGM invités :", "l'organisation leur offre les repas, ceux de ce menu : ils savent ainsi ce qu'ils vont manger."],
        ["Arbitres :", "le déjeuner de ce menu est celui que l'organisation leur offre, sans frais."],
        ["Toutes les autres personnes :", "contactez Angie pour commander et payer vos repas."],
      ],
      menuDe: "Menu du 26 au 30 décembre",
      desayunos: "Petit-déjeuner, tous les jours (deux options)",
      opcion: (n) => "Option " + n,
      desayuno: "Petit-déjeuner", almuerzo: "Déjeuner", cena: "Dîner",
      sinCena: "Pas de dîner ce jour-là : le tournoi se termine.",
      precios: "Prix en colones costaricains, fixés par Angie. Tout changement ou demande particulière (régime, allergies), directement avec elle.",
    },
  };

  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const colones = (n) => "₡" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const diaLargo = (iso, idioma) => {
    const t = new Date(iso + "T12:00:00-06:00").toLocaleDateString(LOCALES[idioma] || LOCALES.es, { weekday: "long", day: "numeric", month: "long", timeZone: "America/Costa_Rica" });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };

  // Una fila del menú: el tiempo, lo que trae y el precio (escrito, no solo por la posición).
  function fila(tiempo, texto, precio) {
    const li = el("li", "flex flex-wrap sm:flex-nowrap gap-x-3 gap-y-0.5 py-1.5 border-t border-brand-100 dark:border-brand-800 first:border-t-0");
    li.dataset.platoAngie = "";
    li.append(el("span", "font-semibold sm:w-32 shrink-0", tiempo), el("span", "flex-1 min-w-[12rem]", texto), el("span", "font-semibold whitespace-nowrap", colones(precio)));
    return li;
  }

  /* El contacto de Angie: llamar y escribirle por WhatsApp. */
  function contacto(idioma) {
    const T = TX[idioma] || TX.es;
    const p = el("p", "flex flex-wrap gap-x-4 gap-y-1");
    const cls = "underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    const tel = el("a", cls, T.llamar); tel.href = "tel:" + TEL;
    const wa = el("a", cls, T.whatsapp); wa.href = WHATSAPP; wa.target = "_blank"; wa.rel = "noopener";
    wa.append(el("span", "sr-only", T.otraPestana));
    p.append(tel, wa);
    return p;
  }

  /* El menú, día por día. `opciones.conAviso`: además, quién paga qué y el contacto (la página del torneo). */
  function pintar(caja, idioma, opciones) {
    const T = TX[idioma] || TX.es, n = I[idioma] != null ? I[idioma] : 0;
    caja.textContent = "";
    caja.lang = idioma; caja.setAttribute("data-no-traducir", "");
    if (opciones && opciones.conAviso) {
      const p = el("p"); p.append(el("strong", "", T.deAngie), T.deAngieResto); caja.append(p);
      caja.append(contacto(idioma));
      const ul = el("ul", "list-disc pl-5 space-y-1 mt-2");
      for (const [quien, que] of T.quien) { const li = el("li"); li.append(el("strong", "", quien), " " + que); ul.append(li); }
      caja.append(ul);
    }
    const h = el("h3", "font-semibold mt-3", T.desayunos); caja.append(h);
    const ud = el("ul", "text-sm");
    DESAYUNOS.forEach((d, i) => ud.append(fila(T.opcion(i + 1), d.platos[0][n], d.precio)));
    caja.append(ud);
    for (const d of DIAS) {
      const sec = el("div", "mt-3"); sec.dataset.diaAngie = d.dia;
      sec.append(el("h3", "font-semibold", diaLargo(d.dia, idioma)));
      const ul = el("ul", "text-sm");
      ul.append(fila(T.almuerzo, d.almuerzo[n], PRECIO_ALMUERZO));
      if (d.cena) ul.append(fila(T.cena, d.cena[n], PRECIO_CENA));
      sec.append(ul);
      if (!d.cena) sec.append(el("p", "text-sm italic", T.sinCena));
      caja.append(sec);
    }
    caja.append(el("p", "text-xs mt-3", T.precios));
  }

  // La ficha de «Todo el torneo» y su ventana, en la página del torneo.
  function pintarPagina(idioma, cajaFicha) {
    const T = TX[idioma] || TX.es;
    let d = document.getElementById("alimentacion");
    if (!d) {
      d = el("dialog", "metro-ventana"); d.id = "alimentacion"; d.setAttribute("aria-labelledby", "alimentacion-titulo"); d.setAttribute("data-no-traducir", "");
      const cab = el("div", "metro-ventana-cabeza"); const h2 = el("h2"); h2.id = "alimentacion-titulo";
      const b = el("button", "metro-boton"); b.type = "button"; b.dataset.cerrar = ""; b.id = "alimentacion-cerrar";
      cab.append(h2, b);
      const cu = el("div", "metro-ventana-cuerpo"); cu.id = "alimentacion-menu";
      d.append(cab, cu);
      document.querySelector("main").append(d);
    }
    document.getElementById("alimentacion-titulo").textContent = "🍽️ " + T.titulo;
    document.getElementById("alimentacion-cerrar").textContent = T.cerrar;
    pintar(document.getElementById("alimentacion-menu"), idioma, { conAviso: true });
    if (cajaFicha) {
      cajaFicha.textContent = "";
      const a = el("a", "metro-ficha"); a.href = "#alimentacion"; a.dataset.tono = "3";
      const e = el("span", "metro-ficha-emoji", "🍽️"); e.setAttribute("aria-hidden", "true");
      a.append(e, el("span", "metro-ficha-titulo", T.titulo), el("span", "metro-ficha-texto", T.ficha), el("span", "metro-ficha-accion", T.fichaAccion));
      cajaFicha.append(a);
    }
  }

  return { TELEFONO, TX, DIAS, DESAYUNOS, PRECIO_ALMUERZO, PRECIO_CENA, pintar, pintarPagina, contacto };
})();

/*! rev bfb5bbb0d2d82f9f */

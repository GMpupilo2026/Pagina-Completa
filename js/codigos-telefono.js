/* Los códigos telefónicos de cada país (E.164), por su código ISO de dos letras.
 *
 * Lo usa la inscripción del Metropolitano 2026: a quien viene de otro país se
 * le deja buscar el código de su país (por el nombre, en el idioma de la
 * página, que sabe decir el navegador con Intl.DisplayNames) y después
 * escribir su número; a quien es de Costa Rica no se le pide (es el +506).
 *
 *   window.CodigosTelefono.lista(idioma)  -> [{ iso, codigo: "+502", nombre: "Guatemala", texto: "Guatemala (+502)" }], por nombre
 *   window.CodigosTelefono.codigoDe(texto) -> "+502" de «Guatemala (+502)», «+502» o «502»; "" si no hay uno válido
 *   window.CodigosTelefono.componer(codigo, numero) -> "+502 5555 1234" (sin repetir el código si ya venía)
 */
(function (raiz) {
  "use strict";
  // Países y territorios con su código de llamada. Los que comparten código (el +1, el +7…) van cada uno.
  const CODIGOS = {
    AD: "376", AE: "971", AF: "93", AG: "1268", AI: "1264", AL: "355", AM: "374", AO: "244", AR: "54", AS: "1684", AT: "43", AU: "61", AW: "297",
    AZ: "994", BA: "387", BB: "1246", BD: "880", BE: "32", BF: "226", BG: "359", BH: "973", BI: "257", BJ: "229", BM: "1441", BN: "673", BO: "591",
    BR: "55", BS: "1242", BT: "975", BW: "267", BY: "375", BZ: "501", CA: "1", CD: "243", CF: "236", CG: "242", CH: "41", CI: "225", CL: "56",
    CM: "237", CN: "86", CO: "57", CR: "506", CU: "53", CV: "238", CW: "599", CY: "357", CZ: "420", DE: "49", DJ: "253", DK: "45", DM: "1767",
    DO: "1809", DZ: "213", EC: "593", EE: "372", EG: "20", ER: "291", ES: "34", ET: "251", FI: "358", FJ: "679", FM: "691", FR: "33", GA: "241",
    GB: "44", GD: "1473", GE: "995", GH: "233", GI: "350", GL: "299", GM: "220", GN: "224", GQ: "240", GR: "30", GT: "502", GU: "1671", GW: "245",
    GY: "592", HK: "852", HN: "504", HR: "385", HT: "509", HU: "36", ID: "62", IE: "353", IL: "972", IN: "91", IQ: "964", IR: "98", IS: "354",
    IT: "39", JM: "1876", JO: "962", JP: "81", KE: "254", KG: "996", KH: "855", KI: "686", KM: "269", KN: "1869", KP: "850", KR: "82", KW: "965",
    KY: "1345", KZ: "7", LA: "856", LB: "961", LC: "1758", LI: "423", LK: "94", LR: "231", LS: "266", LT: "370", LU: "352", LV: "371", LY: "218",
    MA: "212", MC: "377", MD: "373", ME: "382", MG: "261", MH: "692", MK: "389", ML: "223", MM: "95", MN: "976", MO: "853", MR: "222", MT: "356",
    MU: "230", MV: "960", MW: "265", MX: "52", MY: "60", MZ: "258", NA: "264", NE: "227", NG: "234", NI: "505", NL: "31", NO: "47", NP: "977",
    NR: "674", NZ: "64", OM: "968", PA: "507", PE: "51", PG: "675", PH: "63", PK: "92", PL: "48", PR: "1787", PS: "970", PT: "351", PW: "680",
    PY: "595", QA: "974", RO: "40", RS: "381", RU: "7", RW: "250", SA: "966", SB: "677", SC: "248", SD: "249", SE: "46", SG: "65", SI: "386",
    SK: "421", SL: "232", SM: "378", SN: "221", SO: "252", SR: "597", SS: "211", ST: "239", SV: "503", SX: "1721", SY: "963", SZ: "268",
    TC: "1649", TD: "235", TG: "228", TH: "66", TJ: "992", TL: "670", TM: "993", TN: "216", TO: "676", TR: "90", TT: "1868", TV: "688",
    TW: "886", TZ: "255", UA: "380", UG: "256", US: "1", UY: "598", UZ: "998", VA: "379", VC: "1784", VE: "58", VG: "1284", VI: "1340",
    VN: "84", VU: "678", WS: "685", XK: "383", YE: "967", ZA: "27", ZM: "260", ZW: "263",
  };

  function lista(idioma) {
    let dn = null;
    try { dn = new Intl.DisplayNames([idioma || "es"], { type: "region" }); } catch (e) { /* sin nombres: el código ISO */ }
    return Object.entries(CODIGOS).map(([iso, n]) => {
      let nombre = iso;
      try { if (dn) nombre = dn.of(iso) || iso; } catch (e) { /* el código */ }
      return { iso, codigo: "+" + n, nombre, texto: nombre + " (+" + n + ")" };
    }).sort((a, b) => a.nombre.localeCompare(b.nombre, idioma || "es"));
  }

  const validos = new Set(Object.values(CODIGOS));
  // «Guatemala (+502)», «+502» o «502» → «+502».
  function codigoDe(texto) {
    const m = /\+?\s*(\d{1,4})\)?\s*$/.exec(String(texto || "").trim());
    return m && validos.has(m[1]) ? "+" + m[1] : "";
  }

  // El código y el número, sin repetir el código si la persona ya lo escribió.
  function componer(codigo, numero) {
    const n = String(numero || "").trim(), c = String(codigo || "").replace(/\D/g, "");
    if (!n) return "";
    if (/^\+/.test(n)) return n;
    const solo = n.replace(/\D/g, "");
    return "+" + c + " " + (c && solo.startsWith(c) && solo.length > c.length + 6 ? n.replace(new RegExp("^\\D*" + c + "\\D*"), "") : n);
  }

  raiz.CodigosTelefono = { CODIGOS, lista, codigoDe, componer };
  if (typeof module !== "undefined" && module.exports) module.exports = raiz.CodigosTelefono;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */

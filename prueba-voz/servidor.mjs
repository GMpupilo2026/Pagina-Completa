/* ===== Prueba de la llamada de voz propia — servidor local (fase 0) =====
 *
 * Solo para probar en esta computadora, NUNCA se publica: en el sitio, lo que
 * hace este archivo lo hará la Edge Function `clase-voz-pase`, que además
 * comprueba con la base que la clase esté abierta, que quien pide sea profesor o
 * alumno suyo y que tenga la verificación en dos pasos. Acá no hay nada de eso:
 * cualquiera que abra http://localhost:8790 entra como quiera.
 *
 * Hace tres cosas:
 *   - sirve la página de prueba y la librería de LiveKit (sin CDN);
 *   - firma el pase (`/pase`): el profe entra con micrófono; el alumno, con el
 *     micrófono BLOQUEADO por el servidor (canPublish: false), no solo apagado;
 *   - da y quita la palabra (`/palabra`) cambiando ese permiso desde el
 *     servidor. Así se prueba que un alumno no puede hablar sin permiso aunque
 *     toque la consola del navegador.
 *
 * La clave va en prueba-voz/.env (ver LEEME.md), que git no ve.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PUERTO = 8790;

function leerEnv() {
  const ruta = join(AQUI, ".env");
  if (!existsSync(ruta)) return {};
  const env = {};
  for (const linea of readFileSync(ruta, "utf8").split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}
const env = { ...leerEnv(), ...process.env };
const URL_LK = env.LIVEKIT_URL || "";
const CLAVE = env.LIVEKIT_API_KEY || "";
const SECRETO = env.LIVEKIT_API_SECRET || "";
const configurado = Boolean(URL_LK && CLAVE && SECRETO);
const salas = configurado
  ? new RoomServiceClient(URL_LK.replace(/^wss:/, "https:"), CLAVE, SECRETO)
  : null;

// Una sola clave de profe por arranque del servidor: quien recibe el pase de
// profe recibe también esta clave, y /palabra solo obedece a quien la trae.
// Es lo mínimo para que un alumno no se dé la palabra solo llamando a /palabra.
const CLAVE_PROFE = randomUUID();

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};
const ARCHIVOS = {
  "/": "index.html",
  "/index.html": "index.html",
  "/voz.js": "voz.js",
  "/estilo.css": "estilo.css",
  "/livekit-client.umd.js": "node_modules/livekit-client/dist/livekit-client.umd.js",
};

function json(res, codigo, datos) {
  res.writeHead(codigo, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(datos));
}

function leerCuerpo(req) {
  return new Promise((ok, mal) => {
    let datos = "";
    req.on("data", (c) => {
      datos += c;
      if (datos.length > 10_000) mal(new Error("Demasiado grande"));
    });
    req.on("end", () => {
      try { ok(datos ? JSON.parse(datos) : {}); } catch (e) { mal(e); }
    });
  });
}

const limpiar = (t, max) => String(t || "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, max);

async function pase(req, res) {
  if (!configurado) {
    return json(res, 503, { error: "Falta la clave de LiveKit en prueba-voz/.env (ver LEEME.md)." });
  }
  const { nombre, rol, sala } = await leerCuerpo(req);
  const nombreLimpio = limpiar(nombre, 40);
  if (!nombreLimpio) return json(res, 400, { error: "Escribe tu nombre." });
  const esProfe = rol === "profe";
  const salaLimpia = limpiar(sala, 40) || "clase-de-prueba";

  const at = new AccessToken(CLAVE, SECRETO, {
    identity: `${esProfe ? "profe" : "alumno"}-${randomUUID().slice(0, 8)}`,
    name: nombreLimpio,
    attributes: { rol: esProfe ? "profe" : "alumno" },
    ttl: "2h", // lo que dura una clase larga; en el sitio, hasta que se cierre la clase
  });
  at.addGrant({
    room: salaLimpia,
    roomJoin: true,
    canSubscribe: true,
    canPublish: esProfe, // el alumno entra sin poder hablar: el profe da la palabra
    canPublishData: true,
    canUpdateOwnMetadata: true, // para levantar la mano (atributo «mano»)
  });
  json(res, 200, {
    url: URL_LK,
    token: await at.toJwt(),
    sala: salaLimpia,
    claveProfe: esProfe ? CLAVE_PROFE : undefined,
  });
}

async function palabra(req, res) {
  if (!configurado) return json(res, 503, { error: "Falta la clave de LiveKit." });
  const { claveProfe, sala, identidad, dar } = await leerCuerpo(req);
  if (claveProfe !== CLAVE_PROFE) return json(res, 403, { error: "Solo el profe da la palabra." });
  const salaLimpia = limpiar(sala, 40);
  const lista = identidad === "*"
    ? (await salas.listParticipants(salaLimpia))
        .filter((p) => p.attributes?.rol !== "profe")
        .map((p) => p.identity)
    : [limpiar(identidad, 60)];
  for (const id of lista) {
    await salas.updateParticipant(salaLimpia, id, {
      // Los permisos se reemplazan enteros: hay que mandarlos todos.
      permission: {
        canSubscribe: true,
        canPublish: Boolean(dar),
        canPublishData: true,
        canUpdateMetadata: true,
      },
      // Al dar o quitar la palabra, la mano baja sola.
      attributes: { mano: "" },
    });
  }
  json(res, 200, { listo: true, cuantos: lista.length });
}

createServer(async (req, res) => {
  try {
    const ruta = new URL(req.url, "http://localhost").pathname;
    if (req.method === "POST" && ruta === "/pase") return await pase(req, res);
    if (req.method === "POST" && ruta === "/palabra") return await palabra(req, res);
    if (req.method === "GET" && ruta === "/estado") return json(res, 200, { configurado });
    const archivo = ARCHIVOS[ruta];
    if (req.method === "GET" && archivo) {
      res.writeHead(200, {
        "Content-Type": TIPOS[extname(archivo)] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      return res.end(readFileSync(join(AQUI, archivo)));
    }
    res.writeHead(404).end("No existe");
  } catch (e) {
    console.error(e);
    json(res, 500, { error: "Algo falló en el servidor de prueba: " + e.message });
  }
}).listen(PUERTO, "127.0.0.1", () => {
  console.log(`Prueba de voz en http://localhost:${PUERTO}`);
  if (!configurado) console.log("Todavía sin clave de LiveKit: la página abre, pero no conecta (ver LEEME.md).");
});

/*! rev bfb5bbb0d2d82f9f */

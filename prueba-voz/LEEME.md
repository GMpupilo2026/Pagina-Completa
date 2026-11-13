# Prueba de la voz de la clase (fase 0)

Prueba local, **fuera del sitio**: no se publica ni se commitea. Sirve para
decidir si LiveKit sirve antes de meter la llamada en `sesion.html`.

## 1. La cuenta de LiveKit (la haces tú)

1. Entra a <https://cloud.livekit.io> y crea un proyecto (el plan gratis alcanza
   para la prueba).
2. En **Settings → Keys** crea una clave. Te da tres datos: la dirección
   (`wss://….livekit.cloud`), la *API key* y el *API secret*.
3. Crea el archivo `prueba-voz/.env` con esto (git no lo ve):

   ```
   LIVEKIT_URL=wss://tu-proyecto.livekit.cloud
   LIVEKIT_API_KEY=la-api-key
   LIVEKIT_API_SECRET=el-api-secret
   ```

   **No los pegues en el chat ni en ningún otro archivo.** El secreto firma los
   pases: quien lo tenga entra a cualquier sala.

## 2. Arrancarla

```bash
npm start --prefix prueba-voz
```

Abre <http://localhost:8790> en dos computadoras de la misma red, o en dos
navegadores de la misma computadora con audífonos. Uno entra como **Profe** y
el otro como **Alumno**, en la misma sala.

Para probar desde otra computadora de la red hace falta `https` (el navegador
no da el micrófono por `http` fuera de `localhost`); lo más fácil es la segunda
prueba en la misma computadora con otro navegador.

## 3. Qué anotar en cada prueba

**Con NVDA (y si se puede, JAWS; en el celular, TalkBack o VoiceOver):**

- [ ] ¿Los atajos funcionan con NVDA en modo navegación y en modo foco?
  `Alt+M` micrófono, `Alt+Y` mano, `Alt+Q` quién está, `Alt+W` quién habla,
  `Alt+X` salir. Anotar cuál choca con el lector o el navegador (en Firefox,
  `Alt+letra` abre menús).
- [ ] ¿Se oyen los anuncios: «Entró…», «levantó la mano», «El profe te dio la
  palabra»? ¿Alguno sobra o cansa?
- [ ] ¿Los sonidos de entrar, salir y la mano se distinguen?
- [ ] Con el profe hablando, tocar **Anunciar la jugada**, con y sin «Bajar el
  volumen»: ¿se entiende la jugada?
- [ ] ¿El comando escrito (`mano`, `quién está`…) es cómodo?

**La voz:**

- [ ] ¿Se oye bien? ¿Hay eco o ruido?
- [ ] Con el celular en datos o lejos del router: ¿se corta?
- [ ] «Calidad y consumo»: anotar los kbps y los MB de una clase de 15 minutos
  (con eso se calcula el costo de una hora).

**El permiso (lo importante):**

- [ ] El alumno sin la palabra no puede encender el micrófono, ni con el botón
  ni desde la consola del navegador: el servidor de LiveKit lo rechaza.
- [ ] Al quitarle la palabra, el micrófono se apaga solo.

## Lo que esta prueba NO hace

El pase lo firma `servidor.mjs` sin preguntarle nada a la base: cualquiera que
abra la página entra como profe. En el sitio lo hará la Edge Function
`clase-voz-pase`, que comprueba la clase abierta, la relación profesor–alumno y
la verificación en dos pasos (fase 1 del plan).

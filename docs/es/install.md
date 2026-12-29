# Instalar Ribbonmark

*[In English](../en/install.md)*

Necesitas un ordenador que esté encendido mientras lees: el tuyo, un NAS o un servidor pequeño. Con la primera parte ya puedes leer en él. Lo demás puede esperar.

1. [Instálala](#1-instálala), con Docker o sin él
2. [Crea tu cuenta](#2-crea-tu-cuenta)
3. [Otros dispositivos](#3-otros-dispositivos)
4. [Actualizar](#4-actualizar)
5. [Copias de seguridad](#5-copias-de-seguridad) y [cambiar de ordenador](#cambiar-de-ordenador)
6. [Si algo va mal](#6-si-algo-va-mal)

## 1. Instálala

### Con Docker

Para x86-64 y ARM64, con [Docker](https://docs.docker.com/get-started/get-docker/) y Git. Cambia `/ruta/de/tus/obras` por una carpeta con obras, o quita la línea de `LIBRARY=…` si todavía no tienes ninguna.

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git ribbonmark
cd ribbonmark
echo "LIBRARY=/ruta/de/tus/obras" > .env
docker compose up --detach --build
```

Para la app, tu carpeta es `/library`, y solo la lee. La base de datos, los medios y las copias están en el volumen `data`. Tiene que estar en un disco de ese mismo ordenador, no en uno de red.

### Sin Docker

Para Windows, macOS y Linux, con [Node 24.11 o posterior](https://nodejs.org) y Git.

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git ribbonmark
cd ribbonmark
node scripts/read.ts
```

En Windows, en lugar de la última línea, puedes hacer doble clic en `read.cmd`.

La primera vez descarga lo que necesita y construye la app, así que tarda unos minutos. Después se abre el navegador con los primeros pasos. Deja la ventana abierta: al cerrarla, la app se para. Para volver a abrirla, haz lo mismo.

Tus datos están en `.data/reading`, dentro de esa carpeta.

## 2. Crea tu cuenta

La primera vez, la propia app te acompaña paso a paso. Si el navegador no se ha abierto solo, entra en <http://localhost:4300>.

1. **Bienvenida.** Elige el idioma y pulsa "Empezar".
2. **Tu cuenta.** Escribe tu usuario y una contraseña, dos veces. Esta primera cuenta administra la app. Con Docker, o desde otro dispositivo, pide además un código, que está en la ventana del servidor o en `docker compose logs app`. Sirve para que nadie se te adelante.
3. **Obras.** Pulsa "Elegir" para buscar la carpeta donde las tienes, o empieza sin ninguna. Con Docker, la carpeta es `/library`.
4. **Dispositivos.** Actívalo si también leerás desde el móvil o la tableta. [Más sobre esto](#3-otros-dispositivos).
5. **Copias.** Elige la hora de la de cada día.

Al final te enseña cómo ha quedado todo. Tu nombre y tu contraseña se pueden cambiar después en "Ajustes", y lo demás, en "Administración".

"Crear" importa archivos (EPUB, PDF, CBZ, DOCX, Markdown y otros) o escribe una obra nueva. [Usar Ribbonmark](using.md) explica el resto.

Si puedes, haz que otra persona también administre. Quien olvida su contraseña necesita un enlace de "Administración" → "Usuarios", y nadie más puede dárselo a la única persona que administra.

## 3. Otros dispositivos

### En tu casa

"Administración" → "Otros dispositivos" deja entrar a los dispositivos de tu red y dice qué dirección abrir en ellos. Con Docker ya pueden entrar: abre `http://` seguido de la dirección del ordenador y `:4300`.

Lo que se envía por esa red no va cifrado. Hazlo solo donde te fíes de la red.

### Una dirección segura

Los navegadores solo dejan instalar una app, guardar obras para leer sin conexión y recibir avisos si su dirección empieza por `https://`. En el ordenador que tiene Ribbonmark, `http://localhost:4300` ya cuenta como segura. Cualquier otro dispositivo necesita una de estas dos formas.

Antes de empezar, crea la primera cuenta, escribe `TRUST_PROXY=true` en el archivo `.env` y vuelve a abrir la app. Hazlo solo con un proxy tuyo delante. Sin él, cualquiera podría hacerse pasar por otra persona.

**Solo para tus dispositivos, con [Tailscale](https://tailscale.com/docs/features/tailscale-serve).** No necesita dominio ni abre nada en tu router. Instálalo en el ordenador y en cada dispositivo, con la misma cuenta. Después, en el ordenador:

```sh
tailscale serve --bg 4300
```

La primera vez te pide permitir los certificados HTTPS. Después dice la dirección, como `https://ordenador.tu-red.ts.net`. El nombre del ordenador queda escrito en un registro público de certificados, así que elige uno que no diga nada de ti.

**Para cualquiera que tenga cuenta, con tu propio dominio y [Caddy](https://caddyserver.com/docs/automatic-https).** El dominio tiene que apuntar a tu casa, y tu router tiene que enviar los puertos 80 y 443 al ordenador. Con este `Caddyfile`, Caddy consigue el certificado y lo renueva:

```text
leer.example.com

reverse_proxy 127.0.0.1:4300
```

Cualquiera en internet puede llegar a la página de entrada, así que usa contraseñas largas y mantén la app actualizada. Si usas otro proxy, tiene que enviar `X-Forwarded-For`, `X-Forwarded-Proto` y `X-Forwarded-Host`.

### Instalarla en un móvil

Abre la dirección segura. En Android, elige instalar la aplicación en el menú del navegador. En iPhone y iPad, en Safari, Compartir y luego "Añadir a pantalla de inicio": hazlo antes de descargar obras, porque si no el sistema puede borrarlas.

## 4. Actualizar

Lee antes [los cambios](../../CHANGELOG.es.md): dicen si hay que hacer algo a mano. La app copia sola la base de datos antes de cambiarla.

Con Docker:

```sh
git pull
docker compose up --detach --build
```

Sin Docker, cierra la app y:

```sh
git pull
npx pnpm install
node scripts/read.ts --update
node scripts/read.ts
```

La tercera línea pasa además todas las comprobaciones, y no cambia nada si alguna falla.

## 5. Copias de seguridad

Cada día la app hace una copia con las obras, sus medios, las cuentas y lo que lee cada persona. Guarda los últimos siete días y una de cada una de las cuatro semanas anteriores. "Administración" → "Copias de seguridad" cambia la hora y cuántas se guardan.

**Las carpetas vigiladas no están en las copias.** La app solo las lee, así que cópialas tú.

Una copia en el mismo disco no sirve si el disco se rompe. Haz una de estas cosas:

- Descarga una de vez en cuando en "Administración" → "Copias de seguridad".
- Guárdalas en otro disco. Sin Docker, escribe su carpeta en `BACKUP_DIR`, en el archivo `.env`. Con Docker, añade `- /otro/disco:/data/backups` a `volumes` en `compose.yaml`. Esa carpeta tiene que ser del usuario 1000.

Las copias no van cifradas. Guárdalas donde solo tú puedas leerlas.

### Volver a una copia

"Administración" → "Copias de seguridad" → "Restaurar", junto al día que quieras. La app se para un momento y vuelve sola. Lo que había no se borra: se aparta en una carpeta de `backups` que se llama `before-restore` y la fecha.

Si la app no se abre, sin Docker:

```sh
node scripts/restore.ts               # dice qué copias hay
node scripts/restore.ts 2026-12-20    # vuelve a esa
```

### Cambiar de ordenador

Es lo mismo que recuperarse de un disco roto. Necesitas una copia descargada de "Administración" → "Copias de seguridad": un archivo `.zip`.

1. [Instala la app](#1-instálala) en el ordenador nuevo y crea una cuenta. Solo sirve para esto: las de la copia ocuparán su lugar.
2. Descomprime el archivo. Dentro hay una carpeta con una fecha, como `2026-12-20`, y otra que se llama `media`.
3. Pon las dos en la carpeta de las copias.

   Sin Docker es `.data/reading/backups`. Si ya hay una carpeta `media`, júntalas.

   Con Docker, desde la carpeta de `compose.yaml` y con lo descomprimido en `copia`:

   ```sh
   docker compose cp copia/. app:/data/backups/
   docker compose exec --user root app chown -R node:node /data/backups
   ```

4. En "Administración" → "Copias de seguridad", elige "Restaurar" junto a esa fecha.
5. Entra con tu nombre y tu contraseña de siempre.

Las carpetas que vigilabas también tienen que estar en el ordenador nuevo. Si su ruta es otra, añádelas de nuevo en "Administración" → "Carpetas vigiladas".

## 6. Si algo va mal

- **La página no se abre.** Mira la ventana de la app, o `docker compose logs app`. Si dice que la dirección está en uso, otro programa tiene el puerto 4300. Escribe `PORT=4301` en `.env`, o cambia el primer número de `ports` en `compose.yaml`.
- **Otro dispositivo no puede entrar.** Los dos tienen que estar en la misma red. En Windows, permite Node en las redes privadas cuando pregunte el cortafuegos.
- **Con Docker no aparece una carpeta.** La app solo ve lo que está en `volumes`.
- **Una obra no ha cambiado.** "Administración" → "Carpetas vigiladas" → "Revisar ahora" las lee otra vez.
- **Cualquier otra cosa.** "Administración" → "Registro" dice qué ha pasado. Después [abre una incidencia](https://github.com/TermiSenpai/ribbonmark/issues/new/choose).

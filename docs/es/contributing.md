# Colaborar en Ribbonmark

*[In English](../en/contributing.md)*

Gracias por tu ayuda. Correcciones, traducciones, ideas y avisos de errores son bienvenidos, en castellano o en inglés. Al participar aceptas el [código de conducta](code-of-conduct.md).

- **Algo falla**: abre una incidencia con los pasos para repetirlo. Si es un problema de seguridad, sigue [estos pasos](security.md).
- **Quieres algo nuevo**: abre una incidencia antes de escribirlo. Así nadie trabaja en algo que no encaja.
- **La quieres en tu idioma**: [tradúcela](translating.md). No hace falta saber programar.
- **Quieres obras de otro sitio**: [escribe una extensión](extensions.md), en un repositorio tuyo.

## Preparar el proyecto

Necesitas [Node 24.11 o posterior](https://nodejs.org), pnpm 11 y Git.

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git
cd ribbonmark
pnpm install
pnpm dev
```

Abre <http://localhost:4310> y entra con `admin` y `admin`. Esta versión tiene obras inventadas para probar, y sus datos están en `.data/dev`: borra esa carpeta para empezar de nuevo.

Antes de enviar un cambio:

```sh
pnpm check
```

Comprueba los tipos, el formato, los estilos, los límites entre paquetes y las pruebas. `pnpm lint:fix` corrige el formato. `pnpm vitest run <archivo>` pasa una sola prueba.

Lo que depende del service worker, como leer sin conexión, no funciona en `pnpm dev`. Pruébalo con `pnpm read`.

## Cómo está hecha

[CLAUDE.md](../../CLAUDE.md) describe, en inglés, la arquitectura y las reglas que es fácil romper. Está escrito para un asistente, pero también es el mejor resumen para una persona. Estas son las que más importan:

- **Cada paquete tiene un trabajo.** `packages/ui` solo dibuja, `packages/reader` no pide nada a la red y los importadores no escriben en la base de datos. `pnpm check` falla si un paquete llega adonde no debe.
- **La interfaz no se toca de paso.** Cámbiala por algo nuevo, por un fallo visual o de accesibilidad, o por un diseño acordado en una incidencia.
- **Los colores y las medidas salen de `design/tokens.json`**, y los tamaños van en `rem`, para que todo crezca con la pantalla.
- **Ningún texto se escribe en el código.** Va en `es.json` y en `en.json`, en los dos a la vez.
- **Lo que alguien no puede ver no existe para esa persona.** Cada ruta del servidor dice quién puede usarla.

## Enviar un cambio

1. Escribe una prueba que falle sin tu cambio. Para un error, es la que lo repite.
2. Haz una sola cosa en cada pull request.
3. Si es algo que se ve, míralo en un móvil y en una pantalla grande, en claro y en oscuro, y solo con el teclado. Adjunta una imagen.
4. Escribe el código, los comentarios y los commits en inglés. Un commit empieza por su tipo: `feat:`, `fix:`, `docs:`, `refactor:` o `test:`.
5. Si cambias lo que dice una guía, cámbialo en los dos idiomas: [docs/en](../en) y [docs/es](.) tienen los mismos archivos, con los nombres de los botones en cada idioma.
6. Si le importa a quien usa la app, añade una línea en "Unreleased" de [CHANGELOG.md](../../CHANGELOG.md) y la misma en "Sin publicar" de [CHANGELOG.es.md](../../CHANGELOG.es.md).

Los archivos de prueba usan obras inventadas o de dominio público, nunca las de otra persona.

## Lo que no entra

Extensiones de fuentes no autorizadas, enlaces a ellas, o código que se salte DRM, pagos o protecciones contra bots. Ponen en riesgo al proyecto y a quienes participan en él.

## Publicar una versión

Para quienes mantienen el proyecto: cambia el nombre de "Unreleased" y de "Sin publicar" en los dos archivos de cambios por el número y la fecha, como `## 1.2.0 (2027-01-15)`, y sube una etiqueta `v1.2.0`. Se pasan las comprobaciones y después se publican la imagen y las notas.

## Licencia

Tu colaboración se publica con la [licencia MIT](../../LICENSE) del proyecto.

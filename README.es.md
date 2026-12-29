<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/logo/wordmark-on-dark.svg">
  <img src="design/logo/wordmark-on-light.svg" alt="Ribbonmark" height="56">
</picture>

[English](README.md) | **Castellano**

# Tus novelas, cómics y manga, en tu propio servidor

Ribbonmark es una app web para leer obras con imágenes, GIF, vídeo y audio, desde un solo capítulo hasta una serie de cientos. Funciona en tu ordenador o en tu servidor, lees desde cualquier dispositivo y no envía nada sobre ti a nadie.

[![Comprobaciones](https://github.com/TermiSenpai/ribbonmark/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/TermiSenpai/ribbonmark/actions/workflows/check.yml)

![La página de inicio: la obra que estás leyendo, cómo continuar las demás y tus listas](docs/images/home.es.webp)

| Inicio | Biblioteca | Lector |
| :-: | :-: | :-: |
| <img src="docs/images/phone-home.es.webp" alt="La página de inicio en un móvil" width="230"> | <img src="docs/images/phone-library.es.webp" alt="La biblioteca en un móvil, con sus portadas" width="230"> | <img src="docs/images/phone-reader.es.webp" alt="Un capítulo en un móvil, con una imagen entre sus párrafos" width="230"> |

Las obras de las imágenes son inventadas y vienen con la versión de desarrollo.

## Qué hace

**Leer**

- Recuerda por dónde ibas, hasta la línea o la página, en todos tus dispositivos.
- Novelas, cómics, manga, tiras verticales y PDF, con desplazamiento o por páginas.
- Imágenes, galerías, vídeo y sonido dentro del texto, con cartas, chats y otros bloques para contar la historia.
- Resaltados, notas y marcadores, que vuelven a encontrar su sitio cuando cambia el texto.
- Lectura en voz alta, modos claro y oscuro, y ajustes para quien necesita otra letra, más contraste o menos movimiento.
- Sin conexión: instálala, descarga obras y sigue leyendo.

**Guardar tus obras**

- Vigila una carpeta sin tocarla, o importa EPUB, PDF, CBZ, DOCX, Markdown y otros.
- Escribe en su editor, con borradores e historial.
- Listas, series, filtros y búsqueda dentro del texto, para una obra o para miles.
- Todo se puede exportar.

**Compartirla en casa**

- Cada persona tiene su cuenta, su progreso y las bibliotecas que puede ver.
- Copias de seguridad diarias, que se restauran desde la app.
- Tu biblioteca también se abre en otras apps de lectura, con OPDS.

Está en castellano y en inglés, y [cualquier otro idioma](docs/es/translating.md) es un solo archivo.

## Pruébala

Con [Node 24.11 o posterior](https://nodejs.org) y Git:

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git
cd ribbonmark
node scripts/read.ts
```

En Windows puedes hacer doble clic en `read.cmd` en lugar de la última línea. La primera vez lo prepara todo y abre el navegador, donde la app te acompaña paso a paso.

[La guía de instalación](docs/es/install.md) tiene lo demás: Docker, leer desde el móvil, actualizaciones y copias de seguridad.

## Guías

| Para | Lee |
| --- | --- |
| Ponerla en un ordenador, actualizarla y guardar copias | [Instalar](docs/es/install.md) |
| Saber lo que puede hacer | [Usarla](docs/es/using.md) |
| Escribir una obra en una carpeta | [Formato de una carpeta](docs/es/folder-format.md) |
| Traer obras de otro sitio | [Escribir una extensión](docs/es/extensions.md) |
| Tenerla en tu idioma | [Traducir](docs/es/translating.md) |
| Avisar de un fallo o cambiar el código | [Colaborar](docs/es/contributing.md) |
| Avisar de un problema de seguridad | [Seguridad](docs/es/security.md) |
| Saber qué hay de nuevo | [Cambios](CHANGELOG.es.md) |

## Extensiones y derechos

Las extensiones traen obras de otros sitios. Este repositorio solo tiene las de estándares abiertos y las de obras de dominio público. No incluye, enlaza ni recomienda extensiones de fuentes no autorizadas, ni código que se salte DRM, pagos o protecciones contra bots. Usa la app con obras que tengas derecho a leer.

## Licencia

[MIT](LICENSE). Las portadas y los dibujos de las obras inventadas se hicieron para este proyecto, algunos con un generador de imágenes.

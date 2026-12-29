# Ribbonmark

*[In English](README.md)*

Una app web propia para leer novelas con imágenes, GIF, vídeo y audio, desde un solo capítulo hasta una serie larga. También lee cómics, manga, tiras verticales y PDF. Funciona en tu ordenador o en tu servidor, y lees desde cualquier dispositivo.

- **Recuerda por dónde ibas**, hasta la línea o la página, en todos tus dispositivos. En el lector, desplazarse solo desplaza.
- **Medios dentro del texto**: imágenes, galerías, vídeo y sonido, con cartas, chats y otros bloques para contar la historia.
- **Tus obras como las tengas**: vigila una carpeta sin tocarla, importa EPUB, PDF, CBZ, DOCX, Markdown y otros, o escribe en su editor. Todo se puede exportar.
- **Resaltados, notas y marcadores**, que vuelven a encontrar su sitio cuando cambia el texto.
- **Una biblioteca para una obra o para miles**, con listas, series, filtros y búsqueda dentro del texto.
- **Sin conexión**: instálala, descarga obras y sigue leyendo.
- **Para varias personas**, cada una con su cuenta, su progreso y las bibliotecas que puede ver.
- **Lectura en voz alta**, estadísticas privadas, modos claro y oscuro, y ajustes para quien necesita otra letra, más contraste o menos movimiento.
- **En castellano e inglés.** [Cualquier otro idioma](TRANSLATING.md) es un solo archivo.

No envía nada sobre ti a nadie: no hay telemetría.

## Pruébala

Con [Node 24.11 o posterior](https://nodejs.org) y Git:

```sh
git clone <dirección de este repositorio> ribbonmark
cd ribbonmark
node scripts/read.ts
```

En Windows puedes hacer doble clic en `read.cmd` en lugar de la última línea. La primera vez lo prepara todo y abre el navegador, donde la app te acompaña paso a paso: tu usuario y contraseña, tus obras, tus dispositivos y tus copias. [Instalar Ribbonmark](docs/install.es.md) lo explica paso a paso, también con Docker, y cómo leer desde el móvil, actualizarla, y guardar y recuperar copias.

## Más información

El resto de las guías está en inglés.

- [Instalar Ribbonmark](docs/install.es.md)
- [Usar Ribbonmark](docs/using.md): personas, lectura sin conexión, catálogos, formato de una carpeta
- [Escribir una extensión](docs/extensions.md)
- [Traducirla](TRANSLATING.md)
- [Colaborar](CONTRIBUTING.md)
- [Cambios](CHANGELOG.md)
- [Seguridad](SECURITY.md)

## Extensiones y derechos

Las extensiones traen obras de otros sitios. Este repositorio solo tiene las de estándares abiertos y las de obras de dominio público. No incluye, enlaza ni recomienda extensiones de fuentes no autorizadas, ni código que se salte DRM, pagos o protecciones contra bots. Usa la app con obras que tengas derecho a leer.

## Licencia

[MIT](LICENSE)

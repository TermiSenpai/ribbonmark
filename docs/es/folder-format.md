# Formato de una carpeta

*[In English](../en/folder-format.md)*

Cómo se escribe una obra fuera de la app, para vigilar su carpeta o importarla. También es lo que da la app cuando exporta una obra como carpeta.

```text
mi-novela/
  work.yaml          título, autoría, sinopsis, idioma, avisos de contenido, serie
  cover.jpg
  01-primer-capitulo.md
  media/
```

Los capítulos son archivos Markdown, ordenados por el número con el que empieza su nombre. La primera línea, `# Título`, es el título del capítulo. Ribbonmark nunca escribe en estas carpetas.

## Los datos de la obra

`work.yaml` solo necesita un `title`. En los cómics, `kind` es `comic`, `manga` o `webtoon`; `readingProfile` es `paged` para páginas o `strip` para una tira vertical, y `readingDirection: rtl` es el sentido japonés. Un capítulo que se lee de otra forma lo dice al principio de su archivo, antes del título, entre dos líneas `---`: `readingProfile: paged`. Una obra que pertenece a una serie lleva `series` y `seriesNumber`; `year`, `ageRating` y `originalTitle` también se muestran si están.

## Más allá del Markdown habitual

| Para escribir | Usa |
| --- | --- |
| Un cambio de escena | `***` |
| Una imagen, un GIF, un vídeo o un sonido | `![Descripción](media/archivo.ext "Pie")`; la extensión decide cuál es |
| La imagen fija y los subtítulos de un vídeo | Archivos con su mismo nombre: `storm.mp4`, `storm.jpg`, `storm.vtt` |
| Una nota al pie | `texto[^1]`, y `[^1]: La nota` al final |
| Quién cuenta el capítulo | `## POV: Nombre` como primer encabezado; se ve en el índice |
| Un bloque especial | `:::letter`, cerrado con `:::`. También `system`, `chat`, `verse`, `spoiler`, `details`, `author-note` y `gallery` |
| El título de un bloque | `:::letter[Carta sin enviar]` |
| Una imagen más grande | Ponla dentro de `:::wide`, o de `:::plate` para todo el ancho de la página |

Una imagen puede llevar el texto que tiene escrito dentro, para buscarlo y leerlo en voz alta: ponla dentro de `:::media{text="Lo que dice"}`.

En un `chat`, cada línea empieza con el nombre en negrita: `**Ana:** ¿Estás ahí?`. Si hablan dos, cada persona tiene un lado.

# Escribir una extensión

*[In English](../en/extensions.md)*

Una extensión enseña a Ribbonmark a encontrar obras en otro sitio: un servidor tuyo, una biblioteca pública, una web que ofrece sus propias obras. Las encuentra y dice dónde están. La app hace lo demás: las descarga, las enseña a quien las añade y las guarda como cualquier otra importación.

Escribe una solo para obras que tengas derecho a leer allí. Este proyecto no incluye, enlaza ni recomienda extensiones de fuentes no autorizadas, ni código que se salte DRM, pagos o sistemas contra bots.

## La primera

1. Copia [extensions/template.js](../../extensions/template.js) y [extensions/extension.d.ts](../../extensions/extension.d.ts) a una carpeta tuya. El segundo es solo para tu editor: con él sabe lo que hay y avisa de los errores.
2. Cambia el `id`, el `name` y los poemas.
3. En la app, "Administración" → "Extensiones" → el menú junto a "Añadir repositorio" → "Instalar desde un archivo". Actívala.
4. "Crear" → "Buscar en un catálogo" la muestra.

Para probar un cambio, instala el archivo otra vez. No hay que reiniciar nada.

## Qué es

Un archivo `.js`, de hasta 1 MB, que exporta un `manifest` y algunas funciones. No puede importar nada: si usa una biblioteca de código, tiene que estar dentro del mismo archivo.

```js
export const manifest = {
  id: "org.example.library",
  name: "Example library",
  version: "1.0.0",
  api: 1,
  description: "Its novels, that are free to read.",
  hosts: ["library.example.org"],
};
```

| Campo | Qué es |
| --- | --- |
| `id` | Dos o más palabras en minúscula con puntos entre ellas. Es el mismo en todas las versiones, y dice cuál se está actualizando |
| `version` | Tres números. Un repositorio ofrece una actualización cuando es mayor |
| `api` | La versión de este contrato: `1` |
| `hosts` | Adónde puede ir. `*.example.org` es todo lo que cuelga de él. No valen direcciones de una red, como `192.168.1.5` |
| `settings` | Lo que tiene que escribir quien administra, explicado más abajo |
| `language` | El idioma de su nombre, su descripción y sus ajustes. Si no se dice, inglés |
| `translations` | Los mismos textos en otros idiomas, explicados más abajo |

## Funciones

Pueden ser `async`. Cada una recibe lo que se le pide y los valores de los ajustes. Si algo va mal, deja que lance el error: la app dice que la extensión ha fallado.

| Función | Recibe | Da |
| --- | --- | --- |
| `browse` | `{ path, next }` | Una página. `path` es el `id` de una sección, o null para la primera página |
| `search` | `{ text, next }` | Una página |
| `getWork` | `{ work }` | Lo que se sabe de una obra |
| `listChapters` | `{ work }` | `[{ id, title }]`, en el orden en que se leen |
| `getChapter` | `{ work, chapter }` | `{ html, baseUrl }`, o `{ pages }` con las direcciones de sus imágenes |
| `getAccess` | `{ url }` | `{ headers, auth }` que acompañan a un archivo o una imagen, si el sitio los pide |

`getWork` hace falta siempre, y al menos una de `browse` y `search`. `listChapters` y `getChapter` van juntas.

**Una página** es `{ sections, works, next }`, y todo es opcional. Una sección es `{ id, title, text }`. Una obra es `{ id, title, authors, cover, text }`. Cuando `next` no está vacío, la app ofrece ver más y vuelve a llamar con él.

**Los `id` son tuyos**: cualquier cosa de hasta 2000 caracteres, como una dirección. La app solo los devuelve. El de un capítulo tiene que ser siempre el mismo, porque los capítulos nuevos son los que tienen un `id` que no se ha visto.

**Una obra llega de una de dos formas.** Con `files: [{ url, name, size }]`, se importa uno de ellos; el final de `name` dice qué es. Sin archivos, se importan sus capítulos. Solo estas se pueden seguir, para que los capítulos nuevos lleguen solos. `getWork` también puede dar `synopsis`, `language`, `kind`, `status` y `tags`; [extension.d.ts](../../extensions/extension.d.ts) tiene sus valores.

**Un capítulo** da su `html` como está. La app lo limpia, toma el título de su encabezado y descarga sus imágenes, vídeos y sonidos. `baseUrl` es desde donde parten sus direcciones.

## Con qué cuenta

JavaScript, y:

| | |
| --- | --- |
| `fetch(url, { method, headers, body, auth })` | Como el de un navegador, con `status`, `ok`, `url`, `headers`, `text()` y `json()`. Los métodos son `GET`, `HEAD`, `POST` y `PROPFIND` |
| `parseHtml(text)`, `parseXml(text)` | Un árbol de `{ name, attributes, children }`. En XML, `dc:title` es `title` |
| `find(node, name)` | Todos los elementos con ese nombre, por profundos que estén |
| `textOf(node)` | Su texto, con espacios simples |
| `resolveUrl(address, base)` | La dirección completa de un enlace, o nada si no tiene sentido |

```js
export async function browse() {
  const page = await fetch("https://library.example.org/novels");
  if (!page.ok) throw new Error(`HTTP ${page.status}`);
  const works = find(parseHtml(await page.text()), "article").map((article) => {
    const [link] = find(article, "a");
    const [picture] = find(article, "img");
    return {
      id: resolveUrl(link.attributes.href, page.url),
      title: textOf(link),
      cover: picture && resolveUrl(picture.attributes.src, page.url),
    };
  });
  return { works };
}
```

No tiene la página, temporizadores, `Intl`, `import`, archivos ni memoria entre dos llamadas. No puede ver la biblioteca, las notas ni lo que lee nadie.

## Ajustes

```js
settings: [
  { type: "address", key: "address", label: "Address of the server", required: true },
  { type: "text", key: "user", label: "User" },
  { type: "password", key: "password", label: "Password" },
  { type: "switch", key: "finished", label: "Only finished works" },
  { type: "choice", key: "order", label: "Order", options: [{ value: "new", label: "Newest first" }] },
]
```

Cada uno puede llevar un `help`. Con un `address`, la extensión puede ir a lo que se escriba en él, también dentro de la red de casa: es la única forma de entrar en ella. Mientras uno `required` está vacío, la extensión no se usa. Las contraseñas se guardan en la base de datos de la app y en sus copias, así que pide una creada para la app si el sitio lo permite.

## Idiomas

Cada persona ve la extensión en el idioma que ha elegido para la app, si está. Si no, en inglés, o como se escribió.

```js
language: "en",
translations: {
  es: {
    name: "Biblioteca de ejemplo",
    description: "Sus novelas, que se leen gratis.",
    settings: { order: { label: "Orden", options: { new: "Lo último primero" } } },
  },
},
```

## Límites

| | |
| --- | --- |
| Tiempo | 60 segundos por llamada, y 5 de ellos trabajando |
| Memoria | 64 MB |
| Peticiones | 100 por llamada. Después de 40 seguidas al mismo sitio, 5 por segundo |
| Redirecciones | 5, y cada una tiene que estar permitida también |

Las peticiones llevan el nombre de la app y no guardan cookies. Una extensión no puede hacerse pasar por un navegador.

## Un repositorio

Es un archivo JSON en cualquier servidor web, con una lista de extensiones. Quien administra añade su dirección, y la app busca versiones nuevas una vez al día. Una versión que pide ir a más sitios lo dice antes de instalarse.

```json
{
  "name": "Example",
  "extensions": [
    {
      "id": "org.example.library",
      "name": "Example library",
      "version": "1.0.0",
      "description": "Its novels, that are free to read.",
      "hosts": ["library.example.org"],
      "url": "library.js",
      "sha256": "…"
    }
  ]
}
```

`id` y `version` tienen que ser los del manifiesto. `url` parte de la dirección de la lista. `sha256` es el del archivo, para que nadie lo cambie por el camino: `sha256sum library.js`, o `Get-FileHash library.js` en PowerShell, en minúsculas.

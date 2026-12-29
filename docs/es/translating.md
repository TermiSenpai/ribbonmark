# Traducir Ribbonmark

*[In English](../en/translating.md)*

No hace falta saber programar. Los textos de la app están en un archivo por idioma, en [packages/i18n/src/locales](../../packages/i18n/src/locales). El castellano (`es.json`) se escribe primero y el inglés (`en.json`) siempre está completo, así que traduce desde el que mejor conozcas.

Una traducción puede entrar antes de estar terminada. Lo que aún no dice se muestra en inglés, y la app indica junto a su nombre cuánto está traducido.

## Empezar o continuar un idioma

1. Copia `en.json` con el código de tu idioma: `fr.json`, `pt-BR.json`, `de.json`. Si ya está, continúalo.
2. Cambia solo lo que va entre comillas a la derecha de cada línea. Los nombres de la izquierda dicen dónde se usa el texto: `library.empty` es lo que dice la biblioteca cuando no tiene nada.
3. Borra las líneas que no hayas traducido, o déjalas como `""`. Un texto que se queda en inglés cuenta como traducido.
4. Envía un pull request. En GitHub, el lápiz de la parte superior del archivo lo hace desde el navegador.

El idioma nuevo aparece solo en la app. No hay que cambiar nada más.

## Reglas de los textos

- **Deja como está lo que va entre `{{` y `}}`.** La app pone ahí un nombre o un número. Puedes moverlo dentro de la frase: `"{{count}} capítulos de {{title}}"`.
- **Los plurales tienen una línea por forma**, con la terminación `_one`, `_few`, `_many` u `_other`. Escribe las formas que tenga tu idioma, y siempre `_other`. [Esta tabla](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html) dice cuáles son. El inglés tiene dos, el castellano tres, el japonés una y el polaco cuatro.
- **Los botones dicen lo que hacen**, con un verbo y pocas palabras: "Guardar cambios", no "Aceptar".
- **Los errores dicen qué ha pasado y qué hacer.** No culpan ni piden perdón.
- **Solo la primera letra de un título es mayúscula**, salvo que tu idioma pida más.
- **Habla a una sola persona, con cercanía y respeto.** El castellano usa "tú". Si la forma cambia con el género, busca una frase que no lo necesite.
- **Ribbonmark no se traduce**, ni tampoco EPUB, PDF, CBZ, Markdown u OPDS.

## Glosario

Lo mismo se llama igual en toda la app.

| Castellano | Inglés | Qué es |
| --- | --- | --- |
| Obra | Work | Todo lo que se lee: una novela, un relato, un cómic. Un relato de un capítulo también es una obra, así que evita "libro" |
| Capítulo | Chapter | Una parte de una obra que se abre y se lee |
| Volumen | Volume | Un grupo de capítulos de la misma obra, como los tomos de un manga |
| Serie | Series | Varias obras que van una detrás de otra |
| Tira vertical | Vertical strip | Páginas una debajo de otra sin hueco, como en un webtoon |
| Borrador | Draft | Lo que se está escribiendo. Quien lee no lo ve hasta que se publica |
| Biblioteca | Library | Un grupo de obras, que unas personas pueden ver y otras no |
| Lista | List | Obras que una persona reúne para sí misma |
| Resaltado | Highlight | Texto marcado con un color |
| Marcador | Bookmark | Un sitio que se guarda para volver a él |
| Copia de seguridad | Backup | La copia diaria de todos los datos |
| Extensión | Extension | Un programa que encuentra obras en otro sitio |
| Catálogo | Catalog | La lista de obras que ofrece otro sitio |

Si tu idioma tiene dos palabras buenas para algo, elige una y dilo en el pull request, para que lo sepa quien venga después.

## Verlo en la app

Esta parte necesita [Node y pnpm](contributing.md#preparar-el-proyecto).

- `pnpm dev` abre la app con obras inventadas. Elige tu idioma en "Ajustes" → "Apariencia".
- `pnpm vitest run packages/i18n` dice si se ha perdido un valor, si un nombre está mal o si falta un plural. También se pasa en cada pull request.
- En esa versión hay además dos idiomas inventados. `en-XA` tiene textos largos, y enseña lo que se corta o no se puede traducir. `ar-XB` va de derecha a izquierda. Si tu idioma no cabe en algún sitio, dínoslo en lugar de recortar la frase.

## Los textos de las extensiones

Cada extensión lleva sus textos dentro de su archivo. [Escribir una extensión](extensions.md) lo explica.

## Las guías

Están en [docs/en](../en) y [docs/es](.), con los mismos archivos. Otro idioma es otra carpeta con esos nombres. Cuesta más mantenerlas al día que la app, así que empieza por la app.

## Para quienes mantienen el proyecto: Weblate

[Weblate](https://weblate.org) permite traducir en el navegador. Aún no está conectado. Para conectarlo, crea un componente con estos valores:

| Campo | Valor |
| --- | --- |
| Formato de archivo | i18next JSON file v4 |
| Máscara de archivos | `packages/i18n/src/locales/*.json` |
| Archivo del idioma base monolingüe | `packages/i18n/src/locales/es.json` |
| Plantilla para traducciones nuevas | Vacío |
| Idioma de origen | Castellano |

El formato no tiene sitio para una nota junto a cada texto. El nombre del texto tiene que decir dónde se usa.

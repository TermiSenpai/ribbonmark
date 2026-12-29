# Usar Ribbonmark

*[In English](../en/using.md)*

Lo que hace la app y no se ve a primera vista. Para ponerla en un ordenador, lee [Instalar Ribbonmark](install.md).

- [Personas](#personas)
- [Sin conexión](#sin-conexión)
- [Importar y exportar](#importar-y-exportar)
- [Catálogos y extensiones](#catálogos-y-extensiones)
- [Desde otras apps de lectura](#desde-otras-apps-de-lectura)
- [Tus datos](#tus-datos)

## Personas

"Administración" → "Usuarios" crea un enlace para cada persona que invites. Con él elige su nombre y su contraseña. El rol dice qué puede hacer: administrar, editar, leer, o leer solo lo adecuado a su edad. Lo que cada persona lee, anota y elige es suyo, y nadie más lo ve en la app.

Quien olvida su contraseña necesita un enlace nuevo, desde "Usuarios". Haz que otra persona también administre: nadie más puede dárselo a la única que lo hace.

## Sin conexión

"Descargar", en la ficha de una obra, la guarda en ese dispositivo, entera o por capítulos. "Descargas" dice lo que hay y libera espacio. Lo que lees, anotas y eliges sin conexión espera en el dispositivo y llega al servidor cuando vuelve. Si has leído más en otro dispositivo, el lector pregunta antes de llevarte allí.

En iPhone y iPad, instala antes la app: en Safari, Compartir y luego "Añadir a pantalla de inicio". Si no, el sistema puede borrar lo descargado.

"Ajustes" → "Avisos" los activa en cada dispositivo: capítulos nuevos, descargas terminadas, importaciones con problemas y un recordatorio de lectura. Van cifrados por el servicio de avisos de tu navegador (Google, Mozilla, Apple o Microsoft). Hasta que alguien los activa, no se envía nada.

## Importar y exportar

"Crear" → "Importar archivos" acepta archivos EPUB, PDF, CBZ, DOCX, Markdown, TXT y HTML, imágenes, archivos ZIP que los contengan o una carpeta entera. Antes de que nada entre en la biblioteca puedes unir, dividir, renombrar o descartar capítulos y corregir los datos. Si la obra ya está, puedes reemplazarla y conservar tu progreso y tus notas.

Las páginas de un PDF se guardan como imágenes, con su texto para buscar en él. Las imágenes sueltas son las páginas de un cómic, con un capítulo por carpeta; si hay un `ComicInfo.xml`, se lee.

El menú de una obra la exporta como EPUB 3, como CBZ si está hecha de imágenes, como una [carpeta de Markdown](folder-format.md) o como una copia completa para importarla en otro Ribbonmark. Los libros con DRM no son compatibles.

## Catálogos y extensiones

"Crear" → "Buscar en un catálogo" encuentra obras en otro servidor, en tu propia nube o en una biblioteca pública, y las trae con la misma revisión que un archivo. Las obras que se publican por capítulos se pueden seguir: los nuevos se añaden solos.

Los catálogos vienen de extensiones, que están apagadas hasta que alguien las activa en "Administración" → "Extensiones". Hay tres incluidas: catálogos OPDS, carpetas WebDAV (Nextcloud, un NAS) y una de muestra con poemas de dominio público. Se pueden añadir otras desde un archivo o desde un repositorio. Una extensión es código escrito por otra persona, así que cada una funciona encerrada: solo llega a las direcciones que declara y a las que escribas tú, nunca a tu biblioteca, a tus archivos ni al resto de la red de tu casa. Aun así, instala solo las que conozcas y úsalas con obras que tengas derecho a leer.

[Escribir una extensión](extensions.md) explica cómo hacer una.

## Desde otras apps de lectura

"Ajustes" → "Cuenta y sesiones" → "Crear una clave" da la dirección y la clave para leer tu biblioteca en cualquier app que conozca OPDS, también en un lector de tinta electrónica. El usuario es tu nombre en Ribbonmark. Cada app tiene su propia clave, que se puede borrar sin cambiar tu contraseña, y solo ve lo que ves tú. Lo que leas en ellas no vuelve aquí.

## Tus datos

"Ajustes" → "Privacidad y datos" descarga tu progreso, tus notas, tus listas y tus ajustes en un archivo, y los lleva a otro Ribbonmark. Las obras se reconocen por su título y sus autores, así que añádelas allí primero. El historial de lo que lees se puede apagar o borrar en ese mismo sitio; tu posición en cada obra se conserva.

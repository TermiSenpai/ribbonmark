# Plan de desarrollo

Fecha: 28 de diciembre de 2026. Parte del [documento de diseño](../specs/2026-12-28-reader-app-design.md), que sigue siendo la fuente de las decisiones. Aquí se decide el orden, el contenido de cada fase y cuándo se da por hecha.

El [plan del MVP](2026-12-28-mvp-plan.md) sigue vigente como descripción detallada del lector, el inicio y la creación. **El orden de trabajo es el de este documento.**

Todas las fases están hechas en la versión de desarrollo. Lo que falta para publicar la 1.0 está en la fase 11 y en las decisiones del autor (§9).

## 1. Forma de trabajar

- **Cada fase deja algo que se puede usar**, y al cerrarla se puede pasar a la versión de lectura con `pnpm read:update`.
- **Cada tarea entra completa:** código, pruebas, textos en castellano y documentación afectada.
- **Primero la prueba** en lo que tiene reglas: esquemas, posición, importadores, notas y conflictos.
- **Primero el dibujo.** Lo que no está en `UI.pen` se dibuja allí con los componentes existentes antes de programarlo, solo en oscuro.
- **La interfaz se construye una vez.** `packages/ui` sale de `UI.pen` y de `design/tokens.json`. Después solo se toca por una función nueva, un fallo visual o de accesibilidad, o un cambio de diseño pedido.
- **El modo claro sale de los tokens.** Cada pantalla se comprueba en los dos modos.
- **Se prueba con obras inventadas.** La novela del autor solo se mira, y su avance de lectura no se toca.

Una tarea está hecha cuando:

1. `pnpm check` pasa: tipos, lint, estilos, límites entre paquetes y pruebas.
2. Funciona con teclado y a 390, 834 y 1440 px de ancho, en claro y oscuro, también en la versión compilada.
3. No hay textos, colores ni medidas escritos a mano en el código.
4. Toda consulta de datos de lectura recibe el usuario, aunque hoy solo haya uno.

## 2. Herramientas

Instaladas juntas y probadas el 28 de diciembre de 2026 en Windows con Node 24.16.

| Pieza | Versión | Comprobado |
|---|---|---|
| TypeScript | 7.1 | Compila en modo estricto |
| React, Vite, Vitest | 19.3, 8.4, 5.1 | Se instalan sin conflictos |
| Fastify, Zod, `fastify-type-provider-zod` | 5.12, 4.6, 7.0 | Valida, rechaza datos incorrectos y genera OpenAPI |
| SQLite: `better-sqlite3`, Drizzle | 13.2, 0.45 | Lee y escribe; FTS5 encuentra «canción» buscando «cancion» |
| Argon2id: `@node-rs/argon2` | 2.2 | Cifra y verifica |
| i18next, `react-i18next` | 27.2, 18.0 | Se instalan sin conflictos |
| Biome | 2.6 | Se ejecuta con esta instalación |
| Stylelint | 18.3 | Detecta un color escrito a mano |
| dependency-cruiser | 18.9 | Detecta que `ui` importe de la API |

Dos cosas que condicionan el plan:

- **Lint con Biome, no con ESLint.** `typescript-eslint` solo admite TypeScript anterior a la 6.1. Biome cubre lint y formato; Stylelint y dependency-cruiser vigilan los tokens y los límites.
- **`better-sqlite3` no se compila.** Trae un binario para cada sistema, y `pnpm-workspace.yaml` impide que pnpm lo compile otra vez: sin un compilador de C++, la instalación y la imagen Docker fallarían.

## 3. Orden general

| Fase | Resultado para quien la usa | Estado |
|---|---|---|
| **0. Leer la novela** | La carpeta enlazada se lee con ajustes y sin perder el sitio | Hecha |
| **1. Lector multimedia** | Imágenes, GIF, vídeo, audio y bloques de la historia, con su visor y su índice | Hecha |
| **2. Marcadores y notas** | Se subraya, se anota y se vuelve a cada punto, aunque el texto cambie | Hecha |
| **3. Biblioteca** | Inicio con carrusel, biblioteca, ficha completa, listas y búsqueda con muchas obras | Hecha |
| **4. Crear** | Se enlaza una carpeta o se escribe una obra multimedia dentro de la app | Hecha |
| **5. Importar y exportar** | EPUB, TXT, Markdown, HTML y DOCX entran; EPUB y Markdown salen | Hecha |
| **6. Páginas y cómic** | Novela por páginas; manga, cómic, tira vertical y PDF | Hecha |
| **7. Actividad y ajustes** | Tiempo, historial, objetivos, lectura en voz alta y todos los ajustes | Hecha |
| **8. Cuentas y otros dispositivos** | Se lee desde el móvil y cada persona tiene lo suyo; Docker | Hecha, salvo probar la imagen Docker |
| **9. Sin conexión** | App instalable, descargas, sincronización y avisos | Hecha, salvo probarla en un móvil real |
| **10. Extensiones** | OPDS y fuentes aisladas | Hecha, salvo probarla con servidores ajenos |
| **11. Versión 1.0** | Accesibilidad auditada, inglés, guías y publicación | Hecha, salvo publicar la versión 1.0; el repositorio ya es público |

**Por qué este orden**

- **Las cuentas van al final**, por decisión del autor: no hacen falta para probar ni para la interfaz. Retrasarlas no obliga a rehacer nada, porque los datos de lectura ya guardan a qué usuario pertenecen.
- **Mientras no hubo cuentas, la app solo atendía a este ordenador.** Abrirla a la red sin contraseña habría dejado la biblioteca a la vista de cualquiera conectado a ella. Por eso leer desde el móvil llegó con la fase 8.
- **El lector va primero** porque es lo más importante para el autor y su novela ya lleva imágenes.
- **La biblioteca va antes que crear** para tener dónde poner las obras nuevas.
- **Sin conexión va después de las cuentas**: instalar la app en un móvil exige una conexión segura.
- Las fases 5, 6 y 7 no dependen entre sí y se pueden cambiar de orden.

## 4. Fase 1: lector multimedia

**Resultado:** una obra de muestra con todos los medios y bloques se lee entera, en los cinco temas, sin saltos de texto. El comportamiento está en el [plan del MVP](2026-12-28-mvp-plan.md), apartados 3.7 a 3.9.

| N.º | Tarea | Hecha cuando |
|---|---|---|
| 1.1 | **Dibujar** los bloques de la historia, el índice, la nota junto al texto y el control del GIF | Están en `UI.pen` con sus componentes |
| 1.2 | **Medios en el servidor:** imagen fija de cada GIF, e imagen y subtítulos de un vídeo por nombre de archivo | `tormenta.mp4` usa `tormenta.jpg` y `tormenta.vtt`; cambiar uno actualiza el capítulo |
| 1.3 | **GIF:** se mueve solo si está a la vista, un toque lo para y con «reducir movimiento» empieza quieto | `P` para y reanuda toda animación |
| 1.4 | **Vídeo y audio** con los controles diseñados; solo suena una cosa a la vez; el audio sigue al avanzar, con un control en la barra | Se usan con teclado; si el navegador no admite el archivo, se ofrece descargarlo |
| 1.5 | **Visor:** pasar entre las imágenes del capítulo, ampliar, pie y vuelta al punto exacto | Funciona con teclado, rueda y dedos |
| 1.6 | **Galería** en mosaico y colocación ancha o a pantalla completa | La galería abre el visor en su imagen |
| 1.7 | **Bloques de la historia** con su aspecto propio | Se ven bien en los cinco temas y a 320 px |
| 1.8 | **Nota al pie** junto al texto | Se abre y se cierra sin perder el sitio |
| 1.9 | **Índice** con el narrador de cada capítulo y los apartados del actual | Ir a un apartado ofrece volver a donde estabas |

## 5. Fases 2 a 7

### Fase 2: marcadores y notas

- Subrayar en cuatro colores, anotar y copiar con la barra de selección diseñada; marcador con `B`.
- Las notas usan los identificadores de bloque y la cita, como la posición. Si el texto desaparece, quedan «sin ubicar» con su cita.
- Panel en el lector, pestaña de notas en la ficha y pantalla común con filtros.
- Exportar a Markdown y JSON.
- **Hecha cuando:** una nota sobrevive a retocar, partir, unir y mover su párrafo, y nunca se pierde en silencio.

Cómo quedó:

- Subrayados, notas y marcadores son un solo tipo de dato, con un identificador creado en el navegador. Guardar dos veces lo mismo no duplica nada y gana el cambio más reciente.
- Cada nota guarda dónde empieza y acaba, su cita y el texto de alrededor. Al cambiar un capítulo se busca de nuevo su sitio; si no aparece queda en «Sin ubicar» y vuelve sola si el texto vuelve.
- Lo escrito espera en el navegador hasta que el servidor lo confirma.
- El panel del lector pasa a llamarse «Esta obra», con las pestañas «Capítulos» y «Notas».
- «Leer desde aquí» en la barra de selección llega con la lectura en voz alta, en la fase 7.

### Fase 3: biblioteca

- **Obras de muestra** inventadas, con y sin portada, de 1 a 900 capítulos, para probar la interfaz con mucho contenido. Solo se cargan en la versión de desarrollo.
- Inicio con carrusel, continuar leyendo y capítulos nuevos; navegación completa en ordenador, tableta y móvil.
- Biblioteca en cuadrícula y tabla, con filtros, orden y estados de lectura.
- Ficha en sus dos formas, álbum con lo no leído velado, datos y archivos.
- Listas propias, series y novedades.
- Búsqueda por obra, autor, capítulo y texto, sin tildes y con opción contra spoilers.
- **Hecha cuando:** la interfaz va fluida con 5.000 obras y se ve bien con cero, una y muchas.

Cómo quedó:

- El navegador recibe el catálogo entero y filtra, ordena y busca obras sin pedir nada. El servidor solo busca en los títulos de capítulo y en el texto. Con 5.000 obras, abrir la biblioteca o filtrarla tarda menos de una décima de segundo.
- `work.yaml` admite `series`, `seriesNumber`, `year`, `ageRating` y `originalTitle`.
- El estado de una obra sale de lo leído; solo «en pausa» y «dejada» se eligen a mano.
- Una lista se ordena a mano o se llena sola con unos filtros. Hay tres automáticas de serie.
- Lo no leído no aparece en el álbum ni en la búsqueda de texto hasta que se pide.
- Un resultado de búsqueda abre el capítulo en su frase y la señala un momento.
- Al terminar el último capítulo se ofrece el siguiente libro de la serie, salvo que se desactive en ella.
- «Añadir obra» y «Crear» aparecen con la fase 4, el historial con la 7 y las descargas con la 9.

### Fase 4: crear

- Enlazar una carpeta desde la app, con vista previa y avisos; deja de hacer falta el archivo `.env`.
- Obra nueva, editor de texto con guardado automático, medios, vista previa con el lector real y publicar.
- Historial de versiones, papelera y copia de una obra enlazada para editarla.
- **Copia de seguridad diaria**, porque desde aquí hay textos que solo existen en la app.
- Primero se prueba que el editor y el formato de contenido van y vuelven sin perder identificadores.
- **Hecha cuando:** cerrar de golpe no pierde más de 5 segundos de texto y una copia se restaura de verdad.

Cómo quedó:

- El editor usa ProseMirror con un esquema que tiene los mismos bloques que el formato de contenido. Un documento va y vuelve igual, con sus identificadores, y eso se prueba con documentos generados al azar.
- El borrador se guarda en el servidor un segundo después de dejar de escribir y, sin pausas, cada cinco como mucho. Antes queda en el navegador, así que un corte de red no lo pierde. Matando la pestaña a mitad de palabra faltó medio segundo de texto.
- Publicar crea una revisión nueva. Hasta entonces quien lee no ve los cambios.
- Si el capítulo cambió en otro sitio se pregunta con cuál quedarse. La otra versión queda en el historial.
- Se guarda una versión en el historial cada diez minutos de escritura y otra al publicar.
- La papelera guarda obras y capítulos 30 días, con sus notas y su avance. Mover a ella una obra enlazada no toca su carpeta.
- Cada día se hace una copia de la base de datos y de los medios. Se conservan los últimos 7 días y una por semana del mes anterior. `pnpm restore` las lista y las restaura.
- La vista previa usa el lector real, en el ancho de un móvil, una tableta o un ordenador, y se abre por el párrafo que se estaba escribiendo.
- «Importar archivos» aparece en Crear con la fase 5. El audio de ambiente, dibujado en el menú de insertar, espera a que el formato lo admita.

### Fase 5: importar y exportar

- Asistente con división en capítulos, portada, datos, duplicados e informe de avisos.
- TXT, Markdown, HTML, EPUB y DOCX, en ese orden.
- Exportar a la misma carpeta de Markdown que se importa, a EPUB 3 y a un paquete propio.
- **Hecha cuando:** una obra multimedia sale y vuelve a entrar sin pérdidas, y los archivos dañados o maliciosos no rompen nada.

| N.º | Tarea | Hecha cuando |
|---|---|---|
| 5.1 | **Dibujar** los pasos de archivos, destino y datos, la división de un capítulo y el diálogo de exportar | Están en `UI.pen` |
| 5.2 | **Markdown de ida y vuelta:** `packages/exporters` escribe la carpeta que ya se lee, con subrayado, idioma, autoría de las imágenes y saltos de línea | Un documento al azar sale y vuelve igual |
| 5.3 | **HTML:** lector común para HTML y EPUB, con estilos de clase, notas al pie y medios | Quita guiones, marcos y medios remotos, y lo avisa |
| 5.4 | **EPUB 2 y 3:** datos, portada, índice y notas. Con DRM se rechaza | Los libros de prueba dan los capítulos de su índice |
| 5.5 | **TXT y DOCX:** codificación, párrafos y títulos | Un texto en Windows-1252 con líneas cortadas se lee bien |
| 5.6 | **División en capítulos** automática y con un patrón como «Capítulo {número}» | Cambiar el patrón rehace la lista |
| 5.7 | **Proceso en el servidor:** subida, lectura en un proceso aparte con límites, revisión y guardado de una vez; se reanuda al reiniciar | Matar el servidor a mitad no deja obras a medias |
| 5.8 | **Duplicados:** por archivo y por título y autor; omitir, reemplazar conservando avance y notas, o guardar otra edición | Reemplazar una obra leída conserva la línea y las notas |
| 5.9 | **Asistente** en Crear, con las importaciones recientes | Se completa con teclado y en el móvil |
| 5.10 | **Exportar** a carpeta de Markdown, EPUB 3 y paquete propio | Una obra con todos los medios sale y vuelve a entrar |
| 5.11 | **Archivos dañados y maliciosos:** bombas ZIP, rutas fuera de la carpeta, anidamiento extremo y XML hostil | Cada uno acaba en un aviso claro y el servidor sigue en pie |

Cómo quedó:

- Los archivos se leen en un proceso aparte, con un límite de memoria y de tiempo. Con un hilo, un archivo que llenaba la memoria llegó a cerrar el servidor entero.
- El asistente tiene cuatro pasos: archivos, destino, capítulos, y portada y datos. Se puede salir y volver: el servidor guarda lo enviado, y el navegador, lo que se estaba revisando.
- Varios archivos son una obra cada uno, partes de la misma o capítulos nuevos de otra. Salen en el orden de sus nombres.
- En la lista de capítulos se une, se divide por un párrafo, se excluye, se mueve y se cambia el título. También se pueden buscar los capítulos con un patrón como «Jornada {número}».
- Reemplazar empareja cada capítulo con el que más se le parece, así que el avance y las notas siguen en su sitio aunque cambie el número. Lo que ya no está va a la papelera.
- Con el mismo archivo, o con el mismo título y autor, se avisa de que ya está. Una obra que se lee de una carpeta no se reemplaza: entra como otra.
- Se exporta a EPUB 3, a la carpeta de Markdown que lee la app y a una copia completa. Las dos últimas vuelven a entrar sin pérdidas.
- El original de cada obra importada se guarda con sus medios y entra en las copias diarias.
- Los EPUB con DRM se rechazan. MOBI todavía no se lee.

### Fase 6: páginas y cómic

- Prototipo de páginas de texto con imagen y vídeo en Chromium, Firefox y Safari. Si falla en uno, ahí solo se ofrece desplazar.
- Novela por páginas y a doble página.
- Manga y cómic con sentido de lectura, doble página y miniaturas; tira vertical; CBZ, carpetas de imágenes y PDF.
- **Hecha cuando:** cambiar de modo conserva el sitio y ninguna línea ni imagen queda cortada.

| N.º | Tarea | Hecha cuando |
|---|---|---|
| 6.1 | **Dibujar** la novela a una y dos páginas, los ajustes de cómic y de tira, y las miniaturas | Están en `UI.pen` |
| 6.2 | **Prototipo de páginas** en Chromium, Firefox y Safari | Ninguna línea ni imagen sale cortada en los tres |
| 6.3 | **Novela por páginas**, a una y a dos, con el fin de capítulo tras la última | Pasar de un modo a otro deja la misma línea a la vista |
| 6.4 | **Pasar página:** flechas, espacio, `RePág`/`AvPág`, toque lateral, deslizar y barra. La rueda no pasa páginas | Se lee un capítulo entero solo con teclado y solo con el dedo |
| 6.5 | **Modelo:** sentido de lectura de la obra, perfil propio de un capítulo y número de páginas; avance y sitio guardado sin texto | Un capítulo de solo imágenes guarda y recupera su página |
| 6.6 | **Importar imágenes:** CBZ, ZIP y carpetas, con `ComicInfo.xml`; y exportarlas | Un CBZ entra, sale y vuelve a entrar igual |
| 6.7 | **PDF y EPUB de maquetación fija:** cada página como imagen, con su texto para buscar | Un PDF de prueba se lee y se busca en él |
| 6.8 | **Lector de cómic:** una o dos páginas, dobles detectadas, portada sola, sentido japonés, encaje, zoom, márgenes, luz y miniaturas | Una doble página nunca comparte pantalla con otra |
| 6.9 | **Tira vertical** con ancho y separación; las imágenes muy altas se sirven por trozos | Una tira de 20.000 px se ve entera y guarda el sitio |
| 6.10 | **Obras de muestra** de cómic, manga y tira en la versión de desarrollo | Se prueban todos los modos sin buscar archivos |

Decisiones:

- Una página de cómic es un bloque de imagen de un capítulo normal. Así valen sin cambios el álbum, los marcadores, el editor, la copia y la exportación; el perfil de lectura solo elige cómo se muestra.
- El sitio se guarda siempre como bloque y punto dentro de él, nunca como número de página: el número cambia con la letra y con la pantalla.

Cómo quedó:

- La novela se lee deslizando, a una página o a dos. En los tres navegadores se mide que ninguna línea ni imagen quede partida.
- La rueda solo desplaza, también en las páginas: nunca pasa de una a otra. Con `Ctrl` amplía. Las barras solo salen con un toque o clic en el centro, o con `Esc`.
- Un cómic se ve a una o dos páginas. Las páginas dobles van solas, y la portada también si se quiere. El sentido japonés cambia las flechas, los toques, el gesto y la barra.
- Encaje, recorte de márgenes, fondo, brillo, contraste, grises, ancho y separación se guardan por obra, por tipo o para todo, como los demás ajustes.
- Las imágenes más altas de 4.096 px se sirven en trozos de 2.048, porque un móvil no puede con una sola.
- Una imagen puede llevar escrito el texto que tiene dentro. Se busca, lo leen los lectores de pantalla y se escribe a mano en el editor.
- Un PDF entra con cada página como imagen, su texto y los capítulos de su índice. Uno de 300 páginas tarda unos 45 segundos en leerse. El tiempo máximo cuenta desde la última página leída, no desde el principio.
- Un EPUB cuyas páginas son solo una imagen entra como cómic. Los demás de maquetación fija se leen como texto, con un aviso.
- CBR y CB7 no se leen: sus formatos necesitan otro programa.

### Fase 7: actividad y ajustes

- Tiempo real de lectura, que mejora también el «quedan 11 min»; historial, relecturas y valoraciones; objetivos opcionales.
- Lectura en voz alta con las voces del dispositivo.
- Pantallas de ajustes: apariencia, lectura, audio y vídeo, accesibilidad, atajos y privacidad.
- **Hecha cuando:** todo ajuste tiene efecto visible y los datos de actividad se pueden exportar y borrar.

| N.º | Tarea | Hecha cuando |
|---|---|---|
| 7.1 | **Dibujar** lo que falta: objetivos y racha, final de obra con valoración, barra de lectura en voz alta y actividad vacía | Están en `UI.pen` |
| 7.2 | **Tiempo real de lectura:** sesiones por capítulo, con palabras y páginas leídas; velocidad propia en «quedan 11 min» | Una pestaña olvidada no suma tiempo y un salto no suma palabras |
| 7.3 | **Actividad:** resumen por semana, mes y año; historial por días; objetivos y racha si se activan | Las cifras del resumen cuadran con las del historial |
| 7.4 | **Final de obra:** valoración, reseña privada y releer, que guarda la lectura anterior | Al releer, el avance empieza de cero y la lectura anterior sigue con sus fechas |
| 7.5 | **Ajustes y Apariencia:** modo, tamaño de portadas, qué se abre al entrar, carrusel, movimiento y portadas sensibles | Cada control cambia algo a la vista |
| 7.6 | **Lectura:** tema, letra, pasar páginas, sentido del manga, qué se muestra al leer, cuándo se marca como leído, pantalla encendida | Son los mismos valores que usa el lector |
| 7.7 | **Audio y vídeo:** animaciones, vídeos sin sonido, subtítulos y ahorro de datos | Se nota en un capítulo con medios |
| 7.8 | **Leer en alto** con las voces del dispositivo: velocidad, párrafo resaltado, apagado y desde aquí | Se escucha un capítulo entero y guarda el sitio |
| 7.9 | **Accesibilidad:** tamaño de la interfaz, contraste, letra para dislexia, regla de lectura y botones grandes | Se usa la app entera con todo activado, también a 320 px |
| 7.10 | **Atajos y zonas de toque**, con preajustes y cambio de tecla | Una tecla repetida se avisa y no deja nada sin tecla |
| 7.11 | **Privacidad y datos:** historial sí o no, exportar, importar y borrar la actividad; definir y traducir | Lo exportado vuelve a entrar igual y borrar no toca las obras |

Decisiones:

- Solo aparece un ajuste que haga algo. Avisos espera a la fase 9; la cuenta y borrarla, a la 8; el idioma, a la 11. El sonido ambiente espera a que exista ese contenido.
- Los objetivos y la racha vienen apagados.
- Un capítulo cuenta como leído en las estadísticas si tiene una sesión. Marcar todo como leído no infla las cifras.
- Sin historial no se guardan sesiones, solo el sitio.
- La pestaña tiene que estar a la vista. Una pausa de más de cinco minutos sin tocar nada no cuenta, salvo con un vídeo, un audio o la lectura en alto en marcha.

Cómo quedó:

- Los minutos que quedan salen de la velocidad de quien lee, en cuanto hay diez minutos medidos.
- Volver a leer una obra guarda la lectura anterior con sus fechas, y se puede deshacer.
- Los ajustes se guardan en la cuenta. La voz y las animaciones paradas a mano son de cada dispositivo.
- La letra para dislexia se reduce al 84 %, porque a su tamaño ocupa mucho más que las otras. La interfaz no crece más de lo que deja 320 px de ancho.
- La voz sigue al capítulo siguiente, resalta el párrafo y lo mantiene por encima de su barra.
- Las flechas pasan página siempre, aunque se elijan otras teclas para avanzar y retroceder. Las teclas de las notas (`N`, `C`, `Supr` y del 1 al 4) no se cambian.
- «Una mano» avanza al tocar cualquiera de los dos lados; para retroceder se desliza.
- Los datos personales salen en un solo archivo JSON. Al importarlo, las obras se reconocen por su título y autores, y los capítulos por su número. De lo que esté en los dos sitios queda lo más reciente; los ajustes, que no llevan fecha, son los del archivo.
- Definir y traducir abren otra pestaña con el servicio elegido. Están apagados y su dirección se puede cambiar.

## 6. Fases 8 a 11

### Fase 8: cuentas y otros dispositivos

- Primer inicio, acceso, contraseña con Argon2id, sesiones que se pueden revocar y límite de intentos.
- Abrir la app a la red de casa solo cuando exista una contraseña, con las instrucciones para una conexión segura.
- Roles de administrador, editor, lector e infantil; permiso por biblioteca, comprobado también en medios, portadas y búsqueda. Una sola función decide el acceso y una ruta sin regla hace fallar las pruebas.
- El avance y las notas que ya existan pasan al primer administrador.
- La versión de desarrollo crea sola la cuenta `admin` con contraseña `admin`. Ninguna otra lo hace: la de lectura y la publicada piden crear la suya.
- Administración, copias de seguridad programadas, registro e imagen Docker para x86-64 y ARM64.
- **Hecha cuando:** se empieza un capítulo en el ordenador y se sigue en el móvil en la misma línea.

| N.º | Tarea | Hecha cuando |
|---|---|---|
| 8.1 | **Dibujar** «Otros dispositivos», la invitación, los diálogos de permisos y de persona | Están en `UI.pen` con sus componentes |
| 8.2 | **Cuentas en el servidor:** primer inicio, acceso, salida, sesiones, límite de intentos y origen de las peticiones | Sin sesión solo responden la salud, el estado, el acceso y la invitación |
| 8.3 | **Una regla por ruta** y consultas filtradas por lo que cada persona puede ver | Una ruta sin regla no arranca. Una obra ajena da «no existe» en su ficha, capítulos, medios, portada, búsqueda, notas y listas |
| 8.4 | **Personas, invitaciones y bibliotecas** | Quien entra con un enlace ve solo sus bibliotecas. Siempre queda quien administre |
| 8.5 | **Red de casa** | Se abre y se cierra desde la app, y nunca sin una contraseña |
| 8.6 | **Tareas, registro y copias** programables, con descarga y vuelta atrás desde la app | El servidor vuelve solo con la copia elegida |
| 8.7 | **Pantallas** de acceso, primer inicio, invitación, cuenta y administración | De 320 a 3840 píxeles, en claro y oscuro, con teclado |
| 8.8 | **Cuenta de desarrollo**, obras de muestra con sesión e imagen Docker | `pnpm dev` entra con `admin` y `admin`; ninguna otra versión tiene esa cuenta |

Decisiones:

- **Un solo nombre por persona**, con el que entra y con el que aparece. No distingue mayúsculas.
- **Lo que ya existe pasa a la primera cuenta** y a una biblioteca llamada «Biblioteca». Mientras solo haya una, la app no pregunta en cuál guardar.
- **Lo que no se puede ver no existe:** el servidor contesta «no encontrado», para no revelar títulos. Quien puede ver y no cambiar recibe «no permitido».
- **Una cuenta infantil** solo ve obras con una edad recomendada igual o menor que la suya. Una sin edad no se le muestra. No hay PIN: los ajustes de esa cuenta solo le afectan a ella.
- **El primer inicio desde otro equipo pide un código** que aparece en la ventana del servidor. Así nadie de la red se adelanta a crear la cuenta de administración.
- **En casa se abre solo en las direcciones privadas del equipo**, nunca en una pública. Con Docker se elige con `HOST`.
- **La galleta de sesión lleva el nombre de cada instalación**, porque las de `localhost` no distinguen puertos y la versión de desarrollo cerraría la sesión de la de lectura.

Cómo quedó:

- Al abrir la app sin ninguna cuenta se crea la primera, y lo que ya se había leído pasa a ser suyo. Si no hay obras, ofrece elegir una carpeta y la hora de las copias.
- Quien administra invita con un enlace de un solo uso, que caduca a los 7 días. Una contraseña olvidada se cambia igual, con otro enlace.
- «Mover a otra biblioteca» y la elección de biblioteca al crear, importar o enlazar solo aparecen cuando hay más de una.
- Quien no puede editar no ve «Crear», la papelera ni las acciones de escritura. La ruta de las carpetas del servidor solo la ve quien administra.
- Una sesión cerrada desde otro dispositivo pide la contraseña encima de lo que se estaba leyendo, sin perder el sitio.
- Lo que se guarda en el dispositivo sin conexión va separado por persona.
- Restaurar una copia para el servidor y lo vuelve a abrir solo. Lo que había se aparta en `backups/before-restore-…`.
- La imagen Docker se ha probado por partes: la instalación con versiones exactas, la compilación y el arranque, todo en Windows. Falta construirla y probarla en x86-64 y ARM64.
- En la versión de desarrollo, «Otros dispositivos» muestra el puerto de la API (4311), no el de la web.

### Fase 9: sin conexión

| Paso | Qué | Se da por bueno cuando |
|---|---|---|
| 9.1 | **Pantallas que faltan** en `UI.pen`: elegir qué se descarga, estado de descarga en la ficha y los capítulos, aviso de otro dispositivo, instalar la app | Salen de la biblioteca de componentes |
| 9.2 | **App instalable** que abre sin servidor: _service worker_ propio, manifiesto e iconos | Con el servidor parado, la app abre y una versión nueva se usa al recargar |
| 9.3 | **Saber si hay conexión** y guardar una copia de lo último que respondió el servidor, por persona | Fuera de casa la app no se queda esperando: enseña lo guardado en menos de 1 s |
| 9.4 | **Descargas** por obra, por capítulo y los siguientes, con calidad, pausa, espacio usado y comprobación de que siguen completas | Se corta a medias y sigue por donde iba; un capítulo corregido se vuelve a bajar |
| 9.5 | **Cambios sin conexión:** estados, leídos, valoraciones, preferencias y ajustes esperan en el dispositivo y se ven ya aplicados | Todo llega al volver, una sola vez |
| 9.6 | **Conflictos** según el diseño (§16): notas cambiadas en dos sitios, borrados que no vuelven, reloj desajustado y «Ir al capítulo 14, leído en la tableta» | Cada fila de la tabla del diseño tiene su prueba |
| 9.7 | **Avisos** de capítulos nuevos, descargas, importaciones y recordatorio, con su horario | Llegan con la app cerrada y nada sale del servidor sin que la persona lo active |
| 9.8 | **Repaso** en tres navegadores con el servidor parado, y guía para poner HTTPS | Se lee, se anota y se sincroniza al volver |

Decisiones:

- Las descargas usan Cache Storage, que solo existe en conexiones seguras o en `localhost`. Por la red de casa sin HTTPS se lee igual, pero la app explica por qué ahí no se puede descargar.
- Lo descargado se guarda con las mismas direcciones que usa la app, así que las pantallas no distinguen de dónde sale. No hay una segunda forma de leer un capítulo.
- El _service worker_ solo se ocupa de abrir la app y de los medios. Los datos los guarda la página, que sabe quién está usando el dispositivo.
- En la versión de desarrollo no hay _service worker_, porque ocultaría los cambios del código. Abrir sin servidor se prueba en la compilación.
- Se descarga con la app abierta. Los navegadores no permiten otra cosa de forma general; al volver a abrirla, sigue sola.
- Un cambio lleva la fecha en que se hizo, corregida con el reloj del servidor. Gana el último, y el servidor no acepta fechas futuras.
- Los avisos salen del servidor hacia el servicio del navegador, cifrados. Solo se aceptan direcciones de los servicios conocidos, para que nadie use el servidor para llamar a otros equipos.
- **Hecha cuando:** se lee en modo avión en Android e iOS y todo se sincroniza al volver.

Cómo quedó:

- La app se instala y abre con el servidor parado. Una versión nueva se prepara en segundo plano y avisa: se usa al recargar.
- Con el servidor parado se ve lo descargado y lo último consultado; lo demás dice que falta conexión. Se ha probado cortando el servidor en Chromium y Firefox, de 390 a 3840 píxeles. El WebKit de pruebas en Windows no tiene _service worker_, así que en Safari solo está probado con conexión.
- Estados, leídos, valoraciones, preferencias, ajustes, avance y notas esperan en el dispositivo y se ven ya aplicados. Las listas y «Empezar de nuevo» necesitan conexión.
- Una nota cambiada en dos dispositivos se conserva dos veces, y lo borrado no vuelve.
- Si se ha leído más adelante en otro dispositivo, el lector lo pregunta una vez, sin mover nada por su cuenta.
- Los avisos se activan en cada dispositivo y terminan con su sesión. El de Mozilla ha aceptado los envíos; mostrar el aviso y abrirlo se ha probado en Chromium. Faltan Apple y un móvil real.
- La guía de instalación explica dos formas de tener HTTPS: Tailscale, solo para dispositivos propios, y Caddy con un dominio.
- Queda por probar el modo avión en un Android y un iPhone de verdad.

### Fase 10: extensiones

OPDS como cliente y servidor, contrato, aislamiento con QuickJS, permisos y extensión de muestra con contenido de dominio público. Se mantiene la política del diseño (§4.4).

| Paso | Qué | Se da por bueno cuando |
|---|---|---|
| 10.1 | **Pantallas que faltan** en `UI.pen`: recorrer un catálogo, ficha de una obra que no está en la biblioteca, repositorio, permisos al instalar y clave para otras apps | Salen de la biblioteca de componentes |
| 10.2 | **Contrato** en `packages/extension-sdk`: manifiesto, funciones, límites y esquemas de lo que devuelven | Lo que no cumple el esquema no entra, con un motivo que se entiende |
| 10.3 | **Aislamiento:** QuickJS en un proceso aparte, sin disco, sin red y con tope de memoria y tiempo | Bucles sin fin, memoria sin límite, `import`, `constructor` y promesas que no terminan acaban en un error y el servidor sigue |
| 10.4 | **Salida a la red** que hace el servidor: dominios declarados, direcciones privadas, redirecciones, tamaño y frecuencia | Cada forma conocida de llegar a la red local tiene su prueba y falla |
| 10.5 | **Instalar y administrar:** repositorios, archivo propio, permisos, ajustes, versiones nuevas | Una versión que pide más direcciones lo pregunta antes |
| 10.6 | **Extensiones oficiales:** catálogo OPDS, carpeta WebDAV y plantilla con poemas de dominio público | Pasan por el mismo aislamiento que las demás |
| 10.7 | **Traer obras:** recorrer, buscar y añadir; seguir las que publican capítulos | Lo que llega pasa por la revisión de siempre; un capítulo nuevo aparece solo en «Novedades» |
| 10.8 | **La biblioteca como catálogo OPDS** para otras apps, con una clave propia de cada persona | Un lector externo ve solo lo que esa persona puede ver |
| 10.9 | **Repaso** en tres navegadores, de móvil a 4K, y guía para escribir una extensión | La plantilla se copia, se cambia y se instala siguiendo solo la guía |

Decisiones:

- **Una extensión entrega archivos o capítulos, nunca escribe en la biblioteca.** El servidor los guarda como una importación, con los mismos lectores, límites y revisión.
- **Una extensión es un solo archivo `.js`**, con su manifiesto dentro. No puede importar nada: si usa una biblioteca, la lleva incluida.
- **Las peticiones llevan el nombre de la app** y no guardan cookies, para que ninguna extensión se haga pasar por un navegador.
- **La red local está cerrada** salvo la dirección exacta que escriba quien administra en los ajustes de la extensión, para poder usar un catálogo de casa.
- **«Oficial» es lo que viene con la app.** Lo demás se marca «De terceros», llega apagado y se comprueba con la huella que da su repositorio. No hay firmas: obligarían a decidir quién firma.
- **Seguir una obra solo añade capítulos.** No cambia los que ya están, que pueden tener notas o correcciones.
- **Otras apps entran con una clave aparte**, que se borra sin cambiar la contraseña, porque OPDS la envía en cada petición.
- **Hecha cuando:** los intentos de salir del aislamiento fallan.

Cómo quedó:

- Los intentos de salir fallan, cada uno con su prueba: bucles sin fin, memoria sin límite, `import`, `constructor`, promesas que no terminan, disco, procesos, y las formas conocidas de llegar a la red de casa.
- Algunas operaciones del intérprete no se pueden interrumpir desde dentro. Por eso cada extensión tiene su proceso, y el servidor lo cierra al pasar su tiempo.
- Las tres extensiones oficiales vienen apagadas. La de OPDS se ha probado contra el catálogo de la propia app y contra uno inventado con las rarezas habituales; la de WebDAV, contra respuestas inventadas. Falta probarlas con servidores ajenos de verdad, como Calibre o Nextcloud.
- «Extensiones» es un apartado de Administración, así que lleva al lado el menú de los demás apartados.
- Una obra traída como archivo no se puede seguir: solo las que llegan por capítulos.
- Las contraseñas de los ajustes se guardan en la base de datos y en sus copias. La app no las devuelve a la pantalla.
- La guía está en `docs/es/extensions.md` y `docs/en/extensions.md`.

### Fase 11: versión 1.0

| Paso | Qué | Se da por bueno cuando |
|---|---|---|
| 11.1 | **Inglés completo** y elección de idioma, también en avisos, extensiones y app instalada | Un texto nuevo sin sus dos idiomas no pasa las pruebas |
| 11.2 | **Preparada para otros idiomas:** archivos sueltos, plurales, escritura de derecha a izquierda y guía | Un idioma inventado, más largo, y otro al revés se ven bien en todas las pantallas |
| 11.3 | **Auditoría WCAG 2.2 AA** | Sin faltas en las pantallas y en sus diálogos, con teclado, colores forzados y ampliado al 400 % |
| 11.4 | **Rendimiento** | Se cumplen los límites del diseño (§20) con una biblioteca grande |
| 11.5 | **Guías** de instalación, uso, traducción y colaboración | Se instala y se restaura una copia siguiendo solo la guía |
| 11.6 | **Integración continua** y publicación de versiones | Cada cambio pasa las pruebas y usa la imagen Docker recién hecha |

- **Hecha cuando:** alguien instala la app y restaura una copia en un equipo limpio siguiendo solo la guía.

Cómo quedó:

- La guía se siguió con dos copias limpias del código en este PC: se instaló la primera, se usó, se descargó su copia y se restauró en la segunda. Llegaron las obras, los medios, la cuenta y el sitio de lectura. Falta que lo haga otra persona en otro ordenador.
- Las etapas del `Dockerfile` se repitieron a mano en Windows y la app resultante pasó `scripts/smoke.ts`. La imagen en sí la construirá la integración continua, que tampoco se ha ejecutado todavía.
- axe no encuentra faltas en 45 páginas ni en unos 130 diálogos, menús y paneles. Una revisión automática no ve todo: falta que alguien use la app con un lector de pantalla.
- Se corrigió un fallo del lector: en un manga de derecha a izquierda, la pantalla de fin de capítulo quedaba en el lado contrario y no se veía.
- **El JavaScript inicial del lector no cumple el límite:** ocupa 218 KB comprimido, sin contar los textos, y el diseño pide menos de 200. Lo que queda es React, las rutas, los idiomas y la validación de datos. Cambiar esta última ahorraría unos 13 KB y obligaría a rehacer unas 500 llamadas, así que se deja.
- Con 4G corriente y un procesador cuatro veces más lento, la app instalada muestra lo principal en 1,0 a 1,4 s. La primera visita tarda de 2,0 a 3,1 s según la pantalla, así que algunas pasan del límite de 2,5. Con 5.000 obras, la búsqueda responde en 58 a 107 ms: el límite de 100 se pasa por poco en el peor caso.
- Después se amplió el primer inicio, a petición del autor: un asistente con bienvenida, usuario y contraseña, obras, dispositivos, copias y resumen. La primera vez, `read.cmd` instala lo que falta y lo abre.
- Weblate no está conectado todavía. `docs/es/translating.md` dice cómo configurarlo.

## 7. Pantallas por fase

| Fase | Pantallas de `UI.pen` |
|---|---|
| 1 | `Reader Novel`, `Reader Novel Settings`, `Media Viewer`, `Chapter End`, `Story Blocks` y `Reader Contents` (nuevas) |
| 2 | `Notes`, `Work Notes` y el panel de notas del lector, por dibujar |
| 3 | `Home`, `Updates`, `Search`, `Library`, `Library Table`, `Library Loading`, `Library Empty`, `Work Detail`, `Single Chapter Work`, `Work Album`, `Work Data`, `Lists`, `List Detail`, `Series` |
| 4 | `Create`, `Create Folder`, `Create Work Data`, `Editor`, `Editor Chapter`, `Editor History`, `Editor Preview`, `Writing Dialogs`, `Trash` |
| 5 | `Import Wizard`, `Dialogs and Notices` |
| 6 | `Reader Comic`, `Reader Strip`, `Tablet Comic Landscape` |
| 7 | `Activity`, `History`, `Settings`, `Settings Reading`, `Settings Media`, `Settings Accessibility`, `Settings Shortcuts`, `Settings Privacy` |
| 8 | `First Run Welcome`, `First Run Account`, `First Run Works`, `First Run Devices`, `First Run Backups`, `First Run Ready`, `Login`, `Settings Account`, `Users`, `Administration`, `Admin Libraries`, `Admin Folders`, `Admin Tasks`, `Admin Backups`, `Admin Log` |
| 9 | `Downloads`, `Offline`, `Settings Notifications` |
| 10 | `Extensions`, `Catalog`, `Dialog Catalog Work`, `Dialog Add Repository`, `Dialog Install Extension`, `Dialog Reading App Key` |

Las versiones de móvil y tableta entran con su pantalla de escritorio. Las secciones que aún no funcionan no se muestran.

## 8. Lo que se prueba antes por ser más arriesgado

| Duda | Cuándo | Si sale mal |
|---|---|---|
| Ida y vuelta del editor sin perder identificadores | Al empezar la fase 4 | Ajustar el esquema antes de construir el editor |
| EPUB reales mal formados | Al empezar el EPUB | Importar lo legible y listar el resto |
| Páginas de texto con multimedia en Safari | Al empezar la fase 6 | Allí solo desplazamiento |
| Instalar SQLite sin compilador | Fase 11: resuelto, trae sus binarios | Probar `node:sqlite` |
| Espacio y permanencia de descargas en iOS | Al empezar la fase 9 | Limitar el tamaño y avisar |
| Aislamiento de extensiones | Al empezar la fase 10 | Solo OPDS |

## 9. Decisiones del autor

| Decisión | Propuesta | Cuándo |
|---|---|---|
| Docker no está instalado en este PC | Construir y probar la imagen en integración continua | Fase 11, con el repositorio publicado |
| Reservar Ribbonmark en npm y Docker Hub, y consultar marcas registradas | Hacerlo cuanto antes: estaba libre en los dos el 28 de diciembre de 2026. El repositorio de GitHub es `TermiSenpai/ribbonmark` | Antes de la versión 1.0 |
| Si `UI.pen` y las portadas de muestra van al repositorio público | Sí a los dos: las portadas y los dibujos se hicieron para este proyecto | Resuelto al publicar, el 29 de diciembre de 2026 |

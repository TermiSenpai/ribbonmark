# Diseño de la app de lectura

- **Fecha:** 28 de diciembre de 2026
- **Estado:** tecnología y licencia aceptadas; dirección visual en revisión sobre `UI.pen`. No hay código todavía.
- **Nombre:** Ribbonmark, elegido por el autor. En este documento se la llama «la app».

## Índice

1. [Resumen y decisiones](#1-resumen-y-decisiones)
2. [Usuarios y principios](#2-usuarios-y-principios)
3. [Modelo de contenido](#3-modelo-de-contenido)
4. [Entrada de contenido](#4-entrada-de-contenido)
5. [Lector](#5-lector)
6. [Multimedia](#6-multimedia)
7. [Seguimiento de lectura](#7-seguimiento-de-lectura)
8. [Biblioteca, ficha y búsqueda](#8-biblioteca-ficha-y-búsqueda)
9. [Editor](#9-editor)
10. [Propuestas de UI](#10-propuestas-de-ui)
11. [Pantallas, navegación y responsive](#11-pantallas-navegación-y-responsive)
12. [Accesibilidad](#12-accesibilidad)
13. [Idiomas y traducción colaborativa](#13-idiomas-y-traducción-colaborativa)
14. [Arquitectura técnica](#14-arquitectura-técnica)
15. [Modelo de datos](#15-modelo-de-datos)
16. [Sin conexión y sincronización](#16-sin-conexión-y-sincronización)
17. [Usuarios, permisos y seguridad](#17-usuarios-permisos-y-seguridad)
18. [Administración](#18-administración)
19. [Errores y estados vacíos](#19-errores-y-estados-vacíos)
20. [Calidad y pruebas](#20-calidad-y-pruebas)
21. [Repositorio público](#21-repositorio-público)
22. [Fases](#22-fases)
23. [Fuera de alcance](#23-fuera-de-alcance)
24. [Riesgos](#24-riesgos)
25. [Decisiones pendientes](#25-decisiones-pendientes)

---

## 1. Resumen y decisiones

Una web app instalable para leer novelas con imágenes, GIF, vídeo y audio. Cada persona la aloja en su propio PC, NAS o servidor. Sirve igual para una obra de 900 capítulos que para un relato de uno solo, y su modelo admite manga, cómic, webtoon y otros formatos sin rehacer la base.

**Qué la diferencia.** Kavita y Komga organizan y muestran archivos ya hechos. Esta app trata la **novela multimedia** como formato propio: se puede escribir, enriquecer, leer y exportar dentro de ella.

| Tema | Decisión | Origen |
|---|---|---|
| Modelo de uso | Servidor propio, varios usuarios, progreso sincronizado | Elegido por el autor |
| Entrada de obras | Importación, editor, carpetas vigiladas y extensiones | Elegido por el autor |
| Código | En inglés: identificadores, comentarios, commits, claves de traducción | Elegido por el autor |
| Idioma de la interfaz | Castellano primero; preparada para inglés y otros | Elegido por el autor |
| Traducciones | Colaborativas, sobre repositorio público | Elegido por el autor |
| Dirección visual | Diseño propio sobre fondos neutros, con el rojo como color principal y modo claro y oscuro (§10) | Pedida por el autor; pantallas aprobadas en oscuro |
| Tecnología | TypeScript, React, Fastify y SQLite en un solo contenedor (§14) | Aceptada por el autor |
| Licencia | MIT por ahora (§21) | Elegida por el autor |

## 2. Usuarios y principios

| Perfil | Qué necesita |
|---|---|
| **Lector habitual** | Abrir la app y seguir en la línea exacta donde lo dejó, en cualquier dispositivo |
| **Coleccionista** | Ordenar cientos de obras, corregir metadatos y encontrar cualquier cosa |
| **Autor o maquetador** | Escribir capítulos y colocar imágenes, GIF, vídeo y audio con vista previa real |
| **Administrador** | Instalar en minutos, hacer copias de seguridad y dar acceso a su familia |
| **Colaborador** | Traducir sin programar; programar con normas claras |

**Principios, por orden de prioridad cuando choquen:**

1. **La lectura manda.** Dentro del lector no hay nada que no ayude a leer.
2. **Nunca perder el sitio.** La posición sobrevive a cambios de letra, de dispositivo, de conexión y de contenido.
3. **Los archivos son del usuario.** Los originales no se modifican y todo se puede exportar.
4. **El movimiento lo decide el lector.** Ningún GIF, vídeo o sonido se impone.
5. **Privada por defecto.** Sin telemetría ni llamadas externas que el usuario no active.
6. **Simple con poco, potente con mucho.** Un relato suelto no obliga a pasar por volúmenes ni listas.

## 3. Modelo de contenido

```
Biblioteca ─ Obra ─ [Volumen] ─ Capítulo ─ Bloques (texto y multimedia)
                                        └─ Páginas (cómic, manga, PDF)
Serie / universo ─ relaciona obras: secuela, precuela, spin-off, adaptación, edición
```

### Obra de un solo capítulo

No es un tipo especial: es una obra con un capítulo. La interfaz se adapta al número real:

| Capítulos | Ficha | Lector |
|---|---|---|
| 1 | Sin lista de capítulos; botón «Leer» directo y tiempo estimado | Índice por encabezados internos, sin «capítulo siguiente» |
| 2 a 50 | Lista completa | Índice de capítulos |
| Más de 50 | Lista virtualizada, agrupada por volumen o tramos, con «Ir al capítulo…» | Índice con buscador |

Si a un relato se le añade un segundo capítulo, la ficha cambia sola y se conserva el progreso.

### Tipo de obra y perfil de lectura, por separado

- **`kind`** describe qué es: novela, novela ligera, relato, manga, cómic, webtoon, artbook, revista u otro. Solo afecta a etiquetas y filtros.
- **`readingProfile`** decide cómo se muestra:

| Perfil | Uso | Direcciones |
|---|---|---|
| `flow` | Texto adaptable con multimedia | Izquierda-derecha, derecha-izquierda |
| `paged` | Páginas de imagen: manga, cómic, artbook | Izquierda-derecha, derecha-izquierda |
| `strip` | Tira vertical continua: webtoon | Vertical |
| `fixed` | Maquetación fija: PDF, EPUB fijo | Según el archivo |

El perfil se define en la obra y **cada capítulo puede cambiarlo**. Así una novela puede incluir un interludio en cómic. Un formato futuro añade un perfil, no una app nueva.

### Bloques de un capítulo

Los capítulos `flow` se guardan como un documento JSON versionado. Cada bloque tiene un identificador estable, del que dependen el progreso, las notas y los marcadores.

| Grupo | Bloques |
|---|---|
| Texto | Párrafo, encabezado, lista, cita, verso, tabla, código |
| Narrativa | Separador de escena, carta o documento, conversación de chat, panel de sistema (habitual en LitRPG), aviso del autor |
| Multimedia | Imagen, animación, vídeo, audio, galería |
| Interacción | Nota al pie, spoiler, texto desplegable |
| Marcas en línea | Negrita, cursiva, subrayado, tachado, enlace, idioma, _ruby/furigana_, superíndice |

Un bloque desconocido, creado por una versión más nueva, se conserva y se muestra como «contenido no compatible». Nunca se borra.

### Portadas y metadatos

- **Portadas:** varias por obra, por volumen y opcionalmente por capítulo; una activa. Admiten imagen o animación, con versión estática obligatoria. Sin portada, la app compone una con título, autor y color.
- **Metadatos:** título, títulos alternativos, título para ordenar, autores y otros roles, sinopsis, géneros, etiquetas, idioma del contenido, estado de publicación, fechas, editorial, ISBN, serie y posición, clasificación por edad, avisos de contenido, enlaces, licencia y fuente.
- **Campos bloqueables:** una corrección manual no se sobrescribe al reimportar.

## 4. Entrada de contenido

Las cuatro vías terminan en el mismo proceso:

```
detectar → extraer con límites → interpretar → sanear → normalizar → multimedia
        → metadatos → duplicados → vista previa → guardar
```

El original se conserva intacto. El proceso es reanudable, y una obra que falla no detiene las demás.

### 4.1 Importar archivos

| Formato | Resultado | Fase | Observaciones |
|---|---|---|---|
| EPUB 2 y 3 | `flow`; `fixed` si es de maquetación fija | 1 | Imágenes, audio y vídeo incluidos. Sin DRM |
| TXT | `flow` | 1 | Detecta codificación y capítulos |
| Markdown | `flow` | 1 | Metadatos en cabecera YAML |
| HTML o ZIP con HTML | `flow` | 1 | Saneado; medios locales incluidos |
| DOCX | `flow` | 2 | Capítulos a partir de los títulos |
| CBZ, ZIP o carpeta de imágenes | `paged` o `strip` | 3 | Lee `ComicInfo.xml` |
| PDF | `fixed` | 3 | Conversión a texto adaptable, solo experimental |
| CBR, CB7 | `paged` | 3 | Con extractor externo opcional, por la licencia de RAR |
| Paquete propio | Cualquiera | 2 | Copia fiel: obra, medios y metadatos |

**Asistente de importación:**

1. Arrastrar archivos o carpetas, o elegirlos.
2. Elegir entre obra nueva, añadir capítulos a una existente o crear una obra por archivo.
3. Revisar la división en capítulos: unir, separar, renombrar, reordenar y excluir. Se puede ajustar el patrón, como «Capítulo N».
4. Revisar portada y metadatos.
5. Importar en segundo plano, con informe de avisos.

**Duplicados:** por huella del archivo y por título y autor. Opciones: omitir, reemplazar conservando el progreso o guardar como otra edición.

**Estilo del EPUB:** por defecto se adapta al tema de la app. «Usar estilo original» muestra el CSS del libro, saneado y dentro de un marco aislado; llega en la fase 2.

### 4.2 Carpetas vigiladas

- Se enlazan en modo **solo lectura**. La app no mueve, renombra ni borra nada en ellas.
- Combina avisos del sistema con un escaneo periódico, porque muchos NAS y unidades de red no envían avisos.
- Espera a que el archivo termine de copiarse antes de leerlo.
- Si desaparece un archivo, la obra queda «no disponible» y conserva progreso y notas. Si reaparece en otra ruta, se reconoce por su huella.
- Editar una obra enlazada crea una copia gestionada y avisa de ello.

**Formato de carpeta para autores**, legible y apto para Git:

```
Mi novela/
├─ work.yaml              título, autor, etiquetas, perfil
├─ cover.jpg
├─ 01-la-llegada.md
├─ 02-el-faro.md
└─ media/
   ├─ mapa.png
   └─ tormenta.mp4
```

### 4.3 Editor integrado

Ver [§9](#9-editor).

### 4.4 Extensiones de fuentes

Permiten conectar catálogos externos. Es la parte con más riesgo técnico y legal, y por eso va al final.

**Precedente.** En enero de 2024 Kakao Entertainment amenazó legalmente a Tachiyomi. El proyecto retiró sus extensiones y cesó el desarrollo. En junio de 2024 un aviso DMCA de Sony eliminó unas 200 extensiones de Aniyomi. Reglas que se derivan:

- El repositorio oficial **no incluye, enlaza ni recomienda** extensiones de sitios sin autorización.
- La app no salta DRM, muros de pago ni sistemas antibots.
- Las extensiones viven en repositorios de terceros que el administrador añade a mano, con aviso claro.
- Como ejemplo oficial solo hay un conector **OPDS**, el estándar de catálogos de libros, y una extensión de muestra con contenido de dominio público.

**Contrato:** `search`, `getWork`, `listChapters`, `getChapter` y `checkUpdates`, más un manifiesto con versión, dominios permitidos y ajustes.

**Aislamiento:**

| Opción | A favor | En contra |
|---|---|---|
| **JavaScript en QuickJS sobre WebAssembly** (recomendada) | Sin acceso a disco ni procesos; se instala con un clic | API limitada; más trabajo inicial |
| Servicio HTTP externo | Aislamiento total; cualquier lenguaje | Obliga a instalar otro contenedor |
| Módulo de Node normal | Muy fácil de programar | Acceso completo al servidor: **descartada** |

El servidor hace las peticiones por la extensión: solo a dominios declarados, con límite de frecuencia y tamaño y sin acceso a la red local.

**Seguimiento:** las obras de una fuente pueden buscar capítulos nuevos cada cierto tiempo y descargarlos para leer sin conexión.

## 5. Lector

### 5.1 Comportamiento común

- La interfaz se oculta al leer. Reaparece al tocar el centro, mover el ratón hacia un borde o pulsar `Esc`.
- Al abrir una obra se va **directo a la última posición**.
- Tras saltar por el índice, una nota o la búsqueda, aparece «Volver a donde estabas».
- Los ajustes se aplican al instante, con el texto visible detrás y la posición intacta.
- Los ajustes tienen tres niveles: globales, por perfil de lectura y por obra. El panel indica a cuál afecta el cambio.
- La pantalla no se apaga mientras se lee, si el navegador lo permite.

### 5.2 Texto (`flow`)

**Modos:** páginas, doble página, desplazamiento por capítulo y desplazamiento infinito entre capítulos.

| Ajuste | Opciones |
|---|---|
| Fuente | Selección con licencia libre, una para dislexia y carga de fuentes propias |
| Texto | Tamaño, grosor, interlineado, espacio entre letras, palabras y párrafos, sangría |
| Página | Ancho de línea, márgenes, alineación, partición de palabras según el idioma |
| Tema | Bruma, Blanco, Sepia, Gris, Noche, Negro OLED, Tinta electrónica, Alto contraste y propio |
| Luz | Atenuación por debajo del brillo del sistema, calidez, cambio por horario |
| Atención | Regla de lectura, párrafo resaltado, desplazamiento automático |
| Información | Página, porcentaje, tiempo restante del capítulo y de la obra, reloj; cada una se puede ocultar |

**Herramientas al seleccionar texto:** resaltar en varios colores, anotar, copiar con cita, buscar en la obra, definir, traducir y leer desde aquí. Definir y traducir abren un servicio configurado por el usuario y no envían nada antes de activarlo.

**Lectura en voz alta:** voces del dispositivo, velocidad, resaltado del párrafo, temporizador de apagado y descripción opcional de las imágenes.

**Notas al pie:** se abren en una ventana junto al texto, sin perder el sitio.

### 5.3 Páginas (`paged`)

- Una o dos páginas, con detección de páginas dobles y corrección del desfase de portada.
- Sentido occidental o japonés; se invierten gestos, teclas y barra de progreso.
- Ajuste a ancho, alto, pantalla o tamaño original; zoom por gesto, rueda y doble toque.
- Recorte de márgenes, brillo, contraste, escala de grises y fondo.
- Miniaturas para saltar y precarga de las páginas siguientes.
- Más adelante: lectura viñeta a viñeta.

### 5.4 Tira (`strip`)

Ancho ajustable, separación entre imágenes, desplazamiento automático, zonas de toque y transición al capítulo siguiente. Las imágenes muy altas se dividen al servirlas, porque los móviles fallan con mapas de bits enormes.

### 5.5 Controles

| Acción | Teclado | Táctil |
|---|---|---|
| Avanzar o retroceder | Flechas, espacio, `RePág`/`AvPág` | Toque lateral o deslizar |
| Mostrar controles | `Esc` | Toque central |
| Índice | `T` | Botón |
| Ajustes de lectura | `A` | Botón |
| Marcador | `B` | Toque en la esquina |
| Buscar en la obra | `Ctrl`+`F` | Botón |
| Capítulo anterior o siguiente | `[` y `]` | Botones al final |
| Pantalla completa | `F` | Botón |
| Pausar toda animación | `P` | Botón |

Teclas y zonas se pueden cambiar, con preajustes para una mano, para zurdos y para mandos de pasar página.

### 5.6 Fin de capítulo y de obra

- **Capítulo:** resumen discreto, siguiente capítulo y estado de descarga. Sin cuenta atrás automática.
- **Obra:** marcar como terminada, valorar, escribir una reseña privada, siguiente de la serie y opción de releer.

## 6. Multimedia

Un capítulo admite cualquier número de imágenes, GIF, vídeos y audios, sueltos o en galerías.

### Presentación

| Elemento | Opciones |
|---|---|
| Colocación | En el texto, ancho de columna, ancho completo, a un lado o a pantalla completa como «lámina» |
| Galería | Mosaico, carrusel, tira o comparación antes/después |
| Datos | Pie, texto alternativo, autoría, marca de spoiler o contenido sensible |
| Visor | Zoom, desplazamiento entre todos los medios del capítulo, vuelta al punto exacto |

**Álbum de la obra:** reúne todos los medios en la ficha. Los de capítulos no leídos aparecen velados para no revelar la trama.

### Comportamiento

| Medio | Por defecto | El lector puede |
|---|---|---|
| Imagen | Carga al acercarse, espacio reservado para que el texto no salte | Ampliar, ocultar, invertir en tema oscuro |
| GIF | Se reproduce solo si está visible | Tocar para reproducir, una sola vez o siempre quieto |
| Vídeo | Muestra una imagen fija y espera al usuario | Activar reproducción silenciosa, velocidad, subtítulos, ventana flotante |
| Audio | Nunca empieza solo | Ambiente por escena, volumen propio, reproductor persistente |

- Con «reducir movimiento» en el sistema, todo empieza quieto.
- En datos móviles o con ahorro de datos, se cargan versiones ligeras y el vídeo espera.
- Se avisa de destellos si el autor lo ha marcado.
- En modo páginas, una lámina ocupa su propia página y no se corta.

### Procesamiento en el servidor

- **Imágenes:** varios tamaños en formatos modernos, miniatura borrosa y color dominante.
- **GIF:** se conserva el original y se sirve como vídeo silencioso en bucle, normalmente mucho más ligero.
- **Vídeo y audio:** se sirven por tramos para poder saltar. FFmpeg crea la imagen fija y, si hace falta, una versión compatible.
- Sin FFmpeg la app funciona: sirve los originales y avisa de lo que no podrá convertir.
- Los archivos idénticos se guardan una sola vez.

## 7. Seguimiento de lectura

### Posición

Un porcentaje no basta: cambia con la letra y con cada edición. Cada posición guarda:

```ts
type Locator = {
  chapterId: string;
  contentRevision: number;
  target:
    | { type: "block"; blockId: string; charOffset: number }
    | { type: "page"; pageId: string; index: number };
  quote?: string; // nearby text, used when the block changed
  chapterProgress: number; // 0..1, last resort
};
```

Recuperación en orden: bloque exacto, texto cercano, porcentaje. Si solo queda el último, la app avisa de que la posición es aproximada.

Los vídeos y audios largos recuerdan aparte su minuto.

### Estados

- **Obra:** pendiente, leyendo, en pausa, terminada, abandonada, releyendo.
- **Capítulo:** sin empezar, empezado, leído. Se marca leído al llegar al final; se puede cambiar a mano, uno a uno, por rango o «todos los anteriores».
- **Progreso de la obra:** ponderado por longitud, no por número de capítulos.
- **Relecturas:** cada una guarda sus fechas y su progreso; las anteriores no se borran.
- **Obra terminada con capítulos nuevos:** pasa a «novedades» sin perder su fecha de fin.

### Estadísticas y objetivos

Tiempo, palabras, páginas, ritmo, calendario de actividad, obras terminadas y distribución por género. Los objetivos y rachas son **opcionales y vienen desactivados**. El tiempo se detiene tras un rato sin actividad. Todo es privado y se puede exportar o borrar.

Las fórmulas de tiempo restante usan la velocidad real del lector; hasta tener datos, un valor medio que se identifica como estimación.

### Notas y marcadores

Marcadores, resaltados y notas en una vista común con filtros por obra, color y fecha. Se exportan a Markdown y JSON. Si el texto se edita, la nota se reubica; si no es posible, se conserva como «sin ubicar» con su cita.

## 8. Biblioteca, ficha y búsqueda

### Inicio

Por este orden, y ocultando lo que esté vacío: continuar leyendo, capítulos nuevos, siguiente de una serie, añadido hace poco, pendientes y «sorpréndeme». Las filas se pueden reordenar u ocultar.

### Biblioteca

- **Vistas:** portadas, lista, tabla con columnas a elegir y mural.
- **Densidad:** amplia, normal y compacta.
- **Filtros:** estado, tipo, género, etiqueta, autor, serie, idioma, duración, valoración, clasificación, con multimedia, sin conexión y problemas de metadatos. Se combinan y se guardan.
- **Colecciones:** manuales, con orden propio, e inteligentes, definidas por filtros.
- **Selección múltiple:** etiquetar, cambiar estado, mover, corregir, exportar, descargar y borrar.
- **Borrado:** papelera de 30 días. En obras enlazadas solo se quita de la biblioteca; el archivo no se toca.

### Ficha de obra

Portada, título, autores, sinopsis con opción de ocultar spoilers, botón principal contextual («Empezar», «Continuar, capítulo 12», «Releer»), progreso, tiempo restante, capítulos con filtros y descarga, álbum, notas, serie y ediciones, datos y archivos.

### Búsqueda

Una sola búsqueda (`Ctrl`+`K`) para obras, autores, capítulos, texto completo, notas y acciones. Ignora tildes y mayúsculas, muestra el fragmento y abre en el punto exacto. Opción «solo hasta donde he leído» para evitar spoilers. El texto completo solo devuelve resultados de bibliotecas a las que el usuario tiene acceso.

## 9. Editor

- **Estructura:** panel con volúmenes y capítulos, arrastrar para ordenar, dividir y unir.
- **Escritura:** barra discreta, menú `/`, atajos de Markdown y pegado limpio desde Word o Google Docs.
- **Multimedia:** arrastrar varios archivos, crear galerías, recortar portada, añadir pie, texto alternativo, créditos y subtítulos.
- **Vista previa real:** usa el mismo componente que el lector, en móvil, tableta y escritorio y con distintos temas.
- **Guardado:** automático en local y en el servidor. Un capítulo tiene **borrador** y **versión publicada**; los lectores solo ven la segunda.
- **Historial:** versiones con comparación y restauración.
- **Dos editores a la vez:** el segundo ve un aviso y puede entrar en solo lectura o tomar el control. No hay edición simultánea.
- **Comprobaciones antes de publicar:** imágenes sin texto alternativo, medios que faltan, enlaces rotos y capítulos vacíos. Avisan, no bloquean.
- **Exportar:** EPUB 3, Markdown con medios y paquete propio. En EPUB, cada vídeo lleva imagen de reserva porque muchos lectores no lo reproducen.

## 10. Propuestas de UI

### Dirección elegida

El diseño está en `UI.pen`: el inicio en claro y oscuro, y el resto de pantallas en oscuro. El modo claro de las demás no se dibuja: sale de los tokens de color. La primera versión seguía de cerca a olympuszyz.com y el autor la descartó: quiere un diseño propio, con el rojo como color principal pero no único. La organización del móvil sí le gusta y se mantiene.

**Escritorio**

- Menú lateral plegable con las secciones, las listas propias, el cambio de tema y la cuenta. Arriba, la búsqueda y «Añadir obra».
- Carrusel de obras destacadas, con texto e ilustración separados, junto a «Continuar leyendo». Debajo de la tarjeta, centradas, unas líneas finas indican la posición entre dos flechas sin fondo.
- «Nuevos capítulos» en fichas horizontales, con filtro por tipo y los dos últimos capítulos.
- «Novelas con imágenes, vídeo y audio», con un fragmento del texto y el número de medios. Es lo propio de esta app.

**Móvil**

- Obra destacada en vertical, «Continuar leyendo» deslizable, «Nuevos capítulos» en dos columnas y barra inferior.

**Uso del color**

- **Fondos neutros:** grafito en oscuro; gris claro y blanco en claro. Nunca teñidos de rojo.
- **Rojo:** la acción principal, el capítulo más reciente, la sección activa y la marca.
- **Azul tinta:** el progreso de lectura y los medios de cada obra.
- **Verde, ámbar y naranja:** correcto, atención y error. El error es naranja para no confundirse con el rojo de la app.

| Color | Oscuro | Claro |
|---|---|---|
| `surface` | `#121417` | `#F1F3F6` |
| `surface-raised` | `#1B1E23` | `#FFFFFF` |
| `surface-pressed` | `#2A2E35` | `#E3E7ED` |
| `border` | `#30353E` | `#D3D9E1` |
| `text` | `#F1F3F5` | `#14181F` |
| `text-muted` | `#A5ACB8` | `#535C6A` |
| `accent` | `#DB2B36` | `#CC1C29` |
| `accent-text` | `#FF7078` | `#B5121E` |
| `progress` | `#8DB4E6` | `#2B5C94` |
| `track` | `#363C46` | `#D5DBE4` |
| `success` | `#6FC79A` | `#1F7046` |
| `warning` | `#E8B45A` | `#855600` |
| `danger` | `#FF9A6B` | `#A8400A` |

Son los principales. La lista completa está en `design/tokens.json`: 42 colores con su valor en oscuro y en claro y su uso, los cinco temas del lector, tipografía, espacios, esquinas y alturas de los controles. La lámina `Design Tokens` de `UI.pen` los muestra en los dos modos.

| Grupo | Qué resuelve |
|---|---|
| Superficies | Fondo, tarjetas, puntero encima, selección, fundido de la ficha, borde decorativo y borde de control |
| Texto | Principal, secundario y desactivado |
| Rojo | Normal, puntero encima, pulsado, texto encima y rojo como texto |
| Lectura y estados | Avance, parte vacía, correcto, atención y error |
| Controles y profundidad | Foco, interruptor, sombras y capa tras los diálogos |
| Sobre imagen | Texto, degradado, botones, barra de vídeo y visor; iguales en los dos modos |
| Notas y subrayados | Cuatro colores, con versión para subrayar y para etiquetar |

- El archivo declara qué colores se usan juntos y su contraste mínimo: 4,5:1 para texto y 3:1 para controles. Los 158 pares lo cumplen y una prueba lo vigilará.
- El rojo no se usa como fondo suave: las etiquetas y avisos llevan fondo neutro, para que el modo claro no se vuelva rosa.
- Cada tema del lector tiene además su propio panel, borde y color de enlace. No dependen del modo de la app.

Las obras y portadas de muestra son inventadas y están en `design/covers/`; las ilustraciones interiores, en `design/art/`.

**Pantallas dibujadas**

| Zona | Escritorio | Móvil |
|---|---|---|
| Descubrir | Inicio, novedades, búsqueda | Inicio, novedades, búsqueda, menú «Más» |
| Biblioteca | Cuadrícula, tabla, ficha (capítulos, álbum, notas, datos y archivos), ficha de un solo capítulo, listas, contenido de una lista, serie, descargas, papelera | Las mismas, sin la tabla |
| Lectura | Novela, ajustes de lectura, manga, tira vertical, visor de medios, fin de capítulo | Las mismas |
| Actividad | Resumen, historial, notas | Resumen, historial, notas |
| Creación | Crear, importar, editor | Crear, importar, editor |
| Ajustes | Apariencia, lectura, audio y vídeo, avisos, accesibilidad, atajos, cuenta y sesiones, privacidad y datos | Menú de ajustes, apariencia, lectura |
| Administración | Resumen, bibliotecas, carpetas, tareas, copias de seguridad, registro, usuarios, extensiones | Resumen, usuarios, extensiones |
| Entrada | Acceso, primer inicio | Acceso, primer inicio |
| Estados | Vacío, cargando, sin conexión, diálogos y avisos | Usan los mismos componentes |

En **tableta** están dibujados el inicio, la biblioteca, la ficha, los ajustes y el lector en vertical, y el manga a doble página en horizontal. Las demás pantallas siguen el mismo patrón: carril lateral y el contenido de escritorio en dos columnas.

Las secciones de ajustes y administración que no aparecen en móvil usan la misma lista de filas que las dibujadas.

**Componentes**

`UI.pen` incluye una biblioteca con 53 componentes, de los que se componen las pantallas. Se agrupan en acciones y campos, navegación, obras y capítulos, listas y avisos, y lector. Cada uno pasará a ser un componente de `packages/ui` con el mismo nombre y las mismas variantes.

### Direcciones exploradas antes

Las cuatro están dibujadas en el lienzo de diseño que acompaña a este documento.

| | A. Ambiente | B. Página | C. Catálogo | D. Viñetas |
|---|---|---|---|---|
| **Idea** | La app toma los colores de la obra que estás leyendo | Un libro bien compuesto; manda la tipografía | Una herramienta para colecciones grandes | La composición de una página de cómic |
| **Inicio** | Obra actual a toda pantalla y tira de portadas | Sumario con fragmento del punto donde lo dejaste | Tabla, filtros y panel de detalle | Mosaico de viñetas de tamaños distintos |
| **Fuerte en** | Emoción, multimedia, móvil | Novela, calma, legibilidad | Cientos de obras, metadatos, teclado | Manga, cómic, personalidad |
| **Débil en** | Depende de buenas portadas | Luce menos con vídeo y cómic | Fría; peor en móvil | Cansa con mucho texto |

### Qué se conserva de ellas

La portada elegida sustituye a «Ambiente» como base. Para las demás pantallas se propone tomar lo que cada dirección resuelve mejor:

- De **Ambiente**, los colores de la portada en la ficha de la obra. El rojo sigue siendo el color de la app.
- De **Página**, la composición y los temas del lector de texto.
- De **Catálogo**, la vista de tabla de la biblioteca y las pantallas de administración.
- De **Viñetas**, el mosaico del álbum y de las galerías.

En la ficha, el color de la portada se corrige siempre hasta cumplir el contraste, y sin portada se usa la paleta generada de la obra. Una opción «Color fijo» desactiva el efecto.

### Sistema visual

- **Color por funciones**, no por nombre: `surface`, `surface-raised`, `text`, `text-muted`, `accent`, `on-accent`, `border`, `danger`. Los valores salen de `design/tokens.json`. El tema de la app y el del lector son independientes.
- **Tipografía:** Archivo para la interfaz y Literata para leer, ambas de licencia libre y servidas desde el propio servidor.
- **Movimiento:** breve y solo para explicar un cambio, como la portada que se convierte en ficha. Desaparece con «reducir movimiento».
- **Iconos:** un único juego de línea, siempre con etiqueta en la navegación principal.
- **Logo:** una R cuya asta es una cinta de marcapáginas que cuelga por debajo de la línea. Los archivos están en `design/logo/` y los componentes, en la lámina `Brand` de `UI.pen`. Por debajo de 24 px se usa `favicon.svg`, dibujado para ese tamaño.

## 11. Pantallas, navegación y responsive

### Mapa

```
Primer inicio ─ idioma, cuenta de administrador, biblioteca, primera importación
Acceso ─ usuarios de la instalación
Inicio
Biblioteca ─ Obra ─ Lector
           ├ Colecciones, series, autores
           └ Papelera
Buscar
Actividad ─ resumen, historial, notas y marcadores
Crear ─ importar, obra nueva, borradores ─ Editor
Descargas ─ obras sin conexión, espacio del dispositivo
Extensiones ─ instaladas, repositorios, permisos
Ajustes ─ apariencia, lectura, multimedia, idioma, accesibilidad, cuenta, dispositivos
Administración ─ bibliotecas, usuarios, tareas, almacenamiento, copias, registro, sistema
```

### Adaptación

| Ancho | Navegación | Contenido |
|---|---|---|
| Hasta 599 px | Barra inferior: Inicio, Biblioteca, Buscar, Actividad, Más | Una columna; paneles desde abajo; acciones al alcance del pulgar |
| 600 a 1023 px | Carril lateral de iconos con texto | Dos columnas; doble página en horizontal |
| 1024 a 1599 px | Barra lateral plegable | Lista y detalle |
| Desde 1600 px | Barra lateral | Más columnas, sin alargar las líneas de texto |

- Los componentes responden al espacio de su contenedor, no solo al de la ventana.
- Se respetan muescas, teclado en pantalla, giro y plegables; al girar se mantiene la posición.
- No hay funciones que dependan de pasar el ratón por encima.
- Editor en móvil: texto, medios y orden de capítulos. La maquetación avanzada pide tableta o escritorio.

## 12. Accesibilidad

Objetivo: **WCAG 2.2, nivel AA**.

- Uso completo con teclado y lector de pantalla; foco visible y devuelto a su sitio al cerrar paneles.
- El modo páginas mantiene en el árbol accesible todo el capítulo en orden, no solo la página visible.
- Zoom del 400 % sin perder contenido y objetivos táctiles de 44 px.
- Nada se comunica solo por color; subtítulos y transcripciones en vídeo y audio.
- Fuente para dislexia, espaciado amplio, alto contraste y reducción de movimiento dentro de la app, además de los ajustes del sistema.

## 13. Idiomas y traducción colaborativa

**Se separan tres idiomas:** interfaz, contenido de cada obra y metadatos. Una interfaz en castellano puede mostrar una novela japonesa con su partición, voz y dirección correctas.

### Archivos

```
packages/i18n/locales/
├─ es/  common.json  library.json  reader.json  editor.json  admin.json  errors.json
└─ en/  …
```

- **i18next**, con claves en inglés y por significado: `reader.settings.fontSize`, no el texto completo.
- El castellano es el **idioma fuente**. Si falta una traducción se muestra la inglesa cuando exista y, si no, la castellana.
- Plurales, género y variables con las reglas de i18next; nunca frases construidas a trozos.
- Fechas, números, duraciones y orden alfabético con `Intl`.
- El servidor devuelve **códigos de error**, no frases.
- CSS con propiedades lógicas desde el primer día, para admitir árabe o hebreo.
- Cada idioma se carga aparte. Añadir uno exige una carpeta, no tocar código.

### Colaboración

1. **Weblate** para traducir desde el navegador, sin Git. Su plan Libre es gratuito para proyectos públicos con licencia libre. También se aceptan _pull requests_.
2. Contexto para traductores en `TRANSLATING.md`, con un glosario: obra, capítulo, volumen, tira, borrador. El formato JSON de i18next no admite comentarios por clave en Weblate, así que el nombre de cada clave debe explicar dónde se usa.
3. En cada cambio, `i18next-cli` comprueba claves ausentes, textos sin traducir en el código y variables que no coinciden. Una traducción incompleta avisa, pero solo el idioma fuente bloquea.
4. Un **pseudoidioma** con textos más largos detecta recortes antes de que lleguen los traductores.
5. El selector muestra el porcentaje traducido y agradece a los colaboradores.

## 14. Arquitectura técnica

### Enfoques valorados

| Enfoque | A favor | En contra |
|---|---|---|
| **A. SPA con React + API con Fastify + SQLite** (recomendado) | Un contenedor y un archivo de base de datos; buen uso sin conexión; API clara para otras apps; TypeScript en todo | Hay que diseñar la API con cuidado |
| B. Next.js de extremo a extremo | Muchas piezas resueltas | Pensado para páginas en servidor; complica el modo sin conexión y no aporta SEO tras un acceso privado |
| C. SvelteKit + PostgreSQL | Cliente ligero; base de datos potente | Segundo servicio que mantener; menos colaboradores potenciales y menos editores ricos maduros |

### Piezas

| Capa | Elección | Motivo |
|---|---|---|
| Lenguaje | TypeScript estricto, Node 24 | Tipos comunes entre cliente y servidor |
| Monorepo | pnpm workspaces | Límites claros sin herramientas pesadas |
| Web | React, Vite, TanStack Router y Query | Rutas y datos tipados; navegación rápida |
| Estilos | CSS Modules con variables CSS | Temas en vivo y contribución sencilla |
| Editor | Tiptap, solo su núcleo MIT | Bloques propios con vistas en React |
| Servidor | Fastify con esquemas Zod | Validación y OpenAPI desde una misma definición |
| Datos | SQLite, Drizzle y FTS5 | Sin servicio aparte; búsqueda de texto incluida |
| Trabajos | Cola en SQLite con procesos separados | Sin Redis; se reanuda tras un reinicio |
| Medios | sharp y FFmpeg opcional | Tamaños, miniaturas y conversión |
| Sin conexión | Service Worker e IndexedDB | Lectura descargada y cambios pendientes |
| Pruebas | Vitest y Playwright | Lógica y recorridos reales |
| Normas de código | Biome, Stylelint y dependency-cruiser | Lint y formato, tokens y límites entre paquetes |

FTS5 necesita migraciones SQL escritas a mano, que Drizzle Kit permite añadir. Las versiones probadas están en el [plan de desarrollo](../plans/2026-12-28-development-plan.md).

### Estructura

```
apps/
├─ web/               interfaz y PWA
└─ server/            API, trabajos, archivos
packages/
├─ content/           esquema de bloques, migraciones, saneado, locators
├─ reader/            motor de lectura por perfiles, sin conocer la API
├─ importers/         un módulo por formato
├─ api-contract/      esquemas Zod y cliente tipado
├─ ui/                componentes y variables de diseño
├─ i18n/              traducciones y utilidades
└─ extension-sdk/     contrato y herramientas de extensiones
docs/
```

**Límites que no se cruzan:**

- `content` no depende de React, Node ni la base de datos.
- `reader` recibe contenido y emite eventos de posición. No hace peticiones. Lector y vista previa del editor usan este paquete.
- Cada importador recibe un archivo y devuelve un documento normalizado con avisos. No escribe en la base de datos.
- La web solo habla con el servidor mediante `api-contract`.
- El nombre de la app vive en un único archivo de configuración.

### Interfaz modular

La interfaz no se toca cuando cambia el código que hay detrás. Solo cambia para añadir una función nueva, corregir un fallo visual o de accesibilidad, o por un cambio de diseño pedido por el autor.

| Capa | Qué hace | Qué no hace |
|---|---|---|
| `design/tokens.json` | Define colores, letra y medidas | |
| `packages/ui` | Dibuja componentes con los datos y acciones que recibe | Pedir datos, conocer rutas, contener textos o reglas de negocio |
| Pantallas de `apps/web` | Colocan componentes de `ui` | Definir colores, medidas o estilos propios de un componente |
| Conectores de `apps/web` | Piden los datos, los convierten a lo que espera la pantalla y ejecutan las acciones | Dibujar |

- Un cambio en la API o la base de datos se absorbe en el conector. Las propiedades de los componentes no copian la forma de la API.
- Añadir una variante es preferible a modificar una existente. Las propiedades nuevas son opcionales, para no romper los usos actuales.
- Los componentes se amplían con huecos para contenido, no con casos especiales para una pantalla.
- Reglas de lint impiden importar la API desde `ui` y escribir colores o medidas fuera de los tokens.
- Cada componente tiene una captura de referencia por variante, en claro y oscuro. Si una captura cambia sin ser el objetivo del cambio, la integración continua falla.

### Recorrido de lectura

1. La web pide la obra y el capítulo; si está descargado, sale del dispositivo.
2. `reader` elige el perfil, muestra el contenido y restaura el `Locator`.
3. Emite la posición al detenerse; se guarda primero en IndexedDB.
4. Se envía agrupada al servidor, que resuelve conflictos y avisa a los demás dispositivos abiertos.

### Instalación

Una imagen Docker para x86-64 y ARM64, con dos volúmenes: `/data` para la base de datos y los medios, y `/library` para las carpetas del usuario, en solo lectura. También podrá ejecutarse con Node en Windows, macOS y Linux.

- `/data` debe estar en disco local: SQLite no es fiable sobre muchas unidades de red.
- **HTTPS es necesario** para instalar la app y leer sin conexión desde otros dispositivos. Los navegadores solo permiten esas funciones en conexiones seguras o en `localhost`. La guía cubrirá un proxy inverso y una red privada como Tailscale. Por HTTP la app funciona, pero avisa de lo que falta.

## 15. Modelo de datos

| Grupo | Tablas |
|---|---|
| Cuentas | `users`, `sessions`, `devices`, `api_tokens`, `user_settings` |
| Bibliotecas | `libraries`, `library_access`, `watched_folders` |
| Catálogo | `works`, `work_titles`, `volumes`, `chapters`, `people`, `work_people`, `tags`, `work_tags`, `series`, `work_relations` |
| Contenido | `chapter_revisions`, `chapter_pages`, `source_files` |
| Medios | `assets`, `asset_variants`, `asset_usages`, `covers` |
| Lectura | `work_states`, `read_throughs`, `chapter_progress`, `reading_sessions`, `media_progress` |
| Anotaciones | `bookmarks`, `annotations` |
| Organización | `collections`, `collection_items`, `saved_filters`, `ratings` |
| Sistema | `jobs`, `extensions`, `extension_repositories`, `audit_log`, `search_index` |

Reglas principales:

- Identificadores UUIDv7, para poder crear datos sin conexión.
- `chapter_revisions` no se modifica: publicar crea una revisión y el capítulo apunta a la vigente.
- Los medios se identifican por SHA-256 y se borran solo cuando nada los usa, revisiones incluidas.
- Todo dato de lectura pertenece a un usuario. El catálogo se comparte; el progreso, no.
- Orden de capítulos con clave ordenable, para mover uno sin renumerar 900. La etiqueta visible («12.5», «Extra») va aparte.

## 16. Sin conexión y sincronización

- **Descargas** por capítulo, por obra o «siguientes N capítulos», con elección de calidad y espacio usado visible.
- Marcadores, notas, estados y progreso hechos sin conexión se envían al volver.
- **iOS:** no ofrece sincronización en segundo plano. La cola se envía al abrir o volver a la app. Además, el sistema puede borrar datos de sitios sin uso: se pide almacenamiento persistente, se recomienda instalar la app y se comprueba que cada descarga siga completa.

| Dato | Conflicto entre dispositivos |
|---|---|
| Posición | Vale la más reciente. Si otra está más avanzada, se ofrece «Ir al capítulo 14, leído en la tableta» |
| Capítulo leído | Se une; desmarcarlo a mano prevalece si es posterior |
| Notas | Si ambas cambiaron, se conservan las dos |
| Ajustes | Último cambio por campo; tamaño de letra y modo son propios de cada dispositivo |
| Borrados | Se registran para que un dispositivo antiguo no los devuelva |

Se usa la hora del servidor para corregir relojes desajustados. Cada operación lleva identificador, por lo que repetirla no duplica nada.

## 17. Usuarios, permisos y seguridad

| Rol | Puede |
|---|---|
| Administrador | Todo, incluidos usuarios, carpetas y extensiones |
| Editor | Importar, crear y editar en sus bibliotecas asignadas |
| Lector | Leer, anotar, descargar y organizar sus colecciones |
| Infantil | Leer obras dentro de su clasificación; ajustes con PIN |

- El acceso se concede por biblioteca y se comprueba en el servidor, **también para medios, portadas y búsqueda**.
- El administrador no ve las notas ni el historial de otros desde la app. Se explica con honestidad que quien controla el servidor puede acceder a los archivos.
- Contraseñas con Argon2id, sesiones en cookies `HttpOnly` y `SameSite`, límite de intentos, revocación por dispositivo. Más adelante, _passkeys_ y OIDC.

| Amenaza | Medida |
|---|---|
| Código en EPUB, HTML o SVG | Lista de elementos permitidos, sin scripts, política de contenido estricta, medios con tipo verificado |
| Archivos comprimidos maliciosos | Límites de tamaño, número y proporción; rutas comprobadas |
| Fallos en FFmpeg o conversores | Proceso aparte, sin red, con límite de tiempo y memoria |
| Peticiones a la red interna | Bloqueo de direcciones privadas, comprobado tras resolver el dominio y en cada redirección |
| Contenido remoto en un libro | No se carga; se ofrece importarlo |
| Extensión dañina | Aislamiento y permisos (§4.4) |

## 18. Administración

- Asistente de primer inicio, que se cierra al crear el primer administrador.
- Tareas con progreso, reintento y motivo del fallo.
- Almacenamiento por biblioteca, tipo de medio y versiones; limpieza con vista previa.
- **Copias de seguridad** programadas y comprobadas, hechas con el mecanismo propio de SQLite y no copiando el archivo en uso. Incluyen base de datos, medios gestionados y ajustes. La restauración también se prueba.
- Antes de actualizar el esquema se hace una copia automática.
- Aviso de versiones nuevas, desactivado hasta que el usuario lo permita.
- Registro técnico descargable, sin títulos ni datos de lectura.
- OPDS para usar la biblioteca desde otros lectores.

## 19. Errores y estados vacíos

Cada mensaje dice qué ha pasado y qué hacer.

| Situación | Respuesta |
|---|---|
| Biblioteca vacía | «Aún no hay obras» con «Importar» y «Escribir una» |
| Archivo con DRM | «Este EPUB está protegido y no se puede abrir». Se guarda en el informe, no se intenta desbloquear |
| Importación parcial | La obra entra y se listan los capítulos o medios con problemas |
| Medio que no carga | Espacio reservado, texto alternativo y «Reintentar»; la lectura sigue |
| Vídeo incompatible | Imagen fija, descarga y sugerencia de conversión |
| Servidor sin conexión | Aviso discreto; lo descargado sigue disponible |
| Espacio insuficiente | Se comprueba antes de empezar y se ofrece calidad menor |
| Capítulo eliminado | Se abre el más cercano y se conserva la nota de la posición |
| Sesión caducada | Se pide acceso sin cerrar la lectura ni perder cambios |

## 20. Calidad y pruebas

### Presupuestos

Son objetivos para comprobar en integración continua, medidos en un móvil de gama media y con 5.000 obras de prueba.

| Medida | Objetivo |
|---|---|
| Reanudar una obra descargada | Menos de 1 s |
| Contenido principal de Inicio (LCP) | Menos de 2,5 s |
| Respuesta a una interacción (INP) | Menos de 200 ms |
| Salto visual (CLS) | Menos de 0,1 |
| JavaScript inicial del lector, comprimido | Menos de 200 KB, sin el editor |
| Búsqueda en catálogo | Menos de 100 ms en el servidor |
| Memoria del servidor en reposo | Menos de 250 MB |

### Pruebas

- **Unitarias:** esquema, migraciones, `Locator`, conflictos y división de capítulos.
- **Importadores:** archivos de muestra reales y de creación propia, incluidos dañados y maliciosos, con resultado esperado guardado.
- **Propiedades:** para cualquier edición, una posición se recupera o se declara aproximada; nunca falla en silencio.
- **Integración:** API con SQLite real, permisos en cada ruta.
- **Recorridos:** importar, leer, cambiar letra, cambiar de dispositivo, perder conexión y volver, en Chromium, Firefox y WebKit.
- **Visuales y de accesibilidad:** capturas de cada componente de `ui`, temas, tamaños de pantalla, pseudoidioma y dirección derecha-izquierda.
- **Manual en iPhone e iPad reales** antes de cada versión: la emulación no reproduce sus límites.

## 21. Repositorio público

**Licencia: MIT por ahora.** Permite a cualquiera usar, modificar y vender el código, también en productos cerrados, si conserva el aviso de licencia. Es libre y sirve para Weblate.

Se puede cambiar más adelante, con dos límites:

- Lo ya publicado con MIT sigue siendo MIT para quien lo tenga. El cambio solo afecta a las versiones nuevas.
- Mientras el autor sea el único titular del código, decide solo. Las contribuciones ajenas recibidas con MIT pueden incluirse en un proyecto AGPL si se conservan sus avisos. El camino contrario, de AGPL a MIT, exige el permiso de cada persona que haya contribuido.

Contenido inicial:

- `README` en inglés y castellano con capturas y guía rápida.
- `CONTRIBUTING`, `TRANSLATING`, `CODE_OF_CONDUCT`, `SECURITY` y plantillas de incidencias.
- Obras de ejemplo propias o de dominio público, con su licencia indicada.
- Integración continua, versiones semánticas, notas de versión e imágenes firmadas.
- Política sobre extensiones (§4.4) visible desde el primer día.

## 22. Fases

Antes de las fases va un MVP con inicio, lector y crear la obra, pedido por el autor y detallado en el [plan del MVP](../plans/2026-12-28-mvp-plan.md). Cada fase termina con algo utilizable. El [plan de desarrollo](../plans/2026-12-28-development-plan.md) detalla sus tareas, su orden y las pantallas de cada una. La primera versión pública razonable es la de la fase 2.

| Fase | Entrega | Se da por terminada cuando |
|---|---|---|
| **0. Cimientos** | Monorepo, base de datos, cuentas, sistema visual, traducciones, Docker | Se instala, se crea una cuenta y la interfaz cambia de idioma |
| **1. Leer** | EPUB, TXT, Markdown y HTML; biblioteca, ficha, lector de texto con imagen, GIF, vídeo y audio; progreso | Una novela larga y un relato suelto se leen de principio a fin en móvil y escritorio, y continúan en otro dispositivo |
| **2. Crear** | Editor, galerías, historial, DOCX, exportación, notas, búsqueda de texto, copias de seguridad | Se escribe una obra multimedia, se exporta y se reimporta sin pérdidas |
| **3. Cómic y carpetas** | Manga, cómic, tira y PDF; carpetas vigiladas; colecciones inteligentes | Una carpeta mixta se detecta sola y cada obra abre en su modo |
| **4. Sin conexión** | Descargas, cola de cambios, conflictos, estadísticas, voz | Se lee en modo avión en Android e iOS y todo se sincroniza al volver |
| **5. Extensiones** | OPDS, SDK, aislamiento, repositorios de terceros | La extensión de muestra funciona y las pruebas de aislamiento no logran salir |
| **6. Versión 1.0** | Accesibilidad auditada, inglés completo, _passkeys_, OIDC, documentación | Se cumplen los presupuestos y se restaura una copia en un equipo limpio |

Los permisos, los perfiles de lectura, los identificadores de bloque y las traducciones se diseñan en la fase 0 aunque se usen después: añadirlos tarde obligaría a migrar los datos de todos.

## 23. Fuera de alcance

Para la 1.0 no se incluyen:

- Plataforma pública de publicación, comentarios sociales, pagos o publicidad.
- Edición simultánea tipo Google Docs.
- Eliminación de DRM o descarga de sitios sin autorización.
- Apps nativas; la PWA cubre el uso y la API deja la puerta abierta.
- Generación de texto, imágenes o traducciones con IA.

## 24. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Alcance muy amplio para un proyecto personal | Alto | Fases utilizables; no se empieza una sin cerrar la anterior |
| Paginación de texto con multimedia en distintos navegadores | Alto | Prototipo al inicio de la fase 1; el desplazamiento es el modo de reserva |
| EPUB mal formados | Medio | Interpretación tolerante, informe y colección de casos |
| Límites de iOS sin conexión | Medio | Pruebas en dispositivos reales y avisos claros |
| Problemas legales por extensiones de terceros | Alto | Ninguna fuente incluida; conector estándar; política pública |
| Vídeo que satura equipos modestos | Medio | Conversión opcional, en cola y con límite de procesos |
| Traducciones abandonadas | Bajo | Idioma de reserva y porcentaje visible |

## 25. Decisiones pendientes

| Decisión | Propuesta | Cuándo |
|---|---|---|
| Empezar el MVP | Las tareas del plan del MVP | Cuando el autor lo pida |
| Registro del nombre | Ribbonmark: reservar GitHub, npm y Docker Hub, y consultar marcas registradas | Antes de publicar el repositorio |

### Fuentes consultadas

- [TorrentFreak: Tachiyomi y Kakao](https://torrentfreak.com/tachiyomi-manga-reader-how-threats-can-motivate-pirates-boost-engagement-240113/) y [Anime Corner](https://animecorner.me/tachiyomi-team-stops-app-development-after-cease-and-desist-by-kakao-entertainment/)
- [TorrentFreak: Sony y las extensiones de Aniyomi](https://torrentfreak.com/sony-dmca-notice-nukes-200-aniyomi-extensions-as-tachiyomi-fork-feels-heat-240617/)
- [Weblate: requisitos del plan Libre](https://weblate.org/news/archive/weblate-even-more-open-now/) y [formato i18next](https://docs.weblate.org/en/latest/formats/i18next.html)
- [firt.dev: compatibilidad de PWA en iOS](https://firt.dev/notes/pwa-ios/)
- [i18next-cli](https://www.i18next.com/cli) y [Drizzle: migraciones propias en SQLite](https://github.com/drizzle-team/drizzle-orm-docs/blob/main/src/content/docs/sqlite/drizzle-kit-generate.mdx)
- [Kavita frente a Komga](https://selfhosting-sh.pages.dev/compare/kavita-vs-komga/)

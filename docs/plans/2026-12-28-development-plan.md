# Plan de desarrollo

Fecha: 28 de diciembre de 2026. Parte del [documento de diseño](../specs/2026-12-28-reader-app-design.md), que sigue siendo la fuente de las decisiones. Aquí se decide el orden, el tamaño de cada pieza y cuándo se da por hecha.

**Primero va el MVP:** inicio, lector y crear la obra, en su [propio plan](2026-12-28-mvp-plan.md). Adelanta piezas de las fases 0, 1 y 2; lo que entregue se descuenta de ellas.

La fase 0 está detallada tarea a tarea. Las demás llegan hasta sus bloques: su detalle se escribe al cerrar la anterior, con lo aprendido en ella.

## 1. Forma de trabajar

- **Cada fase deja algo que se puede usar.** No se empieza una sin cerrar la anterior.
- **Cada tarea entra completa:** código, pruebas, textos en castellano y documentación afectada.
- **Primero la prueba** en lo que tiene reglas: esquemas, posición, permisos, importadores y conflictos.
- **La interfaz se construye una vez.** `packages/ui` sale de `UI.pen` y de `design/tokens.json`. Después solo se toca por una función nueva, un fallo visual o de accesibilidad, o un cambio de diseño pedido.
- **El modo claro sale de los tokens**, sin pantallas dibujadas aparte. Cada componente se comprueba en los dos modos.

Una tarea está hecha cuando:

1. `pnpm check` pasa: tipos, lint, límites entre paquetes, traducciones y pruebas.
2. Funciona con teclado y a 390, 834 y 1440 px de ancho, en claro y oscuro.
3. No hay textos, colores ni medidas escritos a mano en el código.
4. Toda ruta nueva tiene prueba de permisos.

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
- **`better-sqlite3` se compiló desde el código en este equipo.** Quien no tenga compilador de C++ podría no poder instalarlo. Se comprueba en un equipo limpio en la tarea 0.1. Si falla, la alternativa es `node:sqlite`, incluido en Node y también con FTS5, pero habría que probar su encaje con Drizzle.

## 3. Orden general

```
MVP ─ 0 Cimientos ─ 1 Leer ─ 2 Crear ─┬─ 3 Cómic y carpetas ─┬─ 6 Versión 1.0
                             │        ├─ 4 Sin conexión ─────┤
                             │        └─ 5 Extensiones ──────┘
                             └─ primera versión pública
```

Las fases 3, 4 y 5 no dependen entre sí. Se propone ese orden, pero se puede cambiar al cerrar la 2 según lo que más se eche en falta.

## 4. Fase 0: cimientos

**Resultado:** se instala, se crea la cuenta de administrador, se entra desde el móvil y el ordenador, se cambia de modo y de idioma, y se invita a otra persona.

Tamaño relativo: S, M o L.

| Tarea | Depende de | Tamaño |
|---|---|---|
| 0.1 Repositorio y comprobaciones | | M |
| 0.2 Tokens a CSS | 0.1 | S |
| 0.3 Componentes base | 0.2 | L |
| 0.4 Traducciones | 0.1 | M |
| 0.5 Modelo de contenido | 0.1 | M |
| 0.6 Servidor y contrato de API | 0.1 | M |
| 0.7 Base de datos | 0.6 | M |
| 0.8 Cuentas y permisos | 0.7 | L |
| 0.9 Estructura de la web | 0.3, 0.4, 0.6 | M |
| 0.10 Pantallas de la fase | 0.8, 0.9 | L |
| 0.11 Docker | 0.10 | M |
| 0.12 Cierre | Todas | M |

Tras la 0.1 hay tres líneas independientes: interfaz (0.2 y 0.3), textos y contenido (0.4 y 0.5) y servidor (0.6 a 0.8).

### 0.1 Repositorio y comprobaciones

- **Crea:** `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `biome.json`, `.stylelintrc.json`, `.dependency-cruiser.cjs`, `.gitignore`, `LICENSE` (MIT), `.github/workflows/ci.yml` y las carpetas de `apps/` y `packages/` con un paquete mínimo cada una.
- **Órdenes:** `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm check`. Una sola prueba: `pnpm vitest run <archivo> -t "<nombre>"`.
- **Límites automáticos:**

| Paquete | No puede importar |
|---|---|
| `content` | React, Node, base de datos, ningún otro paquete del repositorio |
| `reader` | `api-contract`, `apps/*` |
| `importers` | Base de datos, `apps/*` |
| `ui` | `api-contract`, `reader`, i18next, rutas, `apps/*` |
| `apps/web` | `apps/server` |

- **Integración continua:** Linux y Windows, con las comprobaciones repartidas en tareas paralelas.
- **Hecha cuando:** un import prohibido, un color a mano y un error de tipos hacen fallar `pnpm check`, cada uno por su motivo, y la instalación funciona en un equipo sin compilador.

### 0.2 Tokens a CSS

- **Crea:** `packages/ui/scripts/build-tokens.ts`, que lee `design/tokens.json` y genera `packages/ui/src/tokens.css` y `tokens.ts`, con los nombres tipados.
- **Salida:** una variable por token (`--surface`, `--accent-hover`…). El modo se elige con `data-mode="dark|light"` en la raíz y, si falta, con la preferencia del sistema. El tema del lector va aparte, con `data-reader`, y arrastra sus propios colores de subrayado.
- **Pruebas:** cada par de `contrast` cumple su mínimo; todo color tiene valor en los dos modos; el CSS generado coincide con el guardado.
- **Hecha cuando:** cambiar un color en `tokens.json` lo cambia en toda la app y bajar un contraste rompe la prueba.

### 0.3 Componentes base

- **Crea:** `packages/ui/src/<Component>/` con `Component.tsx`, `Component.module.css` y `Component.stories.tsx`.
- **Solo los que usa esta fase:** Button, Icon Button, Field, Select, Switch, Checkbox, Badge, Avatar, Option Card, Nav Item, Sidebar, Nav Rail, Bottom Bar, Top Bar, Page Header, Mobile Header, Menu Item, List Row, Setting Row, Table Row, Banner, Toast, Dialog, Empty State. Los demás llegan con la pantalla que los necesita.
- **Estados:** normal, puntero encima, pulsado, foco, desactivado y cargando. El foco usa `focus`, con 2 px de separación.
- **Reglas:** textos y acciones entran como propiedades; se amplían con variantes, propiedades opcionales o huecos; dimensiones con propiedades lógicas de CSS.
- **Pruebas:** captura por variante en claro y oscuro, uso con teclado y revisión con axe.
- **Hecha cuando:** cada componente coincide con el de `UI.pen` y Storybook los muestra en los dos modos.

### 0.4 Traducciones

- **Crea:** `packages/i18n` con `locales/es`, `locales/en` y sus archivos `common`, `library`, `reader`, `editor`, `admin` y `errors`; carga por idioma, formatos de fecha, número y duración con `Intl`, y el pseudoidioma.
- **Pruebas:** claves ausentes en castellano bloquean; en otros idiomas avisan; las variables coinciden entre idiomas; todo código de error tiene su texto.
- **Hecha cuando:** se cambia de idioma sin recargar y añadir uno consiste en añadir una carpeta.

### 0.5 Modelo de contenido

- **Crea:** en `packages/content`, el esquema versionado de bloques, el tipo `Locator` y su recuperación, la lista de HTML permitido y las migraciones entre versiones.
- **Alcance:** todos los bloques del apartado 3 del diseño quedan definidos, aunque se dibujen en fases posteriores. Un bloque desconocido se conserva.
- **Pruebas:** para cualquier edición generada al azar, una posición se recupera exacta, por texto cercano o por porcentaje, y dice cuál de las tres; un documento antiguo se migra sin perder identificadores; ningún HTML malicioso de la colección de casos sobrevive.
- **Hecha cuando:** el paquete funciona sin React, Node ni base de datos.

### 0.6 Servidor y contrato de API

- **Crea:** `packages/api-contract`, con esquemas Zod, códigos de error y cliente tipado, y la base de `apps/server`: configuración, registro sin datos de lectura, `/api/health`, OpenAPI y servicio de la web compilada.
- **Errores:** siempre `{ "code": "auth.invalidCredentials", "params": {} }`. Nunca frases.
- **Hecha cuando:** cambiar un esquema rompe los tipos del cliente y del servidor a la vez.

### 0.7 Base de datos

- **Tablas de esta fase:** `users`, `sessions`, `devices`, `user_settings`, `libraries`, `library_access`, `jobs` y `audit_log`. El catálogo llega en la fase 1.
- **Funcionamiento:** modo WAL, claves foráneas activas, identificadores UUIDv7 y migraciones al arrancar.
- **Copia antes de migrar:** se adelanta de la fase 2, porque desde la primera actualización hay datos que perder.
- **Pruebas:** migrar desde cada versión anterior; si una migración falla, se conserva la copia y el servidor explica cómo volver.
- **Hecha cuando:** apagar el servidor a mitad de una escritura no daña los datos.

### 0.8 Cuentas y permisos

| Ruta | Quién |
|---|---|
| `GET /api/setup`, `POST /api/setup` | Cualquiera, solo si no hay administrador |
| `POST /api/session`, `DELETE /api/session` | Entrar y salir |
| `GET /api/me`, `PATCH /api/me/settings` | Usuario con sesión |
| `GET /api/me/devices`, `DELETE /api/me/devices/:id` | Usuario con sesión |
| `POST /api/me/password` | Usuario con sesión |
| `GET`, `POST`, `PATCH`, `DELETE` en `/api/users` | Administrador |
| `GET`, `POST`, `PATCH` en `/api/libraries` y sus accesos | Administrador |

- **Seguridad:** Argon2id, cookie `HttpOnly` y `SameSite`, comprobación del origen, límite de intentos y cierre de sesión por dispositivo.
- **Roles:** administrador, editor, lector e infantil, desde el primer día. Una sola función decide el acceso y todas las rutas pasan por ella.
- **Pruebas:** tabla de rol por ruta con SQLite real; el alta inicial no se puede repetir, ni con dos peticiones a la vez; no se puede borrar al último administrador.
- **Hecha cuando:** una ruta sin regla de permisos hace fallar las pruebas.

### 0.9 Estructura de la web

- **Crea:** rutas, conectores, tema, idioma y `apps/web/src/app.config.ts`, el único sitio con el nombre de la app.
- **Navegación:** barra inferior hasta 599 px, carril hasta 1023 y barra lateral desde 1024.
- **Sin parpadeo:** el modo guardado se aplica antes de pintar.
- **Hecha cuando:** se recorre toda la navegación con teclado y ninguna pantalla pide datos fuera de su conector.

### 0.10 Pantallas de la fase

`First Run`, `Login`, `Library Empty`, `Settings` (apariencia), `Settings Account`, `Settings Accessibility`, `Administration` y `Users`, con sus versiones móviles o la misma composición donde no estén dibujadas. Las secciones que aún no funcionan no se muestran.

### 0.11 Docker

- **Crea:** `Dockerfile` por etapas, `compose.yaml` y la publicación desde integración continua para x86-64 y ARM64.
- **Funcionamiento:** usuario sin privilegios, `/data` y `/library` separados, comprobación de estado y cierre ordenado.
- **Hecha cuando:** `docker compose up` deja la app lista y actualizar la imagen conserva los datos.

### 0.12 Cierre

- **Recorrido completo** en Chromium, Firefox y WebKit: instalar, crear administrador, invitar, entrar con la segunda cuenta, cambiar idioma y modo, y revocar un dispositivo.
- **Documentos:** `README` en inglés y castellano, `CONTRIBUTING`, `TRANSLATING`, `SECURITY` y la política de extensiones.
- **Hecha cuando:** se cumple el resultado de la fase en un equipo limpio siguiendo solo el `README`.

## 5. Fase 1: leer

**Resultado:** una novela larga y un relato suelto se leen de principio a fin en móvil y escritorio, y continúan en otro dispositivo.

Empieza por un recorrido corto y completo: importar «Carta a nadie» en TXT, abrirla, leerla y retomarla en otro dispositivo. Todo lo demás amplía ese recorrido.

| Bloque | Contenido | Tamaño |
|---|---|---|
| 1.1 Prueba de paginación | Prototipo desechable de texto con imagen y vídeo por páginas en Chromium, Firefox y Safari de iOS. Decide si el modo páginas entra en esta fase | M |
| 1.2 Catálogo | Obras, volúmenes, capítulos, revisiones, personas, etiquetas y series, con permisos por biblioteca | L |
| 1.3 Medios | Guardado por SHA-256, tamaños, miniaturas, envío por rangos y permisos en cada archivo | L |
| 1.4 Trabajos e importadores | Cola que se reanuda; TXT, Markdown, HTML y EPUB, en ese orden; informe de avisos | L |
| 1.5 Lector de texto | Desplazamiento continuo, temas, letra, índice y capítulo siguiente | L |
| 1.6 Multimedia | Imagen, GIF detenido hasta pedirlo, vídeo, audio, galería y visor | M |
| 1.7 Seguimiento | Posición, estados, relecturas, historial y sincronización al abrir | L |
| 1.8 Pantallas | Inicio con carrusel, novedades, biblioteca, ficha en sus dos formas y búsqueda por título y autor | L |
| 1.9 Modo páginas | Solo si la prueba 1.1 sale bien; si no, pasa a la fase 3 | L |

**Comprobaciones propias:** 5.000 obras de prueba dentro de los presupuestos; colección de EPUB dañados y maliciosos; lectura real en un iPhone y un Android.

## 6. Fase 2: crear

**Resultado:** se escribe una obra multimedia, se exporta y se reimporta sin pérdidas. Es la primera versión pública.

| Bloque | Contenido | Tamaño |
|---|---|---|
| 2.1 Editor de texto | Tiptap sobre el esquema de `content`, guardado automático, borrador y versión publicada | L |
| 2.2 Medios en el editor | Arrastrar, galerías, pies, texto alternativo, subtítulos y portada | L |
| 2.3 Historial | Versiones, comparación, restauración y aviso de dos editores | M |
| 2.4 Exportar | EPUB 3, Markdown con medios y paquete propio; ida y vuelta comprobada | L |
| 2.5 Importar DOCX | Con el mismo informe de avisos | M |
| 2.6 Notas y marcadores | Subrayados con color, notas y su lista | M |
| 2.7 Búsqueda de texto | FTS5, sin tildes, solo en bibliotecas permitidas y con opción contra spoilers | M |
| 2.8 Listas y papelera | Listas manuales, series y recuperación de borrados | M |
| 2.9 Copias de seguridad | Programadas, comprobadas y con restauración probada | M |
| 2.10 Publicación | Nombre reservado y marcas comprobadas, Weblate, imágenes firmadas y obras de ejemplo con licencia | M |

## 7. Fases 3 a 6

| Fase | Bloques, en orden |
|---|---|
| **3. Cómic y carpetas** | CBZ y carpetas de imágenes; páginas y doble página; tira vertical; PDF; carpetas vigiladas de solo lectura; detección del tipo de obra; colecciones inteligentes |
| **4. Sin conexión** | App instalable; descargas; cola de cambios; conflictos; pruebas en iOS; estadísticas y objetivos; lectura en voz alta; avisos |
| **5. Extensiones** | OPDS como cliente y servidor; contrato y SDK; aislamiento y permisos; repositorios añadidos por el usuario; extensión de muestra; intento de romper el aislamiento |
| **6. Versión 1.0** | Auditoría de accesibilidad; inglés completo; _passkeys_ y OIDC; perfil infantil con PIN; rendimiento; guía de instalación y restauración en un equipo limpio |

## 8. Pantallas por fase

| Fase | Pantallas de `UI.pen` |
|---|---|
| 0 | `First Run`, `Login`, `Library Empty`, `Settings`, `Settings Account`, `Settings Accessibility`, `Administration`, `Users`, `Dialogs and Notices` |
| 1 | `Home`, `Updates`, `Search`, `Library`, `Library Table`, `Library Loading`, `Work Detail`, `Single Chapter Work`, `Work Album`, `Work Data`, `Reader Novel`, `Reader Novel Settings`, `Media Viewer`, `Chapter End`, `Import Wizard`, `History`, `Settings Reading`, `Settings Media`, `Settings Shortcuts`, `Admin Libraries`, `Admin Tasks` |
| 2 | `Create`, `Editor`, `Notes`, `Work Notes`, `Lists`, `List Detail`, `Series`, `Trash`, `Settings Privacy`, `Admin Backups`, `Admin Log` |
| 3 | `Reader Comic`, `Reader Strip`, `Tablet Comic Landscape`, `Admin Folders` |
| 4 | `Downloads`, `Offline`, `Activity`, `Settings Notifications` |
| 5 | `Extensions` |

Las versiones de móvil y tableta entran con su pantalla de escritorio.

## 9. Lo que se prueba antes por ser más arriesgado

| Duda | Cuándo | Si sale mal |
|---|---|---|
| Instalar SQLite sin compilador | 0.1 | Probar `node:sqlite` |
| Páginas de texto con multimedia en Safari | 1.1 | Solo desplazamiento hasta la fase 3 |
| EPUB reales mal formados | 1.4 | Importar lo legible y listar el resto |
| Ida y vuelta del editor sin perder identificadores | Inicio de la fase 2 | Ajustar el esquema antes de publicar nada |
| Espacio y permanencia de descargas en iOS | Inicio de la fase 4 | Limitar el tamaño y avisar |
| Aislamiento de extensiones | Inicio de la fase 5 | Solo OPDS |

## 10. Decisiones del autor

| Decisión | Propuesta | Cuándo |
|---|---|---|
| Empezar el MVP y crear el repositorio Git local | Sí, sin publicarlo | Ahora |
| Docker no está instalado en este PC | Construir y probar la imagen en integración continua; instalar Docker Desktop solo si se quiere probar en local | Antes de la 0.11 |
| Reservar Ribbonmark en GitHub, npm y Docker Hub, y consultar marcas registradas | Hacerlo cuanto antes: el nombre estaba libre en los tres el 28 de diciembre de 2026 | Antes de la 2.10 |
| Si `UI.pen` y las portadas de muestra van al repositorio público | Sí a `UI.pen`; las portadas, solo si su licencia permite publicarlas | Antes de la 2.10 |

# Seguridad

*[In English](../en/security.md)*

## Avísanos de un problema

No abras una incidencia pública. [Avísanos en privado](https://github.com/TermiSenpai/ribbonmark/security/advisories/new), o abre **Security → Report a vulnerability** en el repositorio. Solo lo ven quienes mantienen el proyecto. Di cómo repetirlo y qué podría hacer alguien con ello. Puedes escribir en castellano o en inglés.

Intentamos responder en una semana. Cuando está corregido, sale una versión nueva con un aviso que te da las gracias, salvo que prefieras no aparecer.

Solo se corrige la última versión.

## Lo que protege la app

- Nadie ve una obra, sus medios, sus portadas ni un resultado de búsqueda de una biblioteca que no puede abrir. El servidor responde como si no existiera.
- Las contraseñas se guardan con Argon2id. Las sesiones se pueden cerrar desde otro dispositivo, y los intentos fallidos están limitados.
- Un archivo importado se lee en otro proceso, con un límite de memoria, y su HTML se limpia.
- Una extensión funciona aparte, sin disco ni red propios. El servidor hace sus peticiones, y solo a las direcciones que declara. La red de casa está cerrada para ella, salvo las direcciones exactas que escriba quien administra.
- Las carpetas vigiladas nunca se modifican.

## Lo que depende de ti

- Sin HTTPS, otras personas de tu red pueden leer lo que se envía por ella. [La guía de instalación](install.md#una-dirección-segura) dice cómo tenerlo.
- Quien administra el servidor puede leer su base de datos y sus copias. No van cifradas, y contienen las contraseñas de los catálogos que añadas.
- Instala solo extensiones de gente en quien confíes.

# Calendario E&N 2026

Web privada para dos personas: 24 días de adviento, turnos alternos, misiones aleatorias persistentes, dedicatorias y fotografías. Incluye un calendario de prueba independiente.

## Arrancar

Necesitas Node.js 24 o posterior. No hay dependencias que instalar.

```powershell
npm.cmd start
```

Abre http://localhost:3000 y configura los nombres y las contraseñas de ambos. Cada uno entra con su propio acceso. El primer visitante crea los accesos: haz esta configuración antes de exponer el servidor a internet. Las contraseñas se guardan mediante scrypt; la sesión se mantiene en una cookie HttpOnly.

Para desarrollo: `npm.cmd run dev`. Para comprobar la lógica: `npm.cmd test`.

## Uso

- **Hoy:** determina la fecha en Europe/Madrid. Antes del 1 de diciembre muestra la bienvenida; después del 24 permite volver al último día. Los días anteriores se abren desde el calendario.
- **Quien recibe:** marca sus misiones, sin validación de la pareja.
- **Quien regala:** escribe la dedicatoria. Ambos pueden añadir o cambiar la foto del recuerdo en cualquier día abierto.
- **Calendario:** muestra fotografías y dedicatorias de días pasados. Los días futuros permanecen cerrados.
- **Configuración:** quién empieza, número de misiones y lista por categorías. Los cambios afectan a días que todavía no se hayan abierto. Se intenta elegir una misión por categoría, en el orden de la lista, hasta llegar al número configurado; después se completa al azar sin duplicados.
- **Modo de prueba:** permite recorrer los 24 días con recuerdos separados. Cambiar de persona requiere cerrar sesión e iniciar la de la otra persona. La configuración de misiones es común al modo real y al de prueba.

## Datos y fotos

Se guardan en `data/calendar.sqlite` y `data/photos/`. Copia **toda la carpeta data** para conservar los recuerdos (con el servidor parado para una copia consistente). Las fotos se reducen en el navegador a un máximo de 1600 píxeles y se convierten a JPEG antes de subirlas. Si el navegador no interpreta HEIC, selecciona una imagen JPEG/PNG. Al sustituir una foto, el archivo anterior se conserva para no perder recuerdos accidentalmente.

Los datos son compartidos solo cuando ambos teléfonos apuntan al mismo servidor. No es una sincronización mediante el almacenamiento del navegador. El servidor debe permanecer encendido. Es necesario estar conectado para acceder, guardar y subir imágenes; la PWA no ofrece edición sin conexión.

## Usarlo en los móviles

Para probar en la misma Wi-Fi, abre `http://IP-DEL-PC:3000` en ambos móviles con el servidor encendido (puede requerir permitir Node en el firewall). Usa únicamente una red de confianza: esta prueba local no cifra el tráfico. La instalación completa como PWA necesita HTTPS o localhost.

Para usarlo desde cualquier lugar, despliega el servidor Node con **HTTPS y almacenamiento persistente**. No sirve un hosting de archivos estáticos ni un disco efímero. Variables:

- `PORT`: puerto, por defecto 3000.
- `DATA_DIR`: carpeta persistente para base de datos y fotos.
- `COOKIE_SECURE=true`: activar al servir mediante HTTPS.

La alternativa con Node requiere configurar los dos accesos, activar HTTPS y limitar intentos de inicio de sesión en el proxy o el alojamiento.

## GitHub Pages y Supabase

El flujo de GitHub Actions ejecuta `node hosting/build.mjs` y publica `dist/` en GitHub Pages. La compilación usa Supabase Auth para entrar con correo y contraseña, Postgres para el calendario y un bucket privado para las fotos. La configuración pública del cliente contiene únicamente la URL de Supabase y su clave publicable.

El esquema está en `hosting/calendar.sql`. Para habilitar el acceso, crea las dos cuentas en Supabase Authentication con sus correos confirmados y registra cada correo en minúsculas y su nombre en `calendar_private.members`. El campo `slot` admite 0 para E y 1 para N. La base SQLite local y sus cuentas se mantienen independientes de esta publicación.

En iPhone: Safari → Compartir → Añadir a pantalla de inicio. En Android: menú del navegador → Instalar aplicación / Añadir a pantalla de inicio. La disponibilidad y el nombre de la opción dependen del navegador. Prueba final pendiente en los dispositivos reales.

## Tecnología

HTML, CSS y JavaScript de módulos; Node HTTP; SQLite integrado en Node. Fuentes de Google Fonts con alternativas del sistema. Icono, manifest y service worker incluidos. Sin servicios externos para almacenar datos ni fotos.

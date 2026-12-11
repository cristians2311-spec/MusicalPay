# Auditoría de rendimiento de MusicalPay

6 de noviembre de 2026. Base: `4b9df0e`. Rama local: `codex/rendimiento`.

## Resultado

Se conservan apariencia, textos, formularios, cálculos, permisos y PDF. Las mejoras verificables son menos bytes en recursos comunes, menos precargas de navegación, dos consultas independientes en paralelo y reutilizar el PDF recibido al descargarlo como alternativa a compartir. No hay nuevas dependencias de aplicación, cambios en Supabase ni despliegue.

El árbol de trabajo estaba limpio al comenzar. Se mantuvo el rediseño anterior completo.

## Arquitectura comprobada

- Next.js 16.4.5, App Router, React 19.3.0, TypeScript, Tailwind 4.3.3, Node 24.19.0. Se comprobó el código, el lockfile y el ejecutable actuales.
- Supabase SSR 0.12.7 y supabase-js 2.117.3. Base PostgreSQL mediante la API HTTP de Supabase. **No hay MySQL, Prisma ni un pool de conexiones de Prisma en este proyecto.**
- Páginas y consultas en Server Components; formularios y navegación activa como Client Components. `pdf-lib` 1.17.1 se usa en el servidor.
- Acceso exclusivo con Google. No existen contraseña propia, mostrar contraseña, registro ni recuperación de contraseña.

## Condiciones y método

Las mediciones principales se hicieron con `next build` y `next start`, antes y después, con el mismo conjunto de datos y sin escribir en la base original. No se usó `next dev` como referencia: su compilación y recarga no representan producción.

Equipo: Windows x64, AMD Ryzen 5 3500U, 8 procesadores lógicos, aproximadamente 6 GB de RAM. Navegador Chromium integrado. Viewport de 390 × 844; ancho útil 375 px cuando aparece la barra de desplazamiento. Verificación visual adicional a 1440 × 1000, ancho útil 1425 px.

**Esto es una prueba de escritorio con viewport móvil, no una emulación completa de teléfono.** Las herramientas disponibles no ofrecen limitación de CPU ni de red. El tramo navegador–servidor es localhost; servidor–Supabase usa la conexión real a Internet. No se puede presentar como una prueba 4G controlada. Había otras pestañas locales abiertas, por lo que la traza del servidor es agregada y no sirve para atribuir cada llamada a una sola navegación.

Se añadió un observador local opcional de Navigation/Resource Timing, LCP, CLS, eventos y tareas largas. Solo se activa al compilar con `NEXT_PUBLIC_PERF_AUDIT=1` y al abrir localhost/127.0.0.1. Publica números en un atributo del DOM para el inspector; no envía telemetría, texto de clientes, cookies ni tokens. La compilación normal queda sin el observador activo. Un probe independiente de Node registra recurso API, estado y tiempo HTTP; omite filtros, cabeceras y cuerpos.

`contenido_dom_ms` indica cuándo el contenido reemplaza al estado de carga, **no** cuándo el navegador termina de pintarlo. La navegación se mide desde el clic hasta la aparición del contenido de la ruta destino. LCP y CLS provienen de PerformanceObserver. El máximo de eventos de laboratorio no equivale al INP de campo.

Datos de todas las muestras: [CSV](rendimiento-muestras-2026-11-06.csv). Los tiempos siguientes están en segundos, redondeados; las muestras son pocas y la red varía mucho.

## Comparación de recursos

| Recurso | Antes | Después | Resultado |
| --- | ---: | ---: | --- |
| Icono de pestaña PNG | 882.123 B, 1254 × 1254 | 41.208 B, 256 × 256 | −95,3%; el logo original se conserva |
| Fuente de origen | TTF 164.700 B | WOFF2 53.596 B | Compresión de la misma fuente, sin quitar glifos |
| Fuente entregada, bytes codificados | 68.860 B | 53.596 B | −22,2%, comparando la TTF ya comprimida por HTTP |
| CSS de producción sin comprimir | 82.158 B | 38.267 B | −53,4% |
| CSS entregado con gzip | 16.584 B | 8.781 B | −47,1% |
| Icono + fuente + CSS entregados | 967.567 B | 103.585 B | −89,3% en estos tres recursos; no es un porcentaje de tiempo |
| JS recibido en inicio, con probe | 146.360 B | 146.367 B | Prácticamente igual; no se afirma una reducción de JS |
| JS en formulario de cotización, con probe | 184.122 B | 184.129 B | La carga adicional del formulario ya está separada por ruta |
| JS del documento, con probe | 147.388 B | 147.443 B | +55 B; permite evitar una segunda descarga de ~819 KB |

WOFF2 conserva los 742 glifos, mapa de caracteres, avances y tablas de la fuente original; se compararon con fontTools. La TTF permanece como original. La conversión usa herramientas locales en `.perf/tools`, no dependencias de MusicalPay. Para el icono se revisaron ambas versiones y su diferencia a 32 px sobre fondo claro/oscuro: RMSE aproximadamente 1,56/1,68 sobre 255. No se modifica `public/brand/cristian-santiago-music.png`, utilizado por la marca y el PDF.

La campaña comparativa tenía 38.246 B de CSS, 8.773 B gzip; la compilación final con las nuevas pruebas tiene 21 B más sin comprimir, 8 B gzip. La tabla refleja el archivo final, sin ocultar esa pequeña diferencia. El diagnóstico queda desactivado y su módulo diferido no se carga en la comprobación final de inicio.

## Tiempos observados

| Página o flujo | Contenido DOM antes | Contenido DOM después | Lectura |
| --- | --- | --- | --- |
| Inicio, muestras 2 y 3 tras recarga | 5,18 / 6,09 | 2,68 / 1,62 | Mediana de esas dos muestras: 5,64 → 2,15; no es una mejora causal garantizada |
| Lista de cotizaciones | 3,77 / 7,49 | 2,73 / 1,68 | Mejor en estas muestras |
| Nueva cotización | 17,60 / 24,47 | 10,41 / 17,03 | Sigue siendo una espera importante |
| Detalle de evento | 7,44 | 3,29 | Una muestra por versión; consultas del evento sin cambios |
| Documento de cotización | 1,98 | 1,74 | Poco cambio en contenido; pintura empeoró, ver abajo |
| Clic Inicio → Cotizaciones | 5,09 | 2,36 | Una muestra por versión |
| Clic Cotizaciones → Nueva | 7,33 | 1,11 | Una muestra por versión |

No se mezclan las primeras cargas con las recargas para calcular una supuesta mejora general. Antes había recursos en caché HTTP; después, las nuevas URLs de fuente y CSS requirieron descarga inicial. El CSV conserva también esas primeras muestras.

### Casos sin mejora y límites de las métricas

- LCP de inicio, muestras 2/3: 5,25 / 6,15 → 2,77 / 1,68 s. **La primera muestra posterior registró LCP de 49,52 s**, aunque el contenido del DOM estuvo listo a 4,72 s y la fuente tardó 138 ms en recibirse. No se determinó la causa de esa pintura tardía en este navegador compartido; no se elimina del CSV ni se usa para prometer un LCP bueno en móvil.
- Documento: LCP **2,03 → 2,73 s**, empeoró 0,70 s en la única pareja de muestras. No se cambió su distribución ni su generador. Esa pareja no permite atribuir la diferencia a la optimización.
- Nueva cotización: TTFB inicial **5,09 / 1,22 → 5,91 / 4,91 s**. No mejoró de forma consistente. La autenticación y las llamadas remotas continúan influyendo.
- CLS inicial: aproximadamente **0,001154** en ambas versiones. En el ejercicio de presupuesto el valor registrado fue 0,104 → 0,001; son ventanas distintas de interacción y no se considera una prueba de mejora de estabilidad.
- Máximo de eventos del ejercicio de presupuesto: **64 → 80 ms**; no hay una mejora de interacción demostrada. En las navegaciones concretas se observaron 88 → 40 y 48 → 24 ms. Son muestras de laboratorio, **no INP p75**. No se obtuvo INP de usuarios reales ni CrUX.
- Casi todas las cargas registraron cero tareas de más de 50 ms. Hubo una en la primera referencia y tres en la primera carga posterior. No hay evidencia suficiente para culpar a las animaciones o justificar añadir memoización a los formularios.

## Causas y cambios conservados

1. **Icono sobredimensionado.** El navegador descargaba el logo completo como icono. Se preparó una copia de 256 px; la marca principal y el PDF siguen usando el original.
2. **CSS generado desde material ajeno a la interfaz.** Tailwind analizaba documentación y ejemplos de skills. `source("../")` limita el análisis al árbol `src`. Las reglas propias de colores, distribución, animaciones y componentes no cambian. Véase la [documentación oficial de Tailwind](https://tailwindcss.com/docs/detecting-classes-in-source-files#setting-your-base-path).
3. **Fuente más grande de lo necesario para la web.** Se entrega WOFF2 sin subsetting ni cambios tipográficos.
4. **Precargas de la barra de navegación.** La referencia móvil mostró dos fases de precarga para Cotizaciones, Pagos y Más antes de usarlas. Esas seis peticiones especulativas ya no aparecen para esos destinos al cargar inicio. Se mantienen las precargas de enlaces del contenido; no se afirma que hayan desaparecido todas las peticiones en segundo plano. No se modifica autenticación ni caché de datos privados.
5. **Espera secuencial evitable en inicio.** Clientes y asignaciones de pagos dependen de resultados anteriores, pero no entre sí. Ahora se consultan en paralelo, con los mismos filtros y cálculos. Una prueba con 100 ms por consulta midió **300 → 200 ms**: se ejecutó contra el código anterior y falló con 300 ms; con el nuevo pasa a 200 ms y conserva los saldos de la fixture. Es una prueba controlada, no una medición de latencia real de Supabase.
6. **Segunda generación/descarga del PDF al compartir sin soporte nativo.** Se reutiliza el blob ya recibido mediante una URL local temporal, liberada tras un minuto. Se mantienen nombre, mensajes, hoja nativa y cancelación. La prueba del fallback falla con el código anterior y pasa con el nuevo. El navegador de esta revisión admite compartir: se abrió y canceló la hoja, sin enviar archivos; el fallback se comprobó con pruebas automatizadas.

### Base de datos y servidor

La traza anterior registró 90 lecturas REST con mediana aproximada de 529 ms y máximo de 11,89 s. El tramo posterior observado tuvo mediana aproximada de 262 ms y un máximo similar de 11,88 s. **Son tiempos HTTP completos, no tiempos de ejecución SQL**, con distinta mezcla de llamadas y actividad de otras pestañas. Esta variación impide atribuir a nuestro código toda la diferencia entre cargas.

Se revisaron las consultas principales y la formación de cotizaciones. No se detectó un patrón de una consulta por cada fila en los flujos examinados; ya se emplean consultas por conjuntos y Promise.all en varias pantallas. Sí hay lecturas relacionadas repetidas entre el detalle del evento y su presupuesto, y listados que crecerán con el historial. No se reescriben en esta entrega: falta una medición aislada que justifique su riesgo y, para paginar, acordar el comportamiento del flujo.

No se tiene una medición SQL mediante EXPLAIN/pg_stat_statements ni estadísticas del pool original. No se añaden índices, tablas, RPC, conexiones persistentes, caché compartida ni cambios de configuración por intuición. La referencia usada para separar HTTP, consultas y métricas de base es la [guía de observabilidad de Supabase](https://supabase.com/docs/guides/observability).

### PDF

`pdf-lib` no aparece en los chunks del navegador; ya se genera bajo `/api/cotizaciones/[id]/pdf` cuando se solicita. No se mueve código PDF al cliente ni se cambia su contenido.

Descarga real de la misma COT-000011-R1: una página antes/después, texto extraído idéntico; 818.992 y 818.991 bytes. La diferencia de un byte no implica contenido distinto: los metadatos de generación varían. El archivo del generador y la proyección pública no tienen diff.

Benchmark local con fixture ficticia y logo original, tras calentamiento: cinco generaciones de 294,98 / 225,32 / 259,18 / 250,78 / 226,51 ms, mediana **250,78 ms**. El generador no cambia, así que no se presenta como una reducción de CPU. La descarga HTTP posterior del documento real tardó **1,85 s** en el servidor, incluyendo autenticación y consultas; no hubo una medición equivalente anterior de esa frontera. No se inventa una comparación.

## Verificación

- Línea base: build correcto y 40 pruebas existentes aprobadas; no se detectaron fallos previos de esas comprobaciones.
- Final: 45 pruebas en 14 archivos, TypeScript, ESLint y build de producción; sin errores pendientes.
- Pruebas locales de migraciones: 36 tablas, 117 políticas RLS, 54 relaciones limitadas a la agrupación. Prueba de presupuesto/pérdida/revisiones/traslado/nómina con RLS en PGlite. No escriben en la base original.
- Presupuesto sin guardar: formato de seis integrantes, costo $790.000, precio $750.000, faltante $40.000 y bloqueo hasta reconocer la advertencia. Se conservan las validaciones.
- Clientes: directorio, formulario y foco en nombre obligatorio; no se envía un alta. Roles y gastos: controles y datos existentes revisados sin operaciones de escritura.
- Apariencia comparada en móvil y escritorio: mismo logo principal, colores, tipografía, disposición, botones y estados. Sin desbordamiento horizontal o imágenes rotas en las comprobaciones. Consola sin errores/avisos en la pasada revisada.
- Sesión autorizada conservada al navegar y recargar directamente. Acceso sin sesión revisado por separado. No se repite el consentimiento completo de Google ni se inventa una prueba de contraseña que no existe.
- Acceso sin sesión a 390 px: TTFB 58,1 ms, contenido DOM 612,9 ms, LCP 576 ms, botón Google habilitado, sin imágenes rotas ni desbordamiento. Es una muestra posterior sin pareja anterior; no mide el tiempo del consentimiento externo de Google.
- Git confirma intactos autenticación/proxy, Supabase, API, generador PDF, dominios/validaciones, acciones, migraciones, Next config, package/lock y variables de entorno de referencia.

Las operaciones de creación, cobros, pagos, cancelación y actualización de datos reales no se ejecutaron. La cobertura de escritura se limita a las pruebas disponibles sobre fixtures/base local. Una comprobación completa de altas desde la interfaz necesita una instancia de Supabase de pruebas.

## Archivos

| Grupo | Archivos modificados o añadidos |
| --- | --- |
| Entrega visual sin rediseñar | `src/app/globals.css`, `src/app/layout.tsx`, `src/app/icon.png`, nuevo `src/app/fonts/manrope-variable.woff2` |
| Solicitudes | `src/components/layout/app-navigation.tsx`, `src/app/(privado)/inicio/page.tsx` |
| PDF recibido | `src/features/quotes/components/document-actions.tsx` |
| Pruebas | nuevos `src/features/performance/home.test.ts`, `src/features/quotes/components/document-actions.test.ts`; alias en `vitest.config.mjs` |
| Diagnóstico opcional | nuevos `src/instrumentation-client.ts`, `src/lib/performance/local-audit.ts`, `scripts/perf-network.mjs` |
| Comprobaciones reproducibles | nuevos `scripts/check-perf-assets.mjs`, `scripts/bench-pdf.mjs` |
| Artefactos locales | `.gitignore`, `eslint.config.mjs` excluyen `.perf`; no se versionan mediciones con datos personales ni herramientas temporales |
| Informe | este documento y `docs/rendimiento-muestras-2026-11-06.csv` |

## Repetir la comprobación

Compilación habitual y guardia de recursos:

```powershell
npm.cmd run build
node scripts/check-perf-assets.mjs
node scripts/bench-pdf.mjs
```

Para medir localmente con el observador, en una consola de pruebas:

```powershell
$env:NEXT_PUBLIC_PERF_AUDIT='1'
npm.cmd run build
node --import ./scripts/perf-network.mjs node_modules/next/dist/bin/next start --hostname 127.0.0.1
```

Abrir inicio a 390 × 844, descartar calentamiento, repetir tres recargas, navegar a cotizaciones y nueva cotización, y repetir con los mismos registros. Leer `data-mp-perf` de `<html>` con las herramientas del navegador; las trazas de servidor se guardan en `.perf`. Para el diagnóstico no es necesario copiar cookies o tokens. Los logs se acumulan: separar sus archivos entre campañas. Repetir también con el navegador sin otras pestañas de la aplicación y red/CPU controladas cuando esa herramienta esté disponible.

Al terminar la campaña, detener el servidor, quitar la variable de esa consola con `Remove-Item Env:NEXT_PUBLIC_PERF_AUDIT`, volver a compilar normalmente y usar `npm.cmd run start`. No se cambia `.env.local`.

La guardia impide superar 10 KB de CSS gzip, 60 KB de fuente o 50 KB de icono y detecta marcadores del generador PDF en chunks del navegador. No sustituye a pruebas de navegación ni a un perfil real de CPU.

## Pendientes y recomendaciones

La mayor espera restante es remota. Conviene obtener una traza aislada de autenticación y PostgreSQL antes de proponer cambios adicionales. No se cambian esos mecanismos en esta entrega. Las próximas candidatas son reutilizar lecturas del presupuesto del evento y revisar el volumen del historial con datos de prueba grandes, manteniendo RLS y frescura.

Falta validar juntos un **iPhone físico**, Safari, red móvil y compartir nativo. No hubo teléfono controlable ni limitación de CPU/4G en las herramientas de esta sesión. También quedan pendientes INP de campo, perfil de renders con React Profiler y planes SQL del servidor original. Se conserva la animación actual porque las muestras no demuestran que sea el cuello de botella.

No se publica ni despliega MusicalPay. El servidor final es producción **local**, con el observador de auditoría desactivado.

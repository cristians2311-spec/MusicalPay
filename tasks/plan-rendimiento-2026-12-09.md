# Auditoría y plan de rendimiento de MusicalPay

9 de diciembre de 2026 · Propuesta para aprobación

MusicalPay es un panel privado. La prioridad es que el administrador pueda entrar, ver sus pendientes y registrar cobros o pagos con una conexión móvil. Las mejoras deben conservar los permisos de la agrupación, los saldos en COP y la integridad de los PDF emitidos.

## Mediciones y alcance

Se midió la compilación de producción actual mediante `next build` y `next start` en un servidor local separado. Playwright usó Chromium con pantalla móvil de 390 × 844, CPU ralentizada 4 veces, 150 ms de latencia simulada y 1,6 Mbps de descarga. Se limpió la caché HTTP del navegador antes de cada medición y se conservó la sesión ficticia en las rutas privadas. Supabase de preproducción tenía **cuatro eventos, cinco cobros y dos pagos**.

| Pantalla | Muestras | TTFB | Título de la pantalla | LCP | JavaScript transferido |
| --- | ---: | ---: | ---: | ---: | ---: |
| Acceso | 3 | 159 ms | 0,83 s | 0,83 s | 212,6 kB |
| Inicio | 3 | 391 ms | 0,96 s | 0,96 s | 147,2 kB |
| Cotizaciones | 1 | 381 ms | 1,47 s | 1,46 s | 146,2 kB |
| Nueva cotización | 3 | 382 ms | 1,27 s | 1,32 s | 187,1 kB |
| Agenda | 1 | 366 ms | 0,95 s | 0,95 s | 146,2 kB |
| Detalle de evento | 3 | 375 ms | 2,06 s | 2,00 s | 149,9 kB |
| Cobros | 3 | 368 ms | 0,97 s | 0,97 s | 146,2 kB |
| Nuevo cobro | 1 | 394 ms | 1,08 s | 1,31 s | 149,1 kB |
| Pagos | 3 | 369 ms | 0,94 s | 0,94 s | 146,2 kB |
| Nuevo pago | 1 | 382 ms | 0,99 s | 0,99 s | 149,5 kB |
| Clientes | 1 | 369 ms | 0,99 s | 0,99 s | 147,8 kB |
| Músicos | 1 | 387 ms | 1,11 s | 1,24 s | 148,0 kB |
| Estadísticas | 1 | 376 ms | 0,97 s | 0,97 s | 146,2 kB |

Las filas con tres muestras muestran la mediana. Las filas con una muestra sirven para orientar la revisión. TTFB mide la llegada del primer byte y el tiempo hasta el título mide cuándo la vista sale de la pantalla de carga. Los valores de red incluyen el navegador y el servidor local, con una conexión real desde la aplicación a Supabase. Se requiere otra campaña para medir un iPhone físico, el hosting, caché caliente e interacción de campo.

En cinco aperturas directas, sin precargas del navegador, Inicio, Cotizaciones, Cobros, Pagos y el detalle de un evento hicieron **dos verificaciones HTTP de usuario** cada una. Cada verificación tomó entre **166 y 180 ms**. El detalle de un evento con presupuesto hizo **17 peticiones a Supabase** en esa muestra, incluidas las dos de autenticación. La traza mide el tiempo HTTP completo. El tiempo de ejecución SQL requiere un plan de consulta por separado.

La generación local de un PDF sintético tomó **356 ms de mediana** en cinco ejecuciones después de una de calentamiento, con un archivo de **833 kB**. El ensayo midió generación y peso. La descarga a través del alojamiento y el uso compartido se medirán en su propio recorrido. [Diagnóstico de red](../scripts/perf-network.mjs) · [Prueba local de generación PDF](../scripts/bench-pdf.mjs).

La revisión anterior redujo el icono, la fuente y el CSS, limitó precargas en la navegación principal y eliminó lecturas duplicadas del presupuesto de un evento. La compilación actual conserva los controles de peso. El CSS suma **9.459 B gzip** frente al límite de 10.000 B, la fuente web **53.596 B** frente a 60.000 B y el icono **41.208 B** frente a 50.000 B. El motor de PDF sigue fuera del JavaScript del navegador. Fuentes y marca web se sirven localmente, con `next/font` y `next/image`. Se comprobó con `node scripts/check-perf-assets.mjs`. [Auditoría anterior](../RENDIMIENTO.md) · [Comprobación de recursos](../scripts/check-perf-assets.mjs).

## Hallazgos por impacto

| Prioridad | Hallazgo | Efecto y evidencia |
| --- | --- | --- |
| Alta | Autenticación al navegar | El proxy y el servidor comprueban la sesión con clientes de Supabase distintos. React ya reutiliza el contexto dentro del render. La traza aisló dos llamadas por apertura en cinco rutas. Identificar cuáles pueden compartirse preservando las garantías de acceso. [Proxy](../src/lib/supabase/proxy.ts) · [Contexto del propietario](../src/lib/auth/owner-context.ts) |
| Alta | Historial completo en Cobros y Pagos | Cobros descarga eventos e historial en bloques de 500 y genera también el contenido de secciones plegadas. Pagos recorre obligaciones, asignaciones y movimientos. Los formularios nuevos también cargan datos que crecen con el historial. El ensayo actual tiene poco volumen y el crecimiento se debe comprobar con datos ficticios. [Lecturas de cobros](../src/features/collections/data.ts) · [Lecturas de pagos](../src/features/payments/member-account-data.ts) |
| Alta | Cotizaciones y directorios con límites implícitos | La lista de cotizaciones lee revisiones y opciones para después quedarse con la revisión vigente. Clientes y Músicos cargan listados sin paginación visible, y la búsqueda por nombre usa coincidencia parcial. Con volumen aumentan las filas leídas y los bytes transferidos, y el límite de la API puede dejar filas fuera de la lista. [Cotizaciones](<../src/app/(privado)/cotizaciones/page.tsx>) · [Clientes](<../src/app/(privado)/clientes/page.tsx>) · [Músicos](<../src/app/(privado)/musicos/page.tsx>) |
| Media | Datos y renderizado de formularios | Nueva cotización inicia seis consultas de catálogos en paralelo y envía sus resultados al formulario. Nuevo pago entrega las cuentas con el detalle de deudas. El detalle de evento ya arranca el presupuesto en paralelo, aunque sigue cargando listas para los controles de edición. Medir qué espera el usuario hasta poder actuar y cuánto crecen los datos enviados al navegador. [Catálogos](../src/features/quotes/form-data.ts) · [Presupuesto del evento](../src/features/events/event-budget-data.ts) |
| Media | JavaScript de entrada | El formulario importa el cliente de Supabase para el botón de Google. Se puede probar cargar ese módulo al pulsarlo y comparar el peso y el tiempo hasta poder entrar con contraseña. Las optimizaciones de CSS, icono y fuente tienen un beneficio adicional menor según los tamaños actuales. [Formulario de acceso](../src/features/auth/components/login-form.tsx) |
| Media | Emisión y descarga de PDF | La emisión lee y procesa un PNG de **882.123 B**. Los PDF oficiales archivados se descargan desde Storage y se leen completos para verificar su integridad. Es un flujo bajo demanda y conviene medir por separado emisión, descarga y uso compartido antes de tocar logo, fuentes o transporte. [PDF oficiales](../src/features/quotes/stored-pdf.ts) |
| Por validar con el alojamiento | Región, arranque en frío y entrega de recursos | DNS público, TLS del futuro sitio, CDN y arranques del host quedan por medir. Probar desde Colombia con la aplicación y Supabase en regiones de baja latencia entre sí. Aplicar caché de CDN a estáticos versionados y conservar la protección privada de sesión, saldos y PDF. [Caché de sesión](../src/lib/supabase/session-response.ts) |

Inicio ya tiene una función SQL que devuelve el resumen y cuatro próximos eventos. En la traza de preproducción respondió correctamente. Agenda e historial de actividad ya tienen paginación. Esto reduce el alcance de la primera implementación a las lecturas y rutas con evidencia de sobrecarga. [Resumen de Inicio](../src/features/home/data.ts) · [Agenda](<../src/app/(privado)/eventos/page.tsx>) · [Actividad](<../src/app/(privado)/configuracion/actividad/page.tsx>).

## Plan para aprobar

| Fase | Trabajo propuesto | Criterio de aceptación |
| --- | --- | --- |
| 1. Establecer la referencia y aislar la espera | Repetir con una compilación identificada y un perfil aislado. Medir acceso, Inicio, Cotizaciones, Agenda, Cobros, Pagos y Estadísticas. Comparar caché fría y caliente en escritorio, 4G simulada y Chrome en iPhone físico. Medir documento, clic entre pantallas, escritura en formularios y tiempo hasta guardar. Separar tiempos de Auth, aplicación, PostgreSQL, Storage y navegador. | Guardar muestras comparables y una traza HTTP sin cookies, tokens, identificadores ni datos de clientes. Usar al menos cinco repeticiones comparables por condición principal y una serie mayor para analizar percentiles de servidor. Comprobar el tamaño de datos de cada ensayo. |
| 2. Reducir la espera al navegar | Revisar la validación duplicada entre el proxy y el render del panel. Eliminar únicamente viajes que se comprueben redundantes dentro de la misma petición. Evaluar las precargas de los enlaces de acción con el mismo recorrido. | Reducir las peticiones de Auth por navegación y buscar una mejora de **al menos 20 %** en la mediana del tiempo hasta contenido en las rutas seleccionadas, según su referencia. Volver a verificar cuenta autorizada, renovación, bloqueo, cierre de sesión y acceso a descargas. |
| 3. Hacer que Cobros y Pagos escalen | Preparar datos ficticios en una instancia aislada con conjuntos de 500, 1.000 y 5.000 movimientos. Mostrar saldos agregados y una primera página de movimientos. Consultar el historial y el detalle de un evento o músico al solicitarlos. Usar filtros y orden estable. Medir con `EXPLAIN (ANALYZE, BUFFERS)` las lecturas autorizadas y añadir índices solo si mejoran el plan con volumen. | La primera pantalla carga un agregado de saldos y una página acotada de movimientos. Proponer 25 movimientos por página, sin saltos ni duplicados. Los totales y estados coinciden exactamente con la referencia en anticipos, abonos, devoluciones, cancelaciones y pagos agrupados. Se mantienen las políticas de acceso y las transacciones. |
| 4. Aligerar cotizaciones, agenda y directorios | Limitar el listado de cotizaciones a la página visible y a la revisión vigente, con el precio correcto. Probar carga por etapas de catálogos y presupuestos secundarios. Acotar directorios por búsqueda y páginas. Aplicar la misma revisión a los datos mensuales de Estadísticas. | Mismos registros, nombres, opciones y precios que la referencia. Menos bytes o menor espera en rutas intervenidas. Medir escritura y selección de clientes, músicos e importes antes de introducir memoización o listas virtualizadas. |
| 5. Ajustar recursos, PDF y alojamiento según la medición | Probar la carga diferida del cliente de Google. Revisar prioridad de imágenes y CSS por ruta si la traza lo señala. Medir archivos, tiempo y memoria de los PDF. Si se justifica, aligerar recursos gráficos de nuevas emisiones y medir región, compresión y caché en el host de ensayo. | Mantener los límites de CSS, fuente e icono, reducir los bytes iniciales en la ruta de acceso y preservar los PDF archivados byte por byte. Confirmar descarga y uso compartido en iPhone. Verificar que el CDN almacena recursos públicos y respeta las directivas de las respuestas privadas. |
| 6. Evitar regresiones | Incorporar la comprobación de recursos existente al flujo de calidad y registrar antes y después por intervención. Repetir lint, tipos, pruebas, migraciones y compilación. Al publicar, medir Core Web Vitals reales de forma agregada, sin valores de formularios ni identificadores de la agrupación. | Mantener verdes las pruebas funcionales y de permisos. Investigar regresiones repetidas superiores al **10 %** en rutas previamente medidas. Usar muestras reales cuando haya suficiente tráfico para estimar el percentil 75. |

Las fases 1 y 2 forman el primer bloque propuesto. La fase 3 debe probarse con datos de volumen antes de modificar consultas financieras. Los ajustes de interfaz, PDF y alojamiento se justifican con la medición de su recorrido específico.

## Cómo se decidirá si mejoró

- Para pantallas de trabajo, medir el tiempo hasta el contenido utilizable. En formularios medir también el tiempo de la acción y cuándo aparece su confirmación.
- Para comparar experiencia real cuando exista alojamiento, usar LCP de hasta **2,5 s**, INP de hasta **200 ms** y CLS de hasta **0,1**, en el percentil 75 por tipo de dispositivo cuando haya muestras suficientes. El resultado de Chrome local es una referencia de laboratorio. [Umbrales de Core Web Vitals](https://web.dev/articles/vitals).
- Comparar antes y después en el mismo dispositivo, conexión, sesión, volumen y estado de caché. Informar variabilidad y conservar únicamente mejoras verificadas.
- Registrar por ruta el tamaño de JavaScript, el tiempo de servidor y la cantidad de solicitudes. La experiencia de uso se evalúa junto con la integridad de los saldos y los documentos.

[Guía de producción de Next.js](https://nextjs.org/docs/app/guides/production-checklist) · [Planes de consulta e índices en Supabase](https://supabase.com/docs/guides/database/postgres/indexes).


## Resultados del primer bloque

9 de diciembre de 2026. Se repitió la prueba con dos compilaciones de producción en el mismo equipo y con la misma cuenta ficticia. Cada mediana de navegador corresponde a cinco aperturas con 4G simulada, pantalla de 390 × 844 y caché HTTP fría. Las medianas HTTP corresponden a cinco solicitudes directas autenticadas por ruta, medidas hasta recibir la respuesta completa.

| Medición | Antes | Después | Reducción |
| --- | ---: | ---: | ---: |
| Inicio, hasta el título en el navegador | 1.002 ms | 751 ms | 25 % |
| Detalle de evento, hasta el título en el navegador | 2.207 ms | 1.825 ms | 17 % |
| Inicio, respuesta HTTP completa | 731 ms | 544 ms | 26 % |
| Cotizaciones, respuesta HTTP completa | 1.070 ms | 901 ms | 16 % |
| Agenda, respuesta HTTP completa | 723 ms | 540 ms | 25 % |
| Cobros, respuesta HTTP completa | 746 ms | 559 ms | 25 % |
| Pagos, respuesta HTTP completa | 890 ms | 551 ms | 38 % |
| Detalle de evento, respuesta HTTP completa | 1.792 ms | 1.352 ms | 25 % |

Cada una de las seis rutas pasó de dos llamadas a `/auth/v1/user` a una en las aperturas directas. El detalle de evento pasó de 17 a 15 peticiones a Supabase en la traza de lecturas repetidas y de dos consultas de músicos a una. El proxy usa el token verificado en esas lecturas y el servidor de la página mantiene la verificación remota del usuario y del propietario activo. [Proxy](../src/lib/supabase/proxy.ts) · [Datos del presupuesto del evento](../src/features/events/event-budget-data.ts) · [Guía de autenticación SSR de Supabase](https://supabase.com/docs/guides/auth/server-side/creating-a-client).

Se comprobó el ingreso con la cuenta autorizada, la redirección de una visita anónima, la extensión del bloqueo por actividad, la descarga privada de un PDF y el cierre de sesión. Pasaron 132 pruebas, la comprobación de tipos, ESLint y la compilación. El detalle de evento quedó por debajo de la meta propuesta del 20 % para el tiempo hasta el título en navegador, aunque la entrega HTTP completa mejoró un 25 %. Falta comprobar el resultado en un iPhone físico y con el alojamiento elegido.

## Resultados de Cobros y Pagos

Cada historial muestra 25 movimientos por página y solicita hasta 26 filas para saber si hay otra página. Fecha e identificador definen el orden en las dos direcciones. Cobros obtiene un total por evento y Pagos un saldo por músico. En una base PostgreSQL aislada se comprobaron los historiales con 500, 1.000 y 5.000 movimientos ficticios por módulo, además de los anticipos, las cancelaciones con devolución, los abonos, los pagos agrupados y el acceso limitado a cada agrupación.

En la consulta SQL de orden y límite para la primera página, con 5.000 movimientos por historial, el plan pasó de ordenar filas después de leer el índice de fecha a obtener la página en el orden del nuevo índice. Los accesos a bloques en caché de esa consulta bajaron de 2.094 a 58 en Cobros y de 2.098 a 57 en Pagos. Esta medición corresponde a las columnas de paginación en PostgreSQL aislado. Los tiempos de carga completos siguen pendientes de medición con la migración aplicada en el entorno de ensayo.

La migración quedó validada localmente. Mientras se aplica al proyecto remoto, los historiales ya usan paginación y los saldos se obtienen con la lectura compatible con el esquema anterior. [Migración](../supabase/migrations/20261210030423_financial_history_balances.sql).

## Resultados de Cotizaciones

El historial muestra 25 cotizaciones por página, ordenadas por fecha de creación e identificador. La primera consulta trae la página con los nombres de clientes. La segunda solicita los pares exactos de cotización y revisión vigente, junto con los precios de sus opciones. En un historial con resultados, las lecturas de datos del listado pasan de cuatro solicitudes a dos.

En PostgreSQL aislado con 120 cotizaciones, cuatro revisiones por cotización y dos opciones por revisión, el tamaño del JSON de la primera carga pasó de 124.679 B a 5.890 B. Las cinco páginas reprodujeron exactamente los estados, datos del evento, cantidades y precios del listado anterior. Se verificó el aislamiento entre agrupaciones. El tamaño corresponde a los resultados serializados de las consultas equivalentes, antes de compresión.

Con las cuatro cotizaciones de ensayo, siete solicitudes HTTP autenticadas por versión en `next dev` dieron medianas de 1.183 ms antes y 1.208 ms después, con rangos de 1.142–1.308 ms y 1.002–1.443 ms respectivamente. La muestra deja el tiempo de carga dentro de la variación observada. Se cotejaron los precios del listado con el detalle y se descargaron sus cuatro PDF emitidos. Los casos con varias revisiones y opciones se comprobaron en la base aislada. [Consulta del listado](../src/features/quotes/list-data.ts).

## Resultados de Clientes y Músicos

Los directorios muestran 25 registros por página y conservan la búsqueda y el estado al navegar. La búsqueda acepta fragmentos de nombre, distingue las tildes e ignora mayúsculas y minúsculas. Los signos se buscan como texto literal. El identificador desempata nombres repetidos y el perfil propietario conserva su prioridad. Músicos lee las asignaciones con los registros de la página y consulta por separado el catálogo de roles activos para el formulario. Las lecturas del directorio de músicos pasan de tres solicitudes a dos.

En PostgreSQL aislado, cada directorio tenía 480 registros ficticios, 400 activos y 80 archivados. Todas las páginas reprodujeron el directorio completo de su estado, con los mismos nombres y roles activos. Se comprobaron las tildes, los signos, los nombres repetidos y la separación entre agrupaciones. En la primera carga de activos, el JSON sin comprimir pasó de 43.244 a 2.776 bytes en Clientes y de 85.569 a 4.132 bytes en Músicos. La medición usa resultados serializados de consultas equivalentes.

Con dos registros activos por directorio en el entorno de ensayo, siete aperturas HTTP autenticadas por versión en `next dev` dieron medianas de 1.116 a 1.084 ms en Clientes y de 1.111 a 967 ms en Músicos. Son mediciones locales de referencia. [Consultas de los directorios](../src/features/directory/data.ts).

## Resultados de Estadísticas

PostgreSQL calcula en una consulta los eventos realizados del mes, su valor contratado y los importes contratados por músico. Se conserva la fecha del evento como criterio del período. Se cotejaron las cifras con Inicio, la asistencia registrada, los cobros de eventos y los pagos a músicos. Las pruebas incluyeron anticipos, devoluciones, abonos, pagos agrupados, meses vacíos y acceso entre agrupaciones.

En PostgreSQL aislado se comparó un mes con 1.001 eventos realizados y 2.202 participaciones realizadas repartidas entre tres músicos. Los resultados coincidieron con los de la lectura anterior, incluidas las fechas límite de febrero bisiesto y las participaciones sin importe. Las lecturas de datos pasaron de ocho a una y el tamaño del JSON sin comprimir de 322.206 a 287 bytes en esa muestra.

La migración está validada localmente y pendiente de aplicar en Supabase de ensayo. En la aplicación local con el esquema anterior se comprobaron un mes con actividad y uno vacío. En siete aperturas HTTP autenticadas por mes con `next dev`, las medianas pasaron de 955 a 925 ms y de 907 a 935 ms respectivamente, dentro de la variación observada. La aplicación espera un minuto antes de volver a consultar una función ausente, de modo que las aperturas sucesivas usan directamente la lectura compatible. [Migración de Estadísticas](../supabase/migrations/20261210033740_monthly_statistics.sql).

# Rendimiento de MusicalPay

11 de noviembre de 2026, hora de Colombia. La línea base corresponde al commit `734e9d0`. El árbol de trabajo estaba limpio y se conservaron las mejoras y funciones anteriores en la rama `codex/rendimiento-medido`.

Se midió una línea base, se evaluaron los cinco puntos y se verificó cada grupo de cambios. Se adaptó a Codex el método de la guía, leída en el navegador. [Guía de Kiuna](https://kiuna.cloud/recursos-gratuitos/app-ia-mas-rapida).

## Paso 0 — Línea base, antes de cambiar la aplicación

- Next.js 16.4.5 (App Router/Turbopack), React 19.3.0, TypeScript 6.0.3, Tailwind 4.3.3, Node.js 24.19.0, pdf-lib 1.17.1. Supabase SSR 0.12.7, supabase-js 2.117.3 y **PostgreSQL** por API REST. No hay Prisma ni MySQL. PGlite ejecuta las pruebas de base aisladas.
- No había Chrome DevTools MCP, Playwright MCP ni Playwright CLI disponibles. Se usó Chromium integrado con locators de Playwright, inspector DOM, consola y descargas. Se aprovecharon el observador PerformanceObserver y la traza HTTP local de Node que ya existían.
- `next build` + `next start`, con `NEXT_PUBLIC_PERF_AUDIT=1` en ambas compilaciones de medición. Se ejecutaron en Windows con AMD Ryzen 5 3500U, 8 procesadores lógicos y 5,88 GiB, en tamaños **390 × 844** y **1440 × 1000**. La conexión al servidor fue por localhost y de ahí a Supabase por Internet. No se limitó la CPU ni la red. **No se probó en un teléfono físico ni en Safari.**
- Tres cargas de documento por ruta y tamaño, navegando primero y recargando después, con caché HTTP normal. Se usó la misma sesión existente en localhost. La pantalla de acceso sin sesión se midió en 127.0.0.1. Se consultaron los casos de prueba ya existentes. La medición de la pantalla de entrada cubre su carga hasta el título y deja fuera el tiempo de autenticación con Google.
- «Contenido» mide la aparición del título real después del estado de carga. LCP y CLS son las últimas entradas disponibles al muestrear. El candidato de LCP puede ser la interfaz de carga. Se registró el máximo de duración de eventos de interacción de laboratorio. No se obtuvo INP de campo.
- Las peticiones cuentan el documento y Resource Timing, incluidos recursos servidos desde caché. «Red» cuenta el documento y las entradas con transferencia positiva. El peso suma el HTML codificado y los cuerpos transferidos de esas entradas. Quedan fuera las cabeceras y las llamadas entre servidor y Supabase.

| Flujo | Viewport | Contenido, tres muestras ms | Mediana TTFB / LCP ms | CLS | Peticiones / red | KiB recibidos |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Acceso sin sesión | Móvil | 535 / 125 / 82 | 17 / 136 | 0 | 13 / 3 | 5,10 |
| Acceso sin sesión | PC | 254 / 76 / 67 | 10 / 120 | 0 | 16 / 4 | 45,34 |
| Inicio autorizado | Móvil | 2302 / 1013 / 808 | 468 / 852 | 0,00115 | 13 / 2 | 47,98 |
| Inicio autorizado | PC | 1119 / 819 / 855 | 381 / 540 | 0 | 13 / 2 | 47,98 |
| Clientes | Móvil | 681 / 662 / 709 | 313 / 736 | 0,00115 | 16 / 4 | 50,32 |
| Clientes | PC | 653 / 685 / 655 | 298 / 436 | 0,00861 | 16 / 4 | 50,32 |
| Pagos | Móvil | 1304 / 658 / 735 | 381 / 768 | 0,00115 | 15 / 4 | 50,34 |
| Pagos | PC | 1104 / 674 / 697 | 350 / 452 | 0,00861 | 15 / 4 | 50,33 |
| Nuevo pago | Móvil | 797 / 644 / 684 | 307 / 432 | 0,00115 | 16 / 3 | 48,42 |
| Nuevo pago | PC | 702 / 671 / 710 | 344 / 732 | 0 | 17 / 4 | 49,21 |
| Nuevo cobro | Móvil | 749 / 704 / 690 | 281 / 732 | 0,00115 | 17 / 4 | 49,55 |
| Nuevo cobro | PC | 2302 / 795 / 781 | 312 / 424 | 0,00861 | 17 / 4 | 49,55 |
| Nueva cotización | Móvil | 881 / 657 / 697 | 313 / 720 | 0,00115 | 17 / 4 | 50,23 |
| Nueva cotización | PC | 948 / 756 / 644 | 360 / 816 | 0,00861 | 17 / 4 | 50,23 |
| Evento con presupuesto | Móvil | 2302 / 1632 / 1784 | 316 / 392 | 0,00115 | 16 / 4 | 53,10 |
| Evento con presupuesto | PC | 1584 / 1474 / 1399 | 316 / 420 | 0,00861 | 16 / 4 | 53,10 |
| Documento de cotización | Móvil | 856 / 878 / 826 | 287 / 904 | 0,00115 | 16 / 4 | 48,40 |
| Documento de cotización | PC | 822 / 917 / 896 | 310 / 900 | 0,00861 | 16 / 4 | 48,40 |
| Estado de cuenta | Móvil | 714 / 1159 / 742 | 291 / 380 | 0,00115 | 16 / 4 | 49,38 |
| Estado de cuenta | PC | 1121 / 856 / 803 | 412 / 564 | 0,00861 | 16 / 4 | 49,38 |

Otros flujos medidos en la línea base:

| Flujo | Móvil | PC |
| --- | ---: | ---: |
| Clic Inicio → Cotizaciones, ms | 1053 / 925 / 936 | 1079 / 821 / 830 |
| Escribir seis cifras en el presupuesto, máximo observado de eventos | 24 ms | 48 ms |
| Escritura, cargar formato y pasar a precio, máximo observado | 32 ms y 0 tareas largas | 48 ms y 0 tareas largas |
| Descargar PDF de cotización, clic → archivo | 1741 ms, 818.992 B | 1469 ms, 818.992 B |
| Descargar estado de cuenta, clic → archivo | 1689 ms, 819.442 B | 1451 ms, 819.440 B |
| HTTP de descarga del estado de cuenta, Resource Timing | 1074 ms | 995 ms |

Se hizo una descarga por tipo y tamaño. Para el PDF de cotización se observó el archivo y se registró el tiempo total, porque su descarga nativa queda fuera de Resource Timing. Los bytes pueden variar por metadatos de emisión.

### Cuellos de botella encontrados antes de editar

1. **Espera de datos en evento con presupuesto.** En `eventos/[id]/page.tsx`, `event-budget.tsx` y `budget-data.ts`, el presupuesto empieza después del bloque de siete lecturas de la página y vuelve a solicitar participaciones, gastos y personas del presupuesto. En el tramo base, seis lecturas de aceptación produjeron doce de personas del presupuesto, doce de participaciones y doce de gastos. También hay una lectura separada de todos los músicos para mostrar nombres históricos.
2. **Validación arrastrada por los formateadores.** Nuevo pago carga **179.882 B** y Nuevo cobro **180.121 B** de JS codificado. En `payment-form.tsx` y `collection-form.tsx`, ambos arrastran un chunk de **31.516 B** con Zod. Nueva cotización carga **185.873 B** y usa esa validación en el navegador. El acceso tiene **212.851 B** de JS, incluidos **68.145 B** del SDK de Supabase que se usa para iniciar Google. El código de pdf-lib está en el servidor.
3. **Icono descargado de nuevo en recargas.** El favicon de **41.208 B** se servía con `Cache-Control: public, max-age=0, must-revalidate`. Una entrada medida transfirió **41.508 B** incluyendo cabeceras. El logo visible ya se entrega con `next/image` (~3854 B en las rutas medidas) y el PNG original de **882.123 B** se usa para generar PDF. La fuente variable WOFF2 de **53.596 B** usa `font-display: swap`. El CSS global pesa **41.282 B** crudo o **9276 B** con gzip.
4. **Variabilidad remota y precargas.** La traza base, con solicitudes de varias pantallas y precargas, midió medianas HTTP aproximadas de 128,5 ms para verificar sesión, 130 ms para clientes, 141,5 ms para obligaciones y 192,4 ms para formatos. Esta traza agrega varias navegaciones y mide el tiempo HTTP completo de Supabase.
5. **Trabajo al escribir.** En `quote-form.tsx` y `budget-editor.tsx`, actualizar importes vuelve a evaluar el resumen y los campos de la opción. Seleccionar deudas recalcula sumas y opciones en `payment-form.tsx`. Los demás campos examinados de clientes y cobros tienen estado local o son no controlados. No se observó una demora que justifique memoización. El entorno mide el tiempo de interacción sin registrar cada render de React.

Los cambios de aplicación se prueban después de esta línea base, por grupos separados.

## Pasos 1 y 2 — Renders y bundle

El máximo de escritura fue 24/48 ms en móvil/PC, con cero tareas largas. Se conservó la renderización y la validación inmediata de la cotización sin añadir memoización.

**Grupo 1 conservado.** Se separaron los formateadores de presentación de los esquemas. Nuevo pago y Nuevo cobro importan los formateadores y conservan las validaciones de sus acciones en el servidor. El bundle se identificó con los chunks del navegador y el analizador integrado de Turbopack (`next analyze --output --snapshot mp-734e9d0`). El SDK de Google sigue en la pantalla de acceso porque la acción principal lo necesita. Los generadores PDF ya están del lado del servidor y se ejecutan bajo demanda.

| JavaScript codificado por carga | Antes | Después de grupo 1 | Delta |
| --- | ---: | ---: | ---: |
| Nuevo pago | 179.882 B | 148.290 B | −31.592 B (−17,6 %) |
| Nuevo cobro | 180.121 B | 148.776 B | −31.345 B (−17,4 %) |
| Nueva cotización, conserva Zod | 185.873 B | 185.927 B | +54 B (+0,03 %) |

Las medianas de contenido tras este grupo fueron 1710/683 ms en Nuevo pago (base 684/702), 870/921 ms en Nuevo cobro (base 704/795) y 801/1417 ms en Nueva cotización (base 697/756), móvil/PC. Cambió también el TTFB, por ejemplo, de 307 a 1200 ms en Nuevo pago móvil. La mejora comprobada fue el ahorro de transferencia en frío. Pasaron 42 pruebas de pagos, cotizaciones y cobros.

## Pasos 3 y 4 — Peticiones y PostgreSQL

**Grupo 2 conservado.** El detalle del evento inicia la lectura del presupuesto en paralelo con la nómina y los gastos. El componente del presupuesto conserva su espera propia. Consulta solo la opción aceptada y comparte las participaciones, los roles y los gastos que ya obtuvo la página. La lectura de nombres históricos sigue incluyendo a los músicos archivados. También se dejó de pedir el teléfono del cliente en esta vista.

| Lecturas HTTP de Supabase en seis aperturas del evento de prueba | Antes | Después del grupo 2 |
| --- | ---: | ---: |
| Participaciones del evento | 12 | 6 |
| Gastos del evento | 12 | 6 |
| Personas del presupuesto | 12 | 6 |
| Aceptación / opciones / asignaciones de rol | 6 / 6 / 6 | 6 / 6 / 6 |
| Músicos activos y nombres históricos | 12 | 12 |
| Total observado, incluidas otras lecturas y precargas | 156 | 138 |

Se eliminaron **tres lecturas por apertura**. El patrón era trabajo duplicado entre componentes. La traza del evento no mostró una petición por cada músico o gasto. El filtro de agrupación sigue presente en las lecturas y RLS sigue aplicándose. Las filas se comparten dentro de un render y vuelven a leerse en la siguiente petición. No se introdujo caché de datos privados. La prueba del detalle cubre una segunda lectura con el valor actualizado del gasto, un miembro archivado y el rechazo de otra agrupación antes de leer el presupuesto.

La ronda aislada del grupo 2 dio medianas de contenido de **1484 → 1295 ms** en móvil y **1625 → 2301 ms** en PC. En esta última, el TTFB mediano pasó de 324 a 652 ms. Una primera variante esperaba el presupuesto en la página y mostró un LCP móvil observado más tardío. Se volvió a medir con la espera en el componente.

Como la ronda final de PC también fue más lenta, se ejecutaron ambas compilaciones en puertos locales distintos y se alternaron tres pares por tamaño contra la misma sesión y los mismos datos. Se invirtió el orden en el segundo par. La versión anterior comenzó con su caché HTTP local fría en el puerto nuevo. Las otras dos parejas de PC también favorecieron a la versión final.

| Tamaño | Contenido anterior, ms | Contenido final, ms | Cambio de mediana | LCP observado, mediana ms |
| --- | ---: | ---: | ---: | ---: |
| Móvil | 2437 / **1641** / 1439 | 1624 / 1204 / **1254** | −387 ms (−23,6 %) | 436 → 1272 |
| PC | 3478 / **1523** / 1513 | 1366 / **1326** / 1298 | −197 ms (−12,9 %) | 1560 → 440 |

El título real apareció antes en los seis pares. El LCP móvil observado fue más tardío en la comparación alternada. El observador toma la última entrada disponible al muestrear y las entradas pueden corresponder al indicador de carga o al contenido. Las mediciones no permiten afirmar una mejora uniforme de LCP.

**Diagnóstico SQL.** Se aplicaron las migraciones existentes en PGlite en memoria, con 240 eventos, seis participaciones y tres gastos por evento. Con el rol `authenticated`, `EXPLAIN (ANALYZE, BUFFERS)` usó `event_participations_event_id_member_id_key` para participaciones y `event_expenses_event_id_idx` para gastos. Las tres ejecuciones midieron 7,620 / 0,950 / 0,890 ms y 0,758 / 0,456 / 0,898 ms, respectivamente. La traza remota mide HTTP y no aísla la ejecución SQL de producción. No se obtuvo un plan de la base original. El diagnóstico justifica reducir viajes HTTP y no aporta evidencia para añadir un índice. No se cambió el esquema ni se ejecutaron migraciones contra la base original.

## Paso 5 — Imágenes, fuentes y scripts

**Grupo 3 conservado.** El mismo PNG de pestaña se sirve desde una URL generada con hash, con `Cache-Control: public, max-age=31536000, immutable`. Un cambio de imagen genera una URL nueva e invalida esa referencia en el HTML. Se verificaron el SHA-256 y los **41.208 B** del archivo. Una recarga anterior transfirió **41.508 B** con cabeceras. Las **46 entradas** del icono observadas en la ronda final, después de la primera carga de cada origen, reportaron **0 B transferidos**. La primera descarga sigue teniendo el mismo peso. La caché pública se limita al archivo estático.

| Recurso | Antes | Después |
| --- | ---: | ---: |
| Icono de pestaña, cuerpo / recarga observada con cabeceras | 41.208 B / 41.508 B | 41.208 B / 0 B |
| Logo visible optimizado por Next.js | 3854 B | 3854 B |
| Logo original para PDF | 882.123 B | 882.123 B |
| Fuente Manrope variable, `font-display: swap` | 53.596 B | 53.596 B |
| CSS global, crudo / gzip | 41.282 / 9276 B | 41.282 / 9276 B |
| Motor de PDF en los chunks del navegador | Ausente | Ausente |

Se mantuvo el logo inicial tal como ya se sirve, la única fuente variable y el código necesario para acceder. El análisis no identificó scripts de terceros no esenciales cargados al abrir estas pantallas.

## Comparación final

Las cifras de carga comparan las medianas de las dos rondas completas. La versión final de PC tuvo más espera antes del primer byte en Inicio, Clientes, Pagos y varias pantallas privadas. Por ejemplo, Clientes pasó de 298 a 581 ms de TTFB y Pagos de 350 a 521 ms. Las muestras se tomaron sin controlar la red remota. Las cifras observadas incluyen esos empeoramientos y no bastan para atribuirlos a los cambios. La prueba alternada del evento queda registrada por separado.

| Pantalla | Móvil antes → después, ms | Δ móvil | PC antes → después, ms | Δ PC |
| --- | ---: | ---: | ---: | ---: |
| Acceso sin sesión | 125 → 166 | +41 | 76 → 90 | +14 |
| Inicio autorizado | 1013 → 1007 | −6 | 855 → 1479 | +624 |
| Clientes | 681 → 726 | +45 | 655 → 1084 | +429 |
| Pagos | 735 → 750 | +15 | 697 → 1273 | +576 |
| Nuevo pago | 684 → 855 | +171 | 702 → 899 | +197 |
| Nuevo cobro | 704 → 746 | +42 | 795 → 1067 | +272 |
| Nueva cotización | 697 → 754 | +57 | 756 → 752 | −4 |
| Evento con presupuesto | 1784 → 1542 | −242 | 1474 → 3691 | +2217 |
| Documento de cotización | 856 → 805 | −51 | 896 → 1427 | +531 |
| Estado de cuenta | 742 → 836 | +94 | 856 → 2753 | +1897 |

### Detalle de la ronda final

| Pantalla | Tamaño | Contenido, tres muestras ms | Mediana TTFB / LCP ms | CLS | Peticiones / red | KiB recibidos antes → después |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Acceso sin sesión | Móvil | 758 / 166 / 155 | 21 / 176 | 0 | 14 / 1 | 5,10 → 2,96 |
| Acceso sin sesión | PC | 348 / 85 / 90 | 11 / 116 | 0 | 14 / 1 | 45,34 → 2,96 |
| Inicio autorizado | Móvil | 1007 / 858 / 1059 | 389 / 1120 | 0,00115 | 12 / 1 | 47,98 → 7,75 |
| Inicio autorizado | PC | 1479 / 1072 / 10761 | 547 / 1136 | 0 | 13 / 1 | 47,98 → 7,75 |
| Clientes | Móvil | 736 / 726 / 677 | 321 / 720 | 0,00115 | 16 / 3 | 50,32 → 10,10 |
| Clientes | PC | 1062 / 1396 / 1084 | 581 / 1164 | 0,00861 | 15 / 3 | 50,32 → 10,10 |
| Pagos | Móvil | 768 / 678 / 750 | 318 / 732 | 0,00115 | 14 / 2 | 50,34 → 9,31 |
| Pagos | PC | 1273 / 1351 / 1029 | 521 / 664 | 0,00861 | 15 / 3 | 50,33 → 10,11 |
| Nuevo pago | Móvil | 945 / 855 / 667 | 312 / 904 | 0,00115 | 16 / 3 | 48,42 → 8,95 |
| Nuevo pago | PC | 899 / 1193 / 846 | 385 / 992 | 0 | 15 / 2 | 49,21 → 8,15 |
| Nuevo cobro | Móvil | 758 / 746 / 702 | 326 / 440 | 0,00115 | 16 / 3 | 49,55 → 9,28 |
| Nuevo cobro | PC | 3164 / 1067 / 724 | 560 / 704 | 0,00861 | 16 / 3 | 49,55 → 9,28 |
| Nueva cotización | Móvil | 1050 / 667 / 754 | 291 / 724 | 0,00115 | 17 / 3 | 50,23 → 10,00 |
| Nueva cotización | PC | 1570 / 682 / 752 | 354 / 736 | 0,00861 | 16 / 3 | 50,23 → 10,00 |
| Evento con presupuesto | Móvil | 1847 / 1542 / 1273 | 417 / 1608 | 0,00115 | 16 / 3 | 53,10 → 12,87 |
| Evento con presupuesto | PC | 3691 / 5147 / 2925 | 653 / 3756 | 0,00861 | 16 / 3 | 53,10 → 12,88 |
| Documento de cotización | Móvil | 858 / 800 / 805 | 283 / 448 | 0,00115 | 16 / 3 | 48,40 → 8,18 |
| Documento de cotización | PC | 1482 / 1427 / 1272 | 636 / 764 | 0,00861 | 16 / 3 | 48,40 → 8,18 |
| Estado de cuenta | Móvil | 836 / 847 / 787 | 356 / 476 | 0,00115 | 16 / 3 | 49,38 → 9,16 |
| Estado de cuenta | PC | 2753 / 1065 / 4645 | 458 / 1124 | 0,00861 | 15 / 3 | 49,38 → 9,16 |

La mediana de CLS se mantuvo en todas las pantallas. El ahorro de unos 40 KiB por recarga habitual se refleja en el peso de red y es independiente del ahorro de JavaScript en frío de Nuevo pago y Nuevo cobro. La caché ya estaba activa en ambas rondas.

| Interacción | Móvil antes → después | PC antes → después |
| --- | ---: | ---: |
| Inicio → Cotizaciones, mediana de tres clics | 936 → 877 ms | 830 → 983 ms |
| Escribir seis cifras, máximo de eventos | 24 → 40 ms | 48 → 48 ms |
| Escribir, cargar formato y pasar a precio, máximo de eventos | 32 → 48 ms | 48 → 48 ms |
| Tareas largas en la prueba de escritura | 0 → 0 | 0 → 0 |
| PDF de cotización, clic → archivo | 1741 → 1779 ms | 1469 → 2334 ms |
| PDF de estado de cuenta, clic → archivo | 1689 → 1569 ms | 1451 → 1700 ms |
| HTTP del PDF de estado de cuenta | 1074 → 1184 ms | 995 → 1339 ms |

Las tres transiciones finales fueron 802 / 877 / 922 ms en móvil y 1065 / 983 / 760 ms en PC. Los tiempos de interacción y descarga son lecturas de laboratorio. Con una descarga por documento y tamaño no se puede afirmar una variación estable de latencia. La cotización mantuvo 818.992 B y el estado de cuenta midió 819.442 B en ambas descargas finales. Coincidieron las dimensiones y las instrucciones de dibujo al comparar antes y después, excluyendo la fecha y hora de emisión del estado de cuenta.

## Verificación

| Comprobación | Resultado |
| --- | --- |
| `npm run typecheck` y `npm run lint` | Pasaron sin errores ni advertencias. |
| `npm run build` | Pasó con la configuración normal, con el diagnóstico apagado. |
| `npm test` | 70 pruebas en 22 archivos. |
| `npm run test:migrations` | Pasó en PGlite. Verificó 36 tablas, 117 políticas RLS y 54 relaciones limitadas por agrupación. |
| `npm run test:quote-budget` | Pasó en PGlite. Ejercitó revisiones, pérdida, traslado, nómina, cancelación, abono parcial, pago agrupado, liquidación y aislamiento. |
| `node scripts/check-perf-assets.mjs` | Pasó. CSS, fuente e icono quedaron dentro de los límites del repositorio y el motor PDF quedó fuera de los chunks del navegador. |
| `node scripts/bench-pdf.mjs` | Pasó con datos sintéticos. La mediana de generación local fue 751 ms en cinco muestras. |

- **Acceso.** Chromium abrió la pantalla de entrada, el botón de Google llegó a `accounts.google.com` y una visita anónima a Pagos recibió 307 hacia el acceso. Se comprobó la sesión autorizada existente. Quedó pendiente completar un inicio nuevo con consentimiento de Google.
- **Clientes, roles, gastos, pagos y cotizaciones.** Se comprobó la búsqueda de clientes, la edición de un nuevo rol, un gasto con categoría e importe formateado, la suma de dos deudas seleccionadas, el formato guardado y la revisión de una cotización con un cliente ficticio. Se abrió y canceló el formulario de alta rápida de cliente. En el navegador se llegó hasta antes del guardado. Las operaciones de persistencia del presupuesto y la nómina se verificaron en PGlite, sin escrituras en la base original.
- **Visual y PDF.** Se inspeccionaron capturas en ambos tamaños. Nuevo pago, Evento, Documento de cotización y Estado de cuenta mantuvieron las huellas del texto visible y de estilos y tamaños de controles. Se revisaron consola, imágenes rotas y desplazamiento horizontal en esas pantallas, sin errores observados. Se descargaron ambos PDF en los dos tamaños y se compararon sus instrucciones de dibujo.

La compilación normal quedó en ejecución en [MusicalPay local](http://localhost:3000/inicio), con el diagnóstico apagado. El repositorio no aporta evidencia de una publicación con Sentry conectado. Se trabajó con las herramientas locales disponibles. Quedan pendientes las métricas de campo, un inicio nuevo completo con Google y pruebas en un teléfono físico.

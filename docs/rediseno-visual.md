# Rediseño visual de MusicalPay · 4 de noviembre de 2026

Encargo exclusivamente visual. Rama local: `codex/rediseno-mobile`. El árbol de trabajo estaba limpio al comenzar. No se desplegó ni publicó, ni se añadieron dependencias de aplicación.

## Propuesta

**Cartelera de trabajo:** piedra, grafito y terracota; Manrope variable local; logo metálico original. Los controles y los importes llevan el peso visual. [DESIGN.md](../DESIGN.md) contiene los tokens y reglas reutilizables; [PRODUCT.md](../PRODUCT.md) recoge el alcance confirmado.

| Antes | Después | Motivo |
| --- | --- | --- |
| Barra lateral oscura y encabezado grande | Navegación horizontal de dos niveles en escritorio; cinco destinos abajo en celular | Más espacio para el trabajo, acceso con una mano |
| Tipografía de sistema y títulos serif grandes | Una familia Manrope local y cifras tabulares | Jerarquía consistente y lectura de pagos |
| Hero decorativo, sombras y tarjetas anidadas | Encabezado abierto, acción de cotizar y secciones planas | Ver antes agenda, importes y pendientes |
| Creación antes del directorio | Consulta primero y acceso directo al formulario completo | Buscar sin atravesar todos los campos |
| Formularios de presupuesto largos | Pago visible, roles y músico opcional en desplegables nativos | Recorrer los pagos más fácilmente sin eliminar campos |
| Comparación de costos extendida en filas de escritorio | Cuatro cifras alineadas; asignaciones y formulario en columnas | Comparar presupuesto y ajustes de un vistazo |
| Nombres y notas truncados | Texto que puede ocupar varias líneas | Conservar la información en el celular |

## Cobertura

El sistema compartido se aplica a acceso, cuenta no autorizada, inicio, clientes, músicos, roles/configuración, listado/creación/detalle de eventos, gastos dentro del evento, cobros y pagos con sus formularios, estadísticas y Más. Incluye lista, creación, edición, revisiones, viabilidad y vista web del documento de cotización. Conserva mensajes de éxito/error, estados vacíos, botones pendientes y añade una presentación accesible al estado de carga existente de Next.

No existen registro, contraseña propia ni recuperación: el acceso actual es con Google. No se añadieron estos módulos ni un botón de mostrar contraseña.

## Archivos de aplicación

| Grupo | Archivos |
| --- | --- |
| Sistema visual | `src/app/globals.css`, `src/app/quote-budget.css`, nuevo `src/app/quote-document.css` |
| Tipografía y viewport | `src/app/layout.tsx`, `src/app/fonts/manrope-variable.ttf`, `src/app/fonts/OFL.txt` |
| Navegación y marca | `src/components/layout/app-shell.tsx`, `src/components/layout/app-navigation.tsx`, `src/components/ui/icon.tsx`, `src/lib/navigation.ts` |
| Directorios | `src/app/(privado)/clientes/page.tsx`, `musicos/page.tsx`, `configuracion/page.tsx` |
| Evento y reporte | `src/app/(privado)/eventos/[id]/page.tsx`, `estadisticas/page.tsx` |
| Cotización | `src/app/(privado)/cotizaciones/[id]/page.tsx`, `src/features/quotes/components/budget-editor.tsx`, `quote-budget-details.tsx` |
| Acceso y carga | `src/app/(publico)/iniciar-sesion/page.tsx`, nuevo `src/app/(privado)/loading.tsx` |
| Microinteracciones | nuevo `src/app/motion.css`, nuevo `src/components/ui/submit-button.tsx`, `src/app/(privado)/mas/page.tsx` |
| Estados pendientes | Atributos `aria-busy` en los formularios existentes de acceso, clientes, músicos, roles, cotizaciones, eventos, asignaciones, gastos, cobros y pagos; sin cambios en sus funciones de acción |
| Contexto | `PRODUCT.md`, `DESIGN.md`, `docs/brand-guidelines.md`, este informe |

Las otras rutas reciben el nuevo sistema compartido sin modificar su código de consultas, formularios ni acciones. No cambiaron generador de PDF, proyección de datos públicos, API, autenticación, acciones del servidor, dominios/validaciones, migraciones, dependencias de aplicación ni variables de entorno. Se comprobó con Git.

## Skills

Instaladas en `.agents/skills` para Codex:

- `emilkowalski/skill`: paquete de 17 skills; se aplicó especialmente `emil-design-eng` a controles, estados, foco y movimiento discreto.
- `npx impeccable install --providers=codex --project --no-hooks -y`: Impeccable 4.8.0, motor local; contexto de producto, jerarquía y detector estático. Sin hooks automáticos.
- `Leonxlnx/taste-skill`: `design-taste-frontend`, guía para pantallas operativas, composición y revisión de varios tamaños.

La ejecución se adapta al encargo autorizado: conservación funcional y usabilidad móvil tienen prioridad sobre reglas propias de landing pages o rondas adicionales de elección. El inspector que controla Chrome mediante CDP no se usó: se empleó CUA, el navegador autorizado. El detector de Impeccable señaló el borde lateral grueso heredado en el documento web y se retiró. Taste terminó sin FAIL y con avisos por sombras de elementos flotantes y etiquetas de contexto conservadas; no se ocultaron identificadores ni advertencias para satisfacer el detector.

Las herramientas de instalación actualizan `skills-lock.json`. Sus binarios locales y artefactos de exploración se excluyen de Git; las skills quedan instaladas y utilizables.

## Verificación

- `npm test`: 12 archivos, 40 pruebas aprobadas.
- `npm run typecheck`: aprobado.
- `npm run lint`: aprobado, cero avisos de ESLint.
- `npm run test:migrations`: 36 tablas, 117 políticas RLS, 54 relaciones dentro de la agrupación; aprobado en base local de pruebas.
- `npm run test:quote-budget`: presupuesto, pérdidas, aislamiento, revisiones, traslado y nómina; aprobado en PGlite con RLS.
- `npm run build`: compilación de producción aprobada, con TypeScript y las rutas existentes.
- Capturas y mediciones en navegador a 320, 390, 430, 768, 1024 y 1440 px. Sin desplazamiento horizontal en las rutas revisadas. Los anchos útiles descuentan la barra de desplazamiento del navegador.
- La compilación local de producción se recorrió de nuevo a 320 px: inicio, directorios, roles, cotizaciones, nueva/edición de cotización, eventos, evento nuevo/detalle, cobros, pagos, formularios, estadísticas, Más y documento. Consola limpia en esa pasada. Los avisos de hidratación vistos al reemplazar iconos durante la recarga en desarrollo no se reprodujeron en producción.
- Cliente: búsqueda, estado «No hay coincidencias», formulario completo, campo requerido y foco nativo comprobados. Recorrido de teclado con foco visible comprobado. No se creó ni archivó ningún cliente.
- Cotización: formato existente de seis integrantes, costo de $790.000, precio de $750.000, faltante de $40.000, bloqueo hasta reconocer la advertencia y avance a revisión. Se conservaron los cuatro pasos y no se guardó el borrador.
- Evento existente: presupuesto original, pagos ajustados, asignaciones y registro/confirmación de gastos visibles. No se registraron pagos ni gastos.
- Acceso sin sesión y cuenta no autorizada revisados visualmente; la sesión ya autorizada continuó accediendo al panel. No se modificó ni forzó el flujo OAuth.
- Descarga real de COT-000011-R1: PDF válido de una página. Su texto coincide con el descargado antes del rediseño y su código generador no tiene cambios.
- Tras el pulido solicitado: estado real «Actualizando…» con `aria-busy=true`, botón deshabilitado e indicador `mp-spin` durante la actualización de clientes; al finalizar vuelve a «Actualizar clientes», habilitado y con `aria-busy=false`. Esta operación solo consulta datos; no guarda el borrador.
- Navegación final comprobada a 320 px: la etiqueta visual «Cotiz.» conserva el nombre accesible «Cotizaciones» y evita que se junte con «Eventos». Desde 360 px se muestra el nombre completo. Menú secundario y directorio revisados de nuevo a 768/1440 px; sin nuevos errores de consola.
- Contrastes calculados: texto secundario sobre fondo 5,67:1; terracota sobre blanco 6,16:1; navegación secundaria sobre grafito 10,32:1. Se reforzó el borde de los controles para superar 3:1.

## Límites de la verificación

La comprobación de guardado se apoya en las pruebas existentes y la conservación de las acciones: no se escribieron datos reales durante este encargo. No se simularon cobros, cancelaciones, pagos ni altas en Supabase. No se volvió a realizar el consentimiento de Google.

Falta probar en un iPhone físico el teclado de Safari, las áreas seguras reales y la hoja nativa de compartir. Las comprobaciones de viewport y controles nativos en escritorio no sustituyen esa prueba. No se ejecutó una auditoría con lector de pantalla ni una medición de rendimiento sobre hardware de gama media.

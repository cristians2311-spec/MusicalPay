# MusicalPay · Cartelera de trabajo

Modo: operar. Prioridad: celular, lectura de dinero y tareas completas. El diseño web no define ni modifica el PDF.

## Dirección

Una cartelera sobria de presentaciones y cuentas. El producto se reconoce por su marca metálica, la agenda, los pagos por músico y las propuestas por formación. Superficies planas, proporciones útiles y cifras legibles; sin fotografías decorativas, gradientes, animaciones de entrada ni efectos de vidrio.

## Tokens

| Función | Valor |
| --- | --- |
| Fondo piedra | `#F5F4F0` |
| Superficie | `#FFFFFF` |
| Superficie secundaria | `#EEEDE8` |
| Grafito | `#242623` |
| Texto secundario | `#5D625C` |
| Terracota | `#A54227` |
| Acento sobre oscuro | `#FFC3A6` |
| Éxito | `#216348` |
| Error | `#A42D3A` |

Manrope variable, servida localmente con `next/font/local`, licencia OFL incluida. Una sola familia; dinero con cifras tabulares. Campos de 16 px para evitar el zoom de foco en iOS. Títulos de pantalla de 29–40 px; textos de ayuda de al menos 12 px. Espaciado de 4, 8, 12, 16, 24, 32 y 48 px. Radios de 8–16 px en controles/paneles; 22 px en la navegación flotante.

## Composición

- Celular: marca y pendientes arriba, cinco destinos abajo, márgenes de 16–20 px y área segura de iPhone. La bandeja de acciones sigue en el flujo y se detiene sobre la navegación.
- Tablet: formularios en dos columnas cuando caben; navegación móvil. No se estrecha el espacio con una barra lateral.
- Escritorio desde 1100 px: navegación principal horizontal, administración en segunda línea, contenido con ancho máximo de 1320 px. Directorio y formulario en columnas; evento con comparación de costos en cuatro cifras y asignaciones alineadas.
- Inicio: acción de cotizar, resumen mensual, agenda y pendientes. Se conservan las mismas fuentes de datos y cálculos.
- Directorios: consultar primero y acceso directo a crear; formularios completos y estables, sin cambiar sus acciones.
- Presupuesto: una persona por sección, pago principal visible, roles y músico opcional en desplegables nativos. Se conservan valores, advertencias y controles.

## Marca y estados

Se usa `public/brand/cristian-santiago-music.png`, con `object-fit: contain`. No se deforma, redibuja ni sustituye. No existe una carpeta `imagenes` en este proyecto. Los prototipos `docsfigma` se usan como contexto de tareas, no como límite visual.

Foco visible terracota, enlace para saltar al contenido, errores y viabilidad expresados con texto además de color. Objetivos táctiles de 44–56 px. Respuesta al pulsar de 120 ms y movimiento reducido respetado. Sombras solamente en elementos que flotan. Los estados vacíos mantienen su acción y los estados de carga tienen texto accesible.

## Movimiento y respuesta

El momento principal es confirmar que MusicalPay recibió una operación: botón con indicador, texto pendiente y bloqueo temporal mientras se procesa. `SubmitButton` comparte esta presentación en formularios de servidor mediante `useFormStatus`; los formularios de cliente reutilizan sus estados pendientes existentes. No cambia ninguna acción, validación ni operación de datos.

`motion.css` concentra las transiciones: presión de 120 ms, flechas de 160 ms con ratón y cambios de viabilidad de 180 ms. Hover solo en punteros finos. Los importes no se animan. No hay coreografía de entrada de páginas, efectos de vidrio ni dependencia de animación. El movimiento reducido elimina giros, pulsos y desplazamiento; los textos de estado siguen visibles. A 320 px, la barra usa «Cotiz.» con nombre accesible completo para que las etiquetas no se toquen.

## Skills aplicadas con criterio

- Emil Kowalski: respuesta de botones, controles nativos, foco, tipografía y supresión de movimiento repetitivo.
- Impeccable: jerarquía orientada a tareas, coherencia de sistema y revisión estática; se retiró el acento lateral grueso heredado de la vista web del documento.
- Taste: superficies planas, cifras/tablas claras, uso del espacio y revisión visual a varios anchos. Sus reglas de landing pages no se trasladan literalmente a una herramienta de operación.

El encargo autoriza elegir la dirección y ejecutarla después de resumirla. No se añadieron rondas de aprobación de propuestas, módulos, dependencias de aplicación ni generación de imágenes. Los inspectores que controlan Chrome por CDP se sustituyen por el navegador autorizado CUA.

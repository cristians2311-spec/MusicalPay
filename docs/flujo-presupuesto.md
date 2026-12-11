# Cotizaciones con presupuesto interno

Flujo autorizado por el propietario el 4 de noviembre de 2026.

- Calcular sin cliente, fecha ni lugar; completar esos datos al guardar el documento formal.
- Formatos reutilizables por roles, con una fila por persona y un pago total aunque cubra varios roles. El auxiliar cuenta como integrante. Sonido y transporte son gastos.
- Importes COP enteros por toda la presentación, sin multiplicación automática por tandas.
- Cada alternativa conserva su propio presupuesto y precio manual. La utilidad es precio menos músicos (incluido el propietario) menos gastos.
- El punto de equilibrio es viable; la pérdida requiere reconocer la advertencia, sin motivo obligatorio. Cambiar costos o precio invalida el reconocimiento anterior.
- El cliente solo recibe integrantes, servicios, duración, condiciones y precio final. Los costos y márgenes son privados.
- Negociar crea una revisión nueva; las revisiones emitidas conservan su contenido y documento.
- Al aceptar se traslada la formación y los gastos estimados al evento. Elegir o reemplazar músicos y ajustar pagos no sobrescribe el presupuesto original.
- Las obligaciones nacen al realizar el evento. Las estimaciones no son cobros ni pagos reales.
- Las cotizaciones antiguas sin presupuesto se muestran como «Sin presupuesto registrado», nunca como utilidad del 100 %.

## Contrato de interfaz

Cuatro pasos: formato y costos, precio y viabilidad, datos para el documento, revisión. Mantener la identidad marfil, grafito y cobre. En móvil, filas apiladas, controles de 44 px y resumen de costos visible. Las advertencias incluyen texto, además de color. Volver a un paso conserva los valores.

### Simplificación del 6 de noviembre de 2026

- La cotización ya no pide nombre de propuesta, servicio incluido, tipo de evento, dirección, condiciones ni notas privadas. Las alternativas reciben nombres automáticos; las nuevas presentaciones usan «Presentación musical». Al editar se conservan los valores históricos de esos campos.
- Cada gasto del presupuesto pide categoría y costo. Su descripción se toma de la categoría; las descripciones anteriores se conservan si no se cambia la categoría. La generación del PDF no cambia.
- El evento permite confirmar los gastos trasladados desde la cotización, sin un formulario para agregar gastos nuevos. La confirmación pide solo categoría y valor pagado y actualiza el gasto existente. Usa la fecha del evento y «Sin especificar» como destinatario, sin inventar un proveedor.
- El cierre del evento tiene un bloque propio con el botón «Marcar evento como realizado». La cancelación conserva su motivo y devolución, dentro de un desplegable separado.
- Todos los campos monetarios muestran puntos de miles mientras se escriben y admiten teclado numérico. Los cálculos y formularios enviados al servidor siguen usando pesos enteros sin puntos. Las tandas, minutos y vigencia conservan sus controles numéricos.

Verificación: 53 pruebas unitarias, TypeScript, ESLint, build de producción y prueba local de presupuesto con RLS aprobados. Navegador en 320, 390 y 1440 px: cotización hasta revisión, reconocimiento de pérdida, categorías como descripción, edición de importes, cobros y acciones del evento sin desbordamiento horizontal. Los datos de las pruebas del navegador no se guardaron en Supabase; el formulario simplificado de confirmación de gastos se comprobó mediante renderizado y validación del contrato existente.

## Verificación del 4 de noviembre de 2026

- 40 pruebas unitarias en 12 archivos; lint y compilación de producción aprobados.
- Migraciones probadas sobre PostgreSQL local con PGlite: 36 tablas, 117 políticas RLS y 54 relaciones dentro de la misma agrupación. La migración aditiva del presupuesto se aplicó al proyecto Supabase vinculado.
- `npm run test:quote-budget` verifica pérdidas con reconocimiento, aislamiento por agrupación, revisiones inmutables, rechazo de cambios concurrentes, aceptación sin obligaciones, asignaciones y cierre del evento con generación de obligaciones.
- Navegador con la cuenta autorizada: cálculo sin datos del cliente, formato reutilizable, pérdida de $40.000 reconocida, negociación a $850.000 conservando la primera revisión, aceptación y actualización de músico/gasto sin duplicar costos.
- Documento revisado en 320, 768, 1024 y 1440 px sin desbordamiento horizontal. PDF descargado y renderizado: dos opciones, seis y siete integrantes, sin pagos internos ni utilidad.
- Dependencias de producción sin vulnerabilidades según `npm audit --omit=dev`. El análisis completo todavía reporta diez avisos moderados en herramientas de desarrollo; no se realizaron cambios forzados de versiones mayores. Los avisos preexistentes de los asesores de Supabase no equivalen a una auditoría completa de seguridad aprobada.

### Casos visibles para revisar

- Cotización 11, COT-000010: revisión 1 por $750.000 y revisión 2 por $850.000; presupuesto original $790.000. La segunda revisión está aceptada y vinculada al evento 17.
- Evento 17: presupuesto original conservado; acordeón ajustado de $130.000 a $150.000 y sonido de $130.000 estimados a $150.000 confirmados. Costo proyectado $830.000 y utilidad adicional $20.000. Sigue pendiente de asignar cinco músicos y no se marcó como realizado ni creó obligaciones.
- Cotización 12, COT-000011: dos alternativas emitidas, seis integrantes por $850.000 y siete con auxiliar por $900.000. Cada alternativa deja $60.000 adicionales.
- Formato `PRUEBA FLUJO · Básico de 6`, reutilizable desde el primer paso.

Estos registros usan el cliente ficticio `CASO PRUEBA · Laura Gómez` y conceptos identificados con `PRUEBA FLUJO`; permanecen disponibles para la revisión del propietario.

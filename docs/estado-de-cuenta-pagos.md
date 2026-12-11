# Estado de cuenta de músicos

En **Pagos → Pendiente**, cada fila abre el estado de cuenta del músico. Los demás se pueden consultar en **Músicos sin saldo pendiente**. La vista detalla los eventos, los pagos aplicados y el saldo; también permite descargar el PDF o abrir el formulario con el músico ya seleccionado.

## Regla del saldo

- `finish_event` reconoce una obligación por participación válida al marcar el evento como realizado. El importe reconocido es el pago acordado en ese momento. La participación no se duplica aunque se reintente el cierre. Las cotizaciones, las presentaciones sin realizar, las canceladas y las participaciones ausentes o reemplazadas no generan obligaciones de nómina.
- Por evento, el saldo es el importe reconocido menos la suma de las asignaciones de pagos a esa obligación, con mínimo cero. El saldo del músico suma esos remanentes. El total general suma los saldos de músicos. Un pago agrupado aparece una vez en los movimientos, con sus eventos; su importe se atribuye a cada evento según `payment_allocations`. Un pago sin asignar se muestra como tal y no reduce la deuda.
- La lista, el detalle, la selección para pagar y el PDF usan la misma fuente de obligaciones y asignaciones. El formulario muestra el saldo completo y permite liquidar todas o algunas obligaciones. El RPC existente vuelve a calcular y bloquear las obligaciones al confirmar. Al guardar se invalidan la lista, el formulario, el detalle y el inicio.
- El modelo permite leer abonos parciales existentes y pagar el remanente. El formulario y el RPC de la aplicación ya liquidaban el remanente completo de cada obligación seleccionada, y mantienen esa regla. Registrar abonos nuevos de importe libre desde la interfaz sería un cambio aparte del flujo transaccional.
- El detalle y el PDF verifican propietario y agrupación. El PDF solo usa datos del músico, los eventos y los importes necesarios; no incorpora datos de contacto del cliente, notas ni costos de terceros. Se descarga sin caché y con una comprobación de versión: si la cuenta cambió desde que se abrió, se actualiza la pantalla antes de ofrecer otra descarga.

## Verificación

| Caso | Generado | Pagado y aplicado | Pendiente |
| --- | ---: | ---: | ---: |
| Un evento local | $90.000 | $0 | $90.000 |
| Tres eventos de $90.000, $80.000 y $115.000; un pago de $120.000 | $285.000 | $120.000 | $165.000 |
| Caso existente de prueba de Carlos Mejía; cuatro eventos | $610.000 | $280.000 | $330.000 |

En el segundo caso, el pago agrupado aplica $40.000 al primer evento y $80.000 al segundo. Los remanentes son $50.000, $0 y $115.000. En la integración de PostgreSQL local, un abono importado de $40.000 dejó $245.000; una liquidación agrupada posterior de $130.000 dejó $115.000, y el último pago llevó el saldo a cero. Los tres pagos quedaron en el historial. Se comprobó además el rechazo de repetir el pago, el cierre sin duplicados, la cancelación y el aislamiento entre agrupaciones.

En el navegador, la suma de 19 filas pendientes dio **$3.405.000**. Se abrió el detalle con teclado y se revisó en escritorio y en un viewport de 390 px sin desbordamiento horizontal. Al recargar se mantuvieron los $330.000 de Carlos; el selector y la selección de sus dos deudas pendientes ($110.000 + $220.000) coincidieron. La descarga real produjo un PDF A4 de una página; al renderizarlo se confirmaron los tres totales, los cuatro eventos, el pago agrupado de $280.000 y el logo. Sin sesión, el detalle y el PDF redirigieron al acceso. Las pruebas automatizadas verificaron además que otro propietario no recibe el recurso y que una versión anterior no descarga cifras desactualizadas.

Pasaron **63 pruebas** de Vitest, TypeScript, ESLint, build, la validación local de migraciones y la integración de presupuesto y pagos con RLS. En el navegador se consultaron registros existentes; no se escribieron pagos de prueba en la base original. No hubo migraciones nuevas, cambios de credenciales ni despliegue.

## Archivos

- `src/app/(privado)/pagos/page.tsx`, `nuevo/page.tsx`, `[memberId]/page.tsx` y `src/app/globals.css`: lista, formulario, detalle y presentación adaptable.
- `src/features/payments/member-account-data.ts`, `member-accounts.ts`, `actions.ts`, `domain.ts` y `components/payment-form.tsx`: consulta con alcance por agrupación, cálculo y registro.
- `src/app/api/pagos/[memberId]/pdf/route.ts`, `src/features/payments/statement-pdf.ts` y `components/statement-download.tsx`: descarga privada y documento.
- `src/features/payments/member-accounts.test.ts`, `statement-access.test.ts`, `statement-pdf.test.ts` y `scripts/test-quote-budget.mjs`: saldo, acceso, contenido del PDF y operación en una base aislada.

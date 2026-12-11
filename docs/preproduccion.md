# Lanzamiento de MusicalPay

Prepara el lanzamiento desde una revisión identificada de Git. El flujo **Calidad del candidato** comprueba lint, tipos, pruebas, migraciones, respaldo, compilación y dependencias de producción. Registra el SHA que pasa las comprobaciones y usa el mismo SHA en preproducción y producción.

## Entorno y acceso

- Configura el dominio HTTPS, la URL pública y la clave publicable del proyecto Supabase. Guarda `AUTHORIZED_OWNER_EMAIL` y `SUPABASE_SECRET_KEY` en el servidor. Usa una clave del proyecto correspondiente a cada entorno y limita su acceso al despliegue.
- Registra la URL exacta de `/auth/callback` del candidato en las redirecciones permitidas de Supabase. En Google configura el callback de Supabase. Verifica en Chrome e iPhone el acceso de la cuenta autorizada, el rechazo de otra cuenta, la renovación y el cierre de sesión. Comprueba `Cache-Control: private, no-store` en las respuestas con cookies y excluye el acceso, las rutas privadas y los PDF de cualquier caché compartida. [Google en Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Sesiones SSR](https://supabase.com/docs/guides/auth/server-side/advanced-guide).

## Migración y reversión

1. Ensaya el proceso completo en un proyecto de preproducción separado, con datos ficticios. Verifica las migraciones pendientes contra el SHA del candidato. Confirma que `20261118200000_private_quote_issuance.sql` aún no se aplicó en el proyecto de destino. Si existe una versión anterior aplicada, prepara una migración de avance que transforme ese esquema y comprueba la procedencia de los documentos ya archivados antes de habilitar la emisión.
2. Suspende las escrituras durante el cambio y espera a que terminen las solicitudes de la versión previa. Crea y verifica el respaldo de base y Storage antes de aplicar migraciones. Registra también una restauración completa en otro proyecto con los mismos procedimientos. [Respaldo manual](./respaldo-manual.md).
3. Aplica las migraciones del candidato y despliega esa revisión con `QUOTE_PDF_ISSUANCE_PAUSED=true`. Verifica primero el esquema, el acceso y las lecturas privadas. Habilita la emisión en preproducción, emite una cotización de prueba y coteja revisión, objeto privado, tamaños y hashes.
4. Completa la prueba operativa desde cotización hasta pago parcial y cierre financiero. Incluye una reprogramación, un ausente, un evento cancelado con devolución, una agenda que requiera más de una página y la descarga o el uso compartido del PDF en iPhone. Habilita la emisión y reabre el acceso del entorno de producción después de verificar su configuración.
5. Si una comprobación falla, vuelve a pausar la emisión y las escrituras. Las versiones antiguas usan el procedimiento anterior de emisión y escrituras directas que el nuevo esquema restringe. Una reversión sólo de la aplicación no recupera estos flujos. Conserva el esquema y usa el mismo candidato pausado mientras corriges, o ejecuta la reversión coordinada ensayada con una copia verificada y evalúa los cambios posteriores a la copia. No reabras la emisión sin comprobar otra vez la procedencia de los PDF.

Los documentos históricos con bytes archivados conservan su hash. Para registros antiguos sin archivo, la aplicación puede reconstruir el PDF de la revisión congelada.

## Objetos de emisión sin vínculo

Los fallos de confirmación que no se pueden resolver dejan el objeto para conciliación. Con la emisión pausada y las solicitudes agotadas, inventaría objetos de más de 24 horas sin registro de documento.

```sql
select o.name, o.created_at, o.metadata->>'size' as bytes
from storage.objects o
where o.bucket_id = 'issued-documents'
  and o.created_at < now() - interval '24 hours'
  and not exists (
    select 1 from public.documents d
    where d.storage_bucket = o.bucket_id and d.storage_path = o.name
  )
order by o.created_at;
```

Respalda los objetos seleccionados y vuelve a comprobar que estén sin vínculo. Retira únicamente los confirmados mediante la API o el panel de Storage, y registra el resultado. [Eliminar objetos con Storage](https://supabase.com/docs/guides/storage/management/delete-objects).

## Observación del lanzamiento

- Usa el registro de servidor del alojamiento y los registros de Auth, Storage y base de Supabase. Configura alertas por fallos repetidos de entrada, emisión y registro de pagos. Los eventos de aplicación incluyen `app=musicalpay` y un motivo fijo. Comprueba que el responsable recibe una alerta de prueba en preproducción.
- Establece un responsable para incidentes, el tiempo tolerado de recuperación y la pérdida máxima de datos aceptable. Durante el lanzamiento observa los eventos de servidor y verifica manualmente saldos y emisión. Un PDF distinto del archivado, un saldo incongruente o una falta de acceso del propietario exige pausar la operación afectada.

Conserva el SHA, los resultados del flujo de calidad, las pruebas de Chrome e iPhone, el resultado de acceso con Google y el acta de restauración. El ensayo local de copia verifica el formato y los hashes del manifiesto. La restauración de Supabase y sus objetos requiere el ensayo separado.

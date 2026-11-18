# Respaldo manual de MusicalPay

El respaldo incluye el volcado de PostgreSQL y los archivos privados de Supabase Storage. El volcado guarda los registros de los documentos. La copia de Storage conserva los PDF y comprobantes que esos registros enlazan.

## Crear una copia verificable

1. Usa una carpeta nueva fuera del repositorio. Evita cambios en MusicalPay mientras preparas el volcado y copias los archivos para que correspondan al mismo estado.
2. Obtén `roles.sql`, `schema.sql` y `data.sql` con el flujo oficial de Supabase. Conserva también las migraciones del repositorio para recuperar las políticas y otros cambios del esquema administrado. [Volcado y restauración con Supabase CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
3. Exporta esta consulta de solo lectura como JSON en `documentos.json`. El verificador admite un arreglo o la propiedad `rows` que devuelve la CLI.

   ```sql
   select d.storage_bucket, d.storage_path, d.size_bytes,
          to_jsonb(d)->>'sha256' as sha256
   from public.documents d
   where d.removed_at is null
   order by d.storage_bucket, d.storage_path;
   ```

4. Copia los objetos de `brand-assets`, `proofs` e `issued-documents` dentro de `storage/<bucket>/`, conservando las rutas completas. Crea `storage/` aunque esté vacía. [Copia de objetos con Supabase CLI](https://supabase.com/docs/reference/cli/supabase-storage-cp)
5. Ejecuta el verificador desde la carpeta de MusicalPay. Cuando copies el respaldo al USB, verifica la copia desde esa ubicación. Usa un volumen cifrado para conservar los datos privados.

   ```powershell
   node scripts/backup-manifest.mjs crear "<carpeta del respaldo>"
   node scripts/backup-manifest.mjs verificar "<carpeta copiada>"
   ```

El manifiesto registra el tamaño y la suma SHA-256 de cada archivo. Para un PDF emitido, el verificador compara también la suma registrada en MusicalPay. Conserva la última copia válida si una nueva falla.

## Probar la restauración

Usa un proyecto de prueba vacío. Verifica los archivos, restaura el volcado siguiendo la guía oficial y vuelve a cargar los objetos conservando sus rutas y tipos MIME. Comprueba el acceso del propietario, los saldos de Cobros y Pagos, el historial y una descarga con la misma suma SHA-256 que el archivo respaldado. Configura las credenciales de Google y el dominio desde los paneles correspondientes.

Registra la versión de la aplicación, las migraciones del volcado, el proyecto de prueba, la fecha del respaldo, la hora de inicio y fin de la restauración y los objetos comprobados. Compara el número de archivos y sus hashes con el manifiesto. Una restauración incompleta se conserva como evidencia de fallo y requiere repetir el ensayo con una nueva copia.

La restauración de producción se considera verificada después de ejecutar este recorrido en un proyecto separado. La consulta de inventario sirve también para el esquema anterior a la emisión privada. Los documentos que aún carecen de hash se verifican por tamaño y por la suma calculada durante la copia.

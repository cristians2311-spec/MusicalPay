import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";

import { buildBackupManifest, checkBackupManifest } from "./backup-manifest.mjs";

test("comprueba el volcado y los objetos privados de la copia", async (context) => {
  const temporaryRoot = resolve(tmpdir());
  const work = await mkdtemp(join(temporaryRoot, "musicalpay-backup-"));
  assert.equal(dirname(work), temporaryRoot);
  assert.ok(basename(work).startsWith("musicalpay-backup-"));
  context.after(() => rm(work, { recursive: true, force: true }));
  const source = join(work, "original");
  const restored = join(work, "restaurable");
  const objectPath = "storage/issued-documents/1/cotizacion.pdf";
  const pdf = Buffer.from("%PDF-1.7 contenido de prueba");
  await mkdir(join(source, "storage", "issued-documents", "1"), { recursive: true });
  await writeFile(join(source, objectPath), pdf);
  for (const file of ["roles.sql", "schema.sql", "data.sql"]) {
    await writeFile(join(source, file), "-- volcado de prueba\n");
  }
  await writeFile(join(source, "documentos.json"), JSON.stringify({ rows: [{
    storage_bucket: "issued-documents", storage_path: "1/cotizacion.pdf",
    size_bytes: pdf.length, sha256: createHash("sha256").update(pdf).digest("hex"),
  }] }));

  const manifest = await buildBackupManifest(source);
  await writeFile(join(source, "manifiesto.json"), JSON.stringify(manifest));
  await cp(source, restored, { recursive: true });
  assert.deepEqual(await checkBackupManifest(restored), manifest);

  const altered = Buffer.from(pdf);
  altered[8] ^= 1;
  await writeFile(join(restored, objectPath), altered);
  await assert.rejects(checkBackupManifest(restored), /documento del inventario/);
});

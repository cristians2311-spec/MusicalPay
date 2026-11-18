import { createReadStream } from "node:fs";
import console from "node:console";
import { lstat, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import process from "node:process";

const databaseFiles = ["roles.sql", "schema.sql", "data.sql", "documentos.json"];
const supportedBuckets = new Set(["brand-assets", "proofs", "issued-documents"]);
const manifestFile = "manifiesto.json";
const hashPattern = /^[a-f0-9]{64}$/;

function isSafeSegment(segment) {
  return typeof segment === "string" && segment.length > 0 && !/[\\/:]/.test(segment) && !segment.includes("\0") && !/[. ]$/.test(segment);
}

async function listFiles(root, prefix) {
  const directory = await lstat(join(root, prefix));
  if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("Se esperaba una carpeta de respaldo.");
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!isSafeSegment(entry.name)) throw new Error("El respaldo contiene un nombre de archivo inválido.");
    const path = prefix + "/" + entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(root, path));
    else if (entry.isFile()) files.push(path);
    else throw new Error("El respaldo debe contener archivos regulares.");
  }
  return files;
}

async function checksum(root, path) {
  const filename = join(root, path);
  const stat = await lstat(filename);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Se esperaba un archivo regular en " + path);
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(filename)) {
    bytes += chunk.length;
    hash.update(chunk);
  }
  if (bytes !== stat.size) throw new Error("El archivo cambió durante la comprobación: " + path);
  return { path, bytes, sha256: hash.digest("hex") };
}

export async function buildBackupManifest(directory) {
  const root = await realpath(directory);
  const paths = [...databaseFiles, ...await listFiles(root, "storage")].sort();
  const files = [];
  for (const path of paths) files.push(await checksum(root, path));

  const inventory = JSON.parse(await readFile(join(root, "documentos.json"), "utf8"));
  const documents = Array.isArray(inventory) ? inventory : inventory?.rows;
  if (!Array.isArray(documents)) throw new Error("El inventario de documentos no es válido.");
  const indexed = new Map(files.map((entry) => [entry.path, entry]));
  for (const document of documents) {
    const { storage_bucket: bucket, storage_path: path, size_bytes: size, sha256 } = document ?? {};
    if (!supportedBuckets.has(bucket) || typeof path !== "string" || !path.split("/").every(isSafeSegment) ||
      !Number.isSafeInteger(Number(size)) || Number(size) < 1 || (sha256 != null && !hashPattern.test(sha256))) {
      throw new Error("El inventario contiene un documento con datos inválidos.");
    }
    const stored = indexed.get("storage/" + bucket + "/" + path);
    if (!stored || stored.bytes !== Number(size) || (sha256 && stored.sha256 !== sha256)) {
      throw new Error("Falta un documento del inventario o su contenido cambió: " + bucket + "/" + path);
    }
  }
  for (const path of databaseFiles) {
    if (!indexed.get(path)?.bytes) throw new Error("El archivo del respaldo está vacío: " + path);
  }
  return { version: 1, files };
}

export async function checkBackupManifest(directory) {
  const root = await realpath(directory);
  const stat = await lstat(join(root, manifestFile));
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("El respaldo no tiene un manifiesto válido.");
  const expected = JSON.parse(await readFile(join(root, manifestFile), "utf8"));
  const actual = await buildBackupManifest(root);
  if (JSON.stringify(expected) !== JSON.stringify(actual)) throw new Error("El respaldo cambió desde que se creó el manifiesto.");
  return actual;
}

const [operation, directory] = process.argv.slice(2);
if (process.argv[1] && /(?:^|[\\/])backup-manifest\.mjs$/.test(process.argv[1])) {
  try {
    if (!directory || !["crear", "verificar"].includes(operation)) throw new Error("Uso: node scripts/backup-manifest.mjs crear|verificar <carpeta>");
    const manifest = operation === "crear" ? await buildBackupManifest(directory) : await checkBackupManifest(directory);
    if (operation === "crear") await writeFile(join(directory, manifestFile), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
    console.log("Respaldo verificado. Archivos comprobados: " + manifest.files.length);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

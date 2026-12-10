// Local CPU benchmark with fictitious data. No browser, auth or database access.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { stdout } from 'node:process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

mkdirSync('.perf/pdf', { recursive: true });
for (const [name, file] of [['formatting', 'src/lib/formatting.ts'], ['pdf-fonts', 'src/lib/pdf-fonts.ts'], ['date', 'src/features/home/date.ts'], ['document-file', 'src/features/quotes/document-file.ts'], ['pdf', 'src/features/quotes/pdf.ts']]) {
  const source = readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  writeFileSync(`.perf/pdf/${name}.mjs`, outputText.replace('from "@/features/home/date"', 'from "./date.mjs"').replace('from "./document-file"', 'from "./document-file.mjs"').replace('from "@/lib/formatting"', 'from "./formatting.mjs"').replace('from "@/lib/pdf-fonts"', 'from "./pdf-fonts.mjs"'));
}
const { generateQuotePdf } = await import(pathToFileURL(path.resolve('.perf/pdf/pdf.mjs')).href);
const fixture = {
  quoteNumber: 1, revisionNumber: 1, clientName: 'Cliente de prueba', clientPhone: null,
  occasion: 'Presentación de prueba', eventDate: '2026-11-20', startsAt: null, venue: 'Salón', address: null, expiresOn: '2026-11-13', generalConditions: null,
  logoBytes: readFileSync('public/brand/cristian-santiago-music-pdf.png'),
  options: [{ optionNumber: 1, name: 'Básico de seis', priceCop: 850000, halfTandaUnits: 2, breakMinutes: 0, requiredAdvanceCop: null, customerConditions: null, memberCount: 6, includedServices: 'Sonido' }],
};
await generateQuotePdf(fixture); // Warm up the unchanged PDF implementation.
const samples = [];
let size = 0;
for (let i = 0; i < 5; i++) {
  const start = performance.now();
  size = (await generateQuotePdf(fixture)).length;
  samples.push(performance.now() - start);
}
const sorted = [...samples].sort((a, b) => a - b);
stdout.write(JSON.stringify({ samplesMs: samples, medianMs: sorted[2], bytes: size }, null, 2) + '\n');

// Run after `npm run build`. No requests or access to the live database.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { stdout } from 'node:process';

const root = '.next/static/chunks';
const files = readdirSync(root);
const styles = files.filter((file) => file.endsWith('.css')).map((file) => readFileSync(`${root}/${file}`));
const css = { raw: styles.reduce((sum, bytes) => sum + bytes.length, 0), gzip: styles.reduce((sum, bytes) => sum + gzipSync(bytes).length, 0) };
const font = statSync('src/app/fonts/manrope-variable.woff2').size;
const icon = statSync('src/components/brand/tab-icon.png').size;
assert.ok(css.gzip < 10_000, `CSS gzip ${css.gzip} exceeds 10 KB; check Tailwind sources`);
assert.ok(font < 60_000, `Font ${font} exceeds 60 KB`);
assert.ok(icon < 50_000, `Tab icon ${icon} exceeds 50 KB`);
for (const file of files.filter((file) => file.endsWith('.js'))) {
  assert.doesNotMatch(readFileSync(`${root}/${file}`, 'utf8'), /PDFDocument|WinAnsi cannot encode/, `PDF implementation leaked into browser chunk ${file}`);
}
stdout.write(JSON.stringify({ css, font, icon, pdfInBrowser: false }, null, 2) + '\n');

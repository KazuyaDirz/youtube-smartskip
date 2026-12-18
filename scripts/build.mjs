import { copyFile, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../src/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', source), 'utf8'));
const files = await readdir(source);
const required = ['manifest.json', ...manifest.content_scripts.flatMap(({ js, css }) => [...js, ...css])];
required.push(manifest.action.default_popup, 'popup.css', 'popup.js');
if (manifest.icons) required.push(...Object.values(manifest.icons));
if (manifest.action?.default_icon) required.push(...Object.values(manifest.action.default_icon));
const bundle = [...new Set(required)];
for (const name of bundle) {
  if (!files.includes(name)) throw new Error(`Fichier manquant : ${name}`);
}
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await Promise.all(bundle.map(name => copyFile(new URL(name, source), new URL(name, output))));
console.log(`Extension prête : ${fileURLToPath(output)}`);

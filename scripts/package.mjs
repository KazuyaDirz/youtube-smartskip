import { execFileSync } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const output = resolve(root, 'release');
await mkdir(output, { recursive: true });
const docs = ['LICENSE', 'README.md', 'README.en.md', 'AI_INSTRUCTIONS.md', 'AI_INSTRUCTIONS.en.md'];
const tarBin = process.platform === 'win32' ? 'tar.exe' : 'tar';

function archive(name, entries) {
  const destination = resolve(output, name);
  execFileSync(tarBin, ['-a', '-cf', destination, ...entries], { cwd: root, stdio: 'inherit' });
  console.log(`Archive prête : ${destination}`);
}

archive('youtube-smartskip-extension.zip', ['-C', dist, ...await readdir(dist), '-C', root, ...docs]);
archive('youtube-smartskip-projet.zip', ['src', 'scripts', 'test', 'docs', 'dist', 'package.json', ...docs]);

import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const order = [];
const seen = new Set();

async function visit(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const source = await readFile(file, 'utf8');
  for (const [, path] of source.matchAll(/^import [^;]*?from '(\.[^']+)';/gms)) await visit(resolve(dirname(file), path));
  order.push(source.replace(/^import [^;]*?from '[^']+';\n/gms, '').replace(/^export /gm, ''));
}

await visit(join(root, 'src/main.js'));
execFileSync(process.execPath, ['--input-type=module', '--check'], { input: order.join('\n') });
const html = await readFile(join(root, 'index.html'), 'utf8');
const css = await readFile(join(root, 'styles.css'), 'utf8');
const fontCss = await readFile(join(root, 'fonts.css'), 'utf8');
const fontFiles = [...new Set([...fontCss.matchAll(/url\((fonts\/[^)]+)\)/g)].map(([, path]) => path))];
const embedded = new Map(await Promise.all(fontFiles.map(async (path) => [path, (await readFile(join(root, path))).toString('base64')])));
const inlineFonts = fontCss.replace(/url\((fonts\/[^)]+)\)/g, (_, path) => `url(data:font/woff2;base64,${embedded.get(path)})`);
const soundFiles = [...new Set(order.join('\n').match(/sounds\/[\w-]+\.mp3/g))];
const sounds = new Map(await Promise.all(soundFiles.map(async (path) => [path, (await readFile(join(root, path))).toString('base64')])));
const script = order.join('\n').replace(/sounds\/[\w-]+\.mp3/g, (path) => `data:audio/mpeg;base64,${sounds.get(path)}`);
const page = html
  .replace('<link rel="stylesheet" href="fonts.css">', () => `<style>\n${inlineFonts}</style>`)
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`)
  .replace('<script type="module" src="src/main.js"></script>', () => `<script type="module">\n${script}</script>`);
await mkdir(join(root, 'dist'), { recursive: true });
await writeFile(join(root, 'dist/lukla-to-base-camp.html'), page);
console.log(`dist/lukla-to-base-camp.html ${(page.length / 1024).toFixed(0)} KB`);

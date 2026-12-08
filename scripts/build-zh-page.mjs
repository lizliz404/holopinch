import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const html = await readFile(join(dist, 'index.html'), 'utf8');

function replaceOnce(input, from, to, label) {
  if (!input.includes(from)) {
    throw new Error(`Cannot build zh page: missing ${label}`);
  }
  return input.replace(from, to);
}

let zh = html;
zh = replaceOnce(zh, '<html lang="en">', '<html lang="zh">', 'html lang');
zh = replaceOnce(
  zh,
  '<link rel="canonical" href="https://brainrush.run/holopinch/" />',
  '<link rel="canonical" href="https://brainrush.run/holopinch/zh/" />',
  'canonical link',
);
zh = replaceOnce(
  zh,
  '<meta property="og:url" content="https://brainrush.run/holopinch/" />',
  '<meta property="og:url" content="https://brainrush.run/holopinch/zh/" />',
  'og:url',
);

zh = zh.replace(/(href|src)="\.\//g, '$1="../');

await mkdir(join(dist, 'zh'), { recursive: true });
await writeFile(join(dist, 'zh', 'index.html'), zh);
console.log('built dist/zh/index.html');

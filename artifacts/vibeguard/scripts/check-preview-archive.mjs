// Verify actual GitHub release bytes against the reviewed candidate manifest.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const manifest = process.argv[2]
  ? await readFile(process.argv[2], 'utf8')
  : await readFile(new URL('../../../docs/releases/foxy-preview.sha256', import.meta.url), 'utf8');
const pin = /^([a-f0-9]{64})  (vibesane-foxy-(\d+\.\d+\.\d+-beta\.\d+)\.tgz)\n?$/.exec(manifest);
if (!pin) throw new Error('Invalid preview archive manifest');
const [, expected, filename, version] = pin;
const url = new URL(`https://github.com/Darkhero766/Vibeguard/releases/download/foxy-v${version}/${filename}`);
const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
if (!response.ok || !response.body) throw new Error(`Archive download failed (HTTP ${response.status})`);
const hash = createHash('sha256');
let bytes = 0;
for await (const chunk of response.body) {
  bytes += chunk.byteLength;
  if (bytes > 8_000_000) throw new Error('Archive exceeds the installer size limit');
  hash.update(chunk);
}
if (!bytes || hash.digest('hex') !== expected) throw new Error('Archive SHA-256 differs from the reviewed preview pin');
console.log(`Verified ${filename} (${bytes} bytes) SHA-256 ${expected}`);

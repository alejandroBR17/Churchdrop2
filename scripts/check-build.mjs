import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const read = file => readFileSync('dist/' + file, 'utf8');
const files = readdirSync('dist', {recursive: true});
const html = read('index.html');
const assets = Array.from(html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g), match => match[1]);
for (const suffix of ['.js', '.css']) {
  assert(assets.some(file => file.endsWith(suffix)), 'Referência ausente: ' + suffix);
}
for (const asset of assets) assert(read(asset).length > 0, asset);
assert(JSON.parse(read('manifest.json')).start_url);
assert(read('sw.js').trim());
for (const file of files) {
  assert(!/(^|[\\/])(\.env(?:\.|$)|server[\\/]|api[\\/])|\.map$/i.test(file), 'Arquivo inesperado em dist');
  if (/\.(js|html|css|json)$/.test(file)) {
    assert(!/UNIVER_(DRIVE_SERVER_SECRET|DRIVE_SCRIPT_URL|ACCESS_CODE_HASH)/.test(read(file)),
      'Referência interna em ' + file);
  }
}
console.log('Build verificado: entrada, JS, CSS, manifesto, service worker e arquivos públicos.');

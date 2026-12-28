const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I18N = require('../docs/i18n.js');
const read = f => fs.readFileSync(path.join(__dirname, '../docs', f), 'utf8');

test('ogni testo richiesto dalla pagina esiste in entrambe le lingue', () => {
  const used = [...read('index.html').matchAll(/data-t(?:-ph|-label)?="(\w+)"/g), ...read('app.js').matchAll(/\bt\('(\w+)'/g)].map(m => m[1]);
  assert.ok(used.length > 50);
  for (const lang of ['it', 'en']) {
    I18N.lang = lang;
    for (const k of new Set(used)) { const v = I18N.t(k); assert.ok(v && v !== k, `${lang}: ${k}`); }
  }
});

test('nessun testo è definito due volte nella stessa lingua', () => {
  const block = lang => read('i18n.js').split(`  const ${lang} = {`)[1].split('\n  };')[0];
  for (const part of ['it', 'en'].map(block)) {
    const text = part.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`[^`]*`/g, "''"), keys = [...text.matchAll(/(\w+):/g)].map(m => m[1]);
    assert.ok(keys.length > 100, String(keys.length));
    assert.deepStrictEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []);
  }
});

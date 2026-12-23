import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE128_PATTERNS, code128Widths } from '../src/barcode.js';

test('Code 128 table: 107 distinct symbols, 11 modules each (stop 13), even bar width', () => {
  assert.equal(CODE128_PATTERNS.length, 107);
  assert.equal(new Set(CODE128_PATTERNS).size, 107);
  CODE128_PATTERNS.forEach((p, i) => {
    const w = [...p].map(Number);
    assert.equal(w.reduce((a, b) => a + b, 0), i === 106 ? 13 : 11, `symbol ${i}`);
    assert.equal(w.filter((_, j) => j % 2 === 0).reduce((a, b) => a + b, 0) % 2, 0, `symbol ${i} bar parity`);
  });
});

test('Code 128 B encodes a receipt number with start B, checksum and stop, and decodes back', () => {
  const widths = code128Widths('WC-1355');
  const symbols = [];
  for (let i = 0; i + 6 <= widths.length - 7; i += 6) symbols.push(CODE128_PATTERNS.indexOf(widths.slice(i, i + 6).join('')));
  assert.equal(widths.slice(-7).join(''), '2331112');
  assert.equal(symbols[0], 104);
  const data = symbols.slice(1, -1), check = symbols.at(-1);
  assert.equal(String.fromCharCode(...data.map(v => v + 32)), 'WC-1355');
  assert.equal(check, (104 + data.reduce((s, v, i) => s + v * (i + 1), 0)) % 103);
  // Known checksum for "WC-1355": (104 + 55*1 + 35*2 + 13*3 + 17*4 + 19*5 + 21*6 + 21*7) % 103
  assert.equal(check, (104 + 55 + 70 + 39 + 68 + 95 + 126 + 147) % 103);
});

test('Code 128 B refuses text it cannot encode', () => {
  assert.equal(code128Widths(''), null);
  assert.equal(code128Widths('Gh₵1'), null);
  assert.equal(code128Widths('x'.repeat(41)), null);
});

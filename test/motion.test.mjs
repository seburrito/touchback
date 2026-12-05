// Run with: npm test
// The scoreboard counters: which numbers count, and that every step keeps
// the number's format.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counterParts, counterText } from '../src/app/motion.js';

const values = (text) => counterParts(text).map((p) => p.sign + p.value);
const at = (text, t) => counterText(text, counterParts(text), t);

test('counters pick quantities, not ranks, names or totals', () => {
  assert.deepEqual(values('1,585'), ['1585']);
  assert.deepEqual(values('207.9'), ['207.9']);
  assert.deepEqual(values('-175'), ['-175']);
  assert.deepEqual(values('+131'), ['+131']);
  assert.deepEqual(values('98–84'), ['98', '84']);
  assert.deepEqual(values('5-9'), ['5', '9']); // a dash, not a minus
  assert.deepEqual(values('$85'), ['85']);
  assert.deepEqual(values('88.4%'), ['88.4']);
  assert.deepEqual(values('8 of 16'), ['8']); // the total stays
  assert.deepEqual(values('13th'), []);
  assert.deepEqual(values('2nd toughest of 14'), []);
  assert.deepEqual(values('WR26'), []);
  assert.deepEqual(values('QB2'), []);
  assert.deepEqual(values('0-2'), ['2']); // zero has nothing to count
});

test('counter steps keep the format and end on the exact text', () => {
  assert.equal(at('1,585', 0), '0');
  assert.equal(at('1,585', 0.5), '793'); // 792.5 rounds up
  assert.equal(at('21,737', 0.5), '10,869');
  assert.equal(at('207.9', 0.5), '104.0');
  assert.equal(at('-175', 0.2), '-35');
  assert.equal(at('98–84', 0.5), '49–42');
  assert.equal(at('8 of 16', 0.5), '4 of 16');
  assert.equal(at('88.4%', 0), '0.0%');
  for (const text of ['1,585', '207.9', '-175', '+131', '98–84', '$85', '1,614.7', '8 of 16']) assert.equal(at(text, 1), text);
});

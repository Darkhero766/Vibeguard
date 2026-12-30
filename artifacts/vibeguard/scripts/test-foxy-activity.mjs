import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReview } from '../src/lib/foxyReview.ts';

test('beta.13 review summaries and link counts use the same order', () => {
  for (const [removed, remaining, added] of [[3, 1, 0], [4, 0, 0], [0, 0, 0], [2, 1, 3]]) {
    const expected = { removed, remaining, added };
    assert.deepEqual(parseReview([removed, remaining, added].join('.')), expected);
    assert.deepEqual(parseReview(removed + ' removed · ' + remaining + ' remaining · ' + added + ' new'), expected);
  }
});

test('missing coverage and malformed reports never become a zero count', () => {
  assert.equal(parseReview('unknown'), 'unknown');
  for (const text of ['', '0.0', '0.0.0.0', '-1.0.0', '1e6.0.0', '999999.0.0',
    '0.0.0#path', '0.0.0?name=prompt', '0 removed · 0 new', 'a'.repeat(101)]) {
    assert.equal(parseReview(text), null);
  }
});

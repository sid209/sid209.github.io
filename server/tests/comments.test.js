'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CommentService = require('../commentService');

function makeService() {
  const tmp = path.join(os.tmpdir(), `knowin-comments-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  const svc = new CommentService({ dataPath: tmp, now: () => Date.UTC(2026, 11, 16, 12) });
  return { svc, tmp, cleanup: () => { try { fs.unlinkSync(tmp); } catch { /* ignore */ } } };
}

test('comments are validated', () => {
  const { svc, cleanup } = makeService();
  assert.throws(() => svc.add({ articleId: '', text: 'hello' }), /articleId is required/);
  assert.throws(() => svc.add({ articleId: 'a1', text: '' }), /at least/);
  assert.throws(() => svc.add({ articleId: 'a1', text: 'x'.repeat(501) }), /under 500/);
  cleanup();
});

test('comments are stored per article, newest first', () => {
  const { svc, cleanup } = makeService();
  svc.add({ articleId: 'a1', text: 'First take on the story' });
  svc.add({ articleId: 'a2', text: 'Another story comment' });
  const second = svc.add({ articleId: 'a1', name: 'Asha', text: 'Second take' });

  const a1 = svc.list('a1');
  assert.equal(a1.length, 2);
  assert.equal(a1[0].id, second.id);
  assert.equal(a1[0].name, 'Asha');
  assert.equal(a1[1].name, 'Reader', 'name defaults to Reader');
  assert.equal(svc.countFor('a1'), 2);
  assert.equal(svc.list('a2').length, 1);
  cleanup();
});

test('comments persist across service instances', () => {
  const tmp = path.join(os.tmpdir(), `knowin-comments-persist-${Date.now()}.json`);
  try {
    new CommentService({ dataPath: tmp }).add({ articleId: 'a9', text: 'Persisted opinion' });
    const reloaded = new CommentService({ dataPath: tmp });
    assert.equal(reloaded.list('a9').length, 1);
    assert.equal(reloaded.list('a9')[0].text, 'Persisted opinion');
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
});

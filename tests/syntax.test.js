// Every source file must at least be valid JavaScript. (A broken comment once stopped the whole build, and no other test loads the Firebase files.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (path.endsWith('.js') || path.endsWith('.mjs')) files.push(path);
  }
})('src');
files.push(...readdirSync('tools').filter((f) => f.endsWith('.mjs')).map((f) => join('tools', f)));

test('all source files are valid JavaScript', () => {
  assert.ok(files.length > 10);
  for (const file of files) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }), file);
  }
});

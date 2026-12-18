import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const localPython = resolve(root, '.artifacts/b09-assets/venv/bin/python');
const python = process.env.CORPUS_PYTHON || (existsSync(localPython) ? localPython : 'python3');

test('native document extraction: allowlist, locators, unknowns and explicit failures', () => {
  const dependency = spawnSync(python, ['-c', 'import pypdf; assert pypdf.__version__ == "6.21.4"'], { cwd: root, encoding: 'utf8' });
  assert.equal(dependency.status, 0,
    'BLOCKED extraction tests: configure CORPUS_PYTHON with scripts/corpus/requirements.txt installed.\n' + dependency.stderr);
  const result = spawnSync(python, ['scripts/corpus/test_extract.py'], { cwd: root, encoding: 'utf8', timeout: 30_000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

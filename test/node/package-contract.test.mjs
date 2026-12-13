import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const packageJson = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));

test('package metadata registers the Pixelloom node and credential from dist', () => {
  assert.equal(packageJson.name, 'n8n-nodes-pixelloom');
  assert.equal(packageJson.license, 'MIT');
  assert.ok(packageJson.keywords.includes('n8n-community-node-package'));
  assert.deepEqual(packageJson.n8n.nodes, ['dist/nodes/Pixelloom/Pixelloom.node.js']);
  assert.deepEqual(packageJson.n8n.credentials, ['dist/credentials/PixelloomApi.credentials.js']);
});

test('runtime dependencies remain empty', () => {
  assert.equal(packageJson.dependencies, undefined);
  assert.ok(Object.keys(packageJson.devDependencies).includes('n8n-workflow'));
  assert.deepEqual(Object.keys(packageJson.peerDependencies), ['n8n-workflow']);
});

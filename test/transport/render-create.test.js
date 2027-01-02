const assert = require('node:assert/strict');
const { test } = require('node:test');
const { executeOperation } = require('../../dist/nodes/Pixelloom/operations/index.js');
const { NodeApiError } = require('n8n-workflow');
const { toNodeError } = require('../../dist/nodes/Pixelloom/transport/errors.js');

function renderContext(params, calls) {
	return {
		getNode: () => ({ name: 'Pixelloom', type: 'x', typeVersion: 1, position: [0, 0], parameters: {}, id: 'n' }),
		getNodeParameter: (name, _i, fallback) => (name in params ? params[name] : fallback),
		getInputData: () => [{ binary: { data: { mimeType: 'image/png' } } }],
		helpers: {
			getBinaryDataBuffer: async () => Buffer.from('png-bytes'),
			httpRequestWithAuthentication: async (_cred, options) => {
				calls.push(options);
				if (options.url.endsWith('/uploads')) {
					return { statusCode: 201, headers: {}, body: { upload_id: 'upl_new', url: 'https://s3.example/put', fields: {} } };
				}
				return { statusCode: 202, headers: {}, body: { id: 'rnd_1', status: 'queued' } };
			},
			httpRequest: async (options) => { calls.push(options); return { statusCode: 200 }; },
		},
	};
}

const base = { mode: 'i2v', prompt: 'p', orientation: 'landscape', firstImageProperty: 'data', metadata: '{}', idempotencyKey: '', options: {} };

test('seed is omitted unless the Seed option is set', async () => {
	const calls = [];
	await executeOperation(renderContext(base, calls), 0, 'render', 'create');
	const render = calls.find((c) => c.url.endsWith('/renders'));
	assert.equal('seed' in render.body, false);
	const withSeed = [];
	await executeOperation(renderContext({ ...base, options: { seed: 0 } }, withSeed), 0, 'render', 'create');
	assert.equal(withSeed.find((c) => c.url.endsWith('/renders')).body.seed, 0);
});

test('a supplied upload id skips the upload and keeps the idempotency key', async () => {
	const calls = [];
	const key = 'retry_key_0123456789_abcdef';
	const out = await executeOperation(
		renderContext({ ...base, idempotencyKey: key, options: { firstFrameUploadId: 'upl_old' } }, calls), 0, 'render', 'create');
	assert.equal(calls.some((c) => c.url.endsWith('/uploads')), false);
	const render = calls.find((c) => c.url.endsWith('/renders'));
	assert.equal(render.body.first_frame, 'upl_old');
	assert.equal(render.headers['Idempotency-Key'], key);
	assert.equal(out.json.upload_ids.first_frame, 'upl_old');
});

test('an invalid idempotency key fails before any upload', async () => {
	const calls = [];
	await assert.rejects(
		executeOperation(renderContext({ ...base, idempotencyKey: 'short' }, calls), 0, 'render', 'create'),
		/Idempotency Key must be 22 to 128/);
	assert.equal(calls.length, 0);
});

test('API failures become NodeApiError with status, code and retry hint', () => {
	const failure = Object.assign(new Error('Pixelloom API request failed with status 429'), { statusCode: 429, code: 'rate_limited', retryAfterSeconds: 37 });
	const mapped = toNodeError({ name: 'Pixelloom', type: 'n8n-nodes-pixelloom.pixelloom', typeVersion: 1, position: [0, 0], parameters: {}, id: 'n' }, failure, 0);
	assert.equal(mapped.name, 'NodeApiError');
	assert.match(mapped.message, /HTTP 429, rate_limited/);
	assert.equal(mapped.description, 'Retry after 37 seconds.');
});

test('a failed Create keeps the idempotency key and upload ids for a retry', async () => {
	const calls = [];
	const ctx = renderContext({ ...base, idempotencyKey: 'retry_key_0123456789_abcdef', options: { firstFrameUploadId: 'upl_old' } }, calls);
	ctx.helpers.httpRequestWithAuthentication = async () => { throw new Error('socket hang up'); };
	await assert.rejects(executeOperation(ctx, 0, 'render', 'create'), (error) => {
		assert.equal(error.name, 'NodeOperationError');
		assert.deepEqual(error.retry, { idempotency_key: 'retry_key_0123456789_abcdef', upload_ids: { first_frame: 'upl_old', last_frame: null } });
		assert.match(error.description, /retry_key_0123456789_abcdef/);
		assert.match(error.description, /upl_old/);
		return true;
	});
});

test('a timeout already wrapped by n8n as NodeApiError still gets the retry hint', async () => {
	const calls = [];
	const ctx = renderContext({ ...base, idempotencyKey: 'retry_key_0123456789_abcdef', options: { firstFrameUploadId: 'upl_old' } }, calls);
	ctx.helpers.httpRequestWithAuthentication = async () => { throw new NodeApiError(ctx.getNode(), { message: 'timeout of 300000ms exceeded' }); };
	await assert.rejects(executeOperation(ctx, 0, 'render', 'create'), (error) => {
		assert.equal(error.name, 'NodeApiError');
		assert.equal(error.retry.idempotency_key, 'retry_key_0123456789_abcdef');
		assert.match(error.description, /retry_key_0123456789_abcdef/);
		assert.match(error.description, /upl_old/);
		return true;
	});
});

test('delete returns the confirmation n8n expects', async () => {
	const calls = [];
	const result = await executeOperation(renderContext({ renderId: 'rnd_1' }, calls), 0, 'render', 'delete');
	assert.deepEqual(result.json, { deleted: true });
	assert.equal(calls[0].method, 'DELETE');
});

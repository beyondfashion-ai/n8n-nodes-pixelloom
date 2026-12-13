const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { test } = require('node:test');
const {
	newIdempotencyKey,
	parseRetryAfter,
	pixelloomRequest,
	uploadImage,
} = require('../../dist/nodes/Pixelloom/transport/client.js');

async function withMockServer(handler, run) {
	const server = createServer(handler);
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port } = server.address();
	try {
		await run(`http://127.0.0.1:${port}`);
	} finally {
		server.closeAllConnections();
		server.close();
		await once(server, 'close');
	}
}

function readJson(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		req.on('data', (chunk) => chunks.push(chunk));
		req.on('end', () => {
			try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
			catch (error) { reject(error); }
		});
	});
}

function fakeContext(baseUrl, binary = Buffer.from('sample-image-bytes')) {
	const calls = [];
	const ctx = {
		getInputData: () => [{ binary: { image: { mimeType: 'image/png' } } }],
		helpers: {
			getBinaryDataBuffer: async () => binary,
			httpRequestWithAuthentication: async function (_credential, options) {
				calls.push({ authenticated: true, options });
				const url = new URL(options.url);
				const path = url.pathname.replace(/^\/v1/, '');
				const response = await fetch(`${baseUrl}${path}`, {
					method: options.method,
					headers: { 'X-Api-Key': 'mock-secret', ...(options.headers ?? {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
					body: options.body ? JSON.stringify(options.body) : undefined,
				});
				return { statusCode: response.status, headers: Object.fromEntries(response.headers), body: await response.json() };
			},
			httpRequest: async function (options) {
				calls.push({ authenticated: false, options });
				const response = await fetch(options.url, { method: options.method, headers: options.headers, body: options.body });
				return { statusCode: response.status };
			},
		},
	};
	return { ctx, calls };
}

test('upload slot sends the exact JSON fields and presigned PUT omits API credentials', async () => {
	const seen = [];
	await withMockServer(async (req, res) => {
		seen.push({ method: req.method, url: req.url, headers: req.headers });
		if (req.method === 'POST' && req.url === '/uploads') {
			const body = await readJson(req);
			seen.at(-1).body = body;
			res.writeHead(201, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({
				upload_id: 'upl_mock',
				url: `http://127.0.0.1:${serverPort}`,
				fields: { method: 'PUT', 'Content-Type': body.content_type, 'Content-Length': String(body.bytes), 'If-None-Match': '*' },
				expires_at: '2026-12-13T00:00:00Z',
			}));
		} else if (req.method === 'PUT') {
			for await (const _chunk of req) { /* consume upload */ }
			res.writeHead(200); res.end();
		} else { res.writeHead(404); res.end(); }
	}, async (baseUrl) => {
		serverPort = new URL(baseUrl).port;
		const { ctx, calls } = fakeContext(baseUrl);
		const result = await uploadImage(ctx, 0, 'image');
		assert.deepEqual(result, { upload_id: 'upl_mock', bytes: Buffer.byteLength('sample-image-bytes'), content_type: 'image/png' });
		assert.deepEqual(seen[0].body, { content_type: 'image/png', bytes: Buffer.byteLength('sample-image-bytes') });
		assert.equal(seen[0].headers['x-api-key'], 'mock-secret');
		assert.equal(seen[1].method, 'PUT');
		assert.equal(seen[1].headers['content-type'], 'image/png');
		assert.equal(seen[1].headers['content-length'], String(Buffer.byteLength('sample-image-bytes')));
		assert.equal(seen[1].headers['if-none-match'], '*');
		assert.equal(seen[1].headers['x-api-key'], undefined);
		assert.equal(calls[1].authenticated, false);
	});
});

let serverPort;

test('new idempotency key is 32 alphanumeric chars and valid base64url', () => {
	const key = newIdempotencyKey();
	assert.match(key, /^[A-Za-z0-9_-]{22,128}$/);
	assert.equal(key.length, 32);
});

test('request forwards the supplied idempotency key and body unchanged', async () => {
	let observed;
	await withMockServer(async (req, res) => {
		observed = { key: req.headers['idempotency-key'], body: await readJson(req) };
		res.writeHead(202, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ id: 'rnd_mock', status: 'payment_pending' }));
	}, async (baseUrl) => {
		const { ctx } = fakeContext(baseUrl);
		const body = { mode: 't2v', prompt: 'A calm scene', orientation: 'landscape' };
		const key = '0123456789abcdef0123456789abcdef';
		await pixelloomRequest(ctx, { method: 'POST', path: '/renders', body, idempotencyKey: key, itemIndex: 0 });
		assert.equal(observed.key, key);
		assert.deepEqual(observed.body, body);
	});
});

test('maps API errors and Retry-After without retrying', async () => {
	const responses = new Map([
		[402, { error: { code: 'insufficient_credits', category: 'payment', message: 'Purchase credits.' } }],
		[409, { error: { code: 'idempotency_conflict', category: 'conflict' } }],
		[429, { error: { code: 'rate_limited' } }],
		[503, { error: { code: 'capacity' } }],
	]);
	await withMockServer((req, res) => {
		const status = Number(req.url.slice(1));
		res.writeHead(status, { 'Content-Type': 'application/json', ...(status === 429 ? { 'Retry-After': '37' } : {}) });
		res.end(JSON.stringify(responses.get(status)));
	}, async (baseUrl) => {
		const { ctx, calls } = fakeContext(baseUrl);
		for (const status of responses.keys()) {
			await assert.rejects(pixelloomRequest(ctx, { method: 'GET', path: `/${status}`, itemIndex: 0 }), (error) => {
				assert.equal(error.statusCode, status);
				assert.equal(error.code, responses.get(status).error.code);
				if (status === 402) assert.equal(error.message, 'Purchase credits.');
				if (status === 429) assert.equal(error.retryAfterSeconds, 37);
				return true;
			});
		}
		assert.equal(calls.length, 4);
	});
});

test('parseRetryAfter accepts case-insensitive integer headers only', () => {
	assert.equal(parseRetryAfter({ 'retry-after': '15' }), 15);
	assert.equal(parseRetryAfter({ 'Retry-After': '0' }), 0);
	assert.equal(parseRetryAfter({ 'Retry-After': 'Wed, 21 Oct 2015 07:28:00 GMT' }), undefined);
	assert.equal(parseRetryAfter({}), undefined);
});

test('transport does not encode render pricing', async () => {
	const file = join(__dirname, '../../dist/nodes/Pixelloom/transport/client.js');
	const code = await readFile(file, 'utf8');
	assert.doesNotMatch(code, /10\s*credits|price\s*[:=]\s*10/i);
});

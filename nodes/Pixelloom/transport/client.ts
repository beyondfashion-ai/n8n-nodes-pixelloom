import type { IExecuteFunctions } from 'n8n-workflow';
import { randomString } from 'n8n-workflow';

export interface PixelloomHttpResponse<T = unknown> {
	statusCode: number;
	headers: Record<string, string>;
	body: T;
}

export interface PixelloomError extends Error {
	statusCode?: number;
	code?: string;
	category?: string | null;
	retryAfterSeconds?: number;
}

export const API_BASE = 'https://pixelloom.dev/v1';
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

type RequestOptions = {
	method: 'GET' | 'POST' | 'DELETE';
	path: string;
	body?: object;
	idempotencyKey?: string;
	itemIndex: number;
};

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function headersToRecord(value: unknown): Record<string, string> {
	const result: Record<string, string> = {};
	for (const [key, headerValue] of Object.entries(asRecord(value))) {
		if (Array.isArray(headerValue)) result[key] = headerValue.join(', ');
		else if (headerValue !== undefined && headerValue !== null) result[key] = String(headerValue);
	}
	return result;
}

function bodyErrorMessage(body: unknown, statusCode: number): { message: string; code?: string; category?: string | null } {
	const root = asRecord(body);
	const detail = asRecord(root.error);
	const code = typeof detail.code === 'string' ? detail.code : undefined;
	const category = typeof detail.category === 'string' ? detail.category : detail.category === null ? null : undefined;
	const message = typeof detail.message === 'string'
		? detail.message
		: typeof root.message === 'string' ? root.message : `Pixelloom API request failed with status ${statusCode}`;
	return { message, code, category };
}

function makePixelloomError(body: unknown, statusCode: number, headers: Record<string, string>): PixelloomError {
	const detail = bodyErrorMessage(body, statusCode);
	const error = new Error(detail.message) as PixelloomError;
	error.name = 'PixelloomError';
	error.statusCode = statusCode;
	error.code = detail.code;
	error.category = detail.category;
	error.retryAfterSeconds = parseRetryAfter(headers);
	return error;
}

export function parseRetryAfter(headers: Record<string, string>): number | undefined {
	const value = Object.entries(headers).find(([name]) => name.toLowerCase() === 'retry-after')?.[1]?.trim();
	if (!value) return undefined;
	const seconds = Number(value);
	if (!Number.isFinite(seconds) || seconds < 0) return undefined;
	return seconds;
}

export async function pixelloomRequest<T = unknown>(
	ctx: IExecuteFunctions,
	opts: RequestOptions,
): Promise<PixelloomHttpResponse<T>> {
	const headers: Record<string, string> = {};
	if (opts.idempotencyKey !== undefined) headers['Idempotency-Key'] = opts.idempotencyKey;
	const request = {
		method: opts.method,
		url: `${API_BASE}${opts.path.startsWith('/') ? opts.path : `/${opts.path}`}`,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
		...(opts.body === undefined ? {} : { body: opts.body }),
		...(Object.keys(headers).length === 0 ? {} : { headers }),
	};
	const response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'pixelloomApi', request) as unknown;
	const raw = asRecord(response);
	const statusCode = Number(raw.statusCode ?? raw.status ?? 200);
	const responseHeaders = headersToRecord(raw.headers);
	const body = (raw.body === undefined ? response : raw.body) as T;
	if (statusCode < 200 || statusCode >= 300) throw makePixelloomError(body, statusCode, responseHeaders);
	return { statusCode, headers: responseHeaders, body };
}

export async function uploadImage(
	ctx: IExecuteFunctions,
	itemIndex: number,
	binaryPropertyName: string,
): Promise<{ upload_id: string; bytes: number; content_type: string }> {
	const binary = await ctx.helpers.getBinaryDataBuffer(itemIndex, binaryPropertyName);
	const item = ctx.getInputData()[itemIndex];
	const metadata = item?.binary?.[binaryPropertyName];
	const contentType = metadata?.mimeType;
	if (!contentType || !ALLOWED_IMAGE_TYPES.has(contentType)) {
		throw new Error('Image must be a PNG, JPEG, or WebP file.');
	}
	if (binary.length < 1 || binary.length > MAX_IMAGE_BYTES) {
		throw new Error('Image must be between 1 byte and 20 MiB.');
	}

	const slotResponse = await pixelloomRequest<{
		upload_id: string;
		url: string;
		fields: { method: string; 'Content-Type': string; 'Content-Length': string; 'If-None-Match': string };
	}>(ctx, {
		method: 'POST',
		path: '/uploads',
		body: { content_type: contentType, bytes: binary.length },
		itemIndex,
	});
	const slot = slotResponse.body;
	if (!slot?.url || !slot.upload_id) throw new Error('Pixelloom returned an invalid upload response.');
	await ctx.helpers.httpRequest.call(ctx, {
		method: 'PUT',
		url: slot.url,
		body: binary,
		headers: {
			'Content-Type': slot.fields?.['Content-Type'] ?? contentType,
			'Content-Length': String(binary.length),
			'If-None-Match': slot.fields?.['If-None-Match'] ?? '*',
		},
		returnFullResponse: true,
	});
	return { upload_id: slot.upload_id, bytes: binary.length, content_type: contentType };
}

export function newIdempotencyKey(): string {
	// 32 alphanumeric chars from a CSPRNG, about 190 bits, valid for the 22-128 base64url rule.
	return randomString(32);
}

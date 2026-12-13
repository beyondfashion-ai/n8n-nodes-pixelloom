import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { INode, JsonObject } from 'n8n-workflow';
import type { PixelloomError } from './client';

export type RetryInfo = { idempotency_key: string; upload_ids: Record<string, string | null> };

export function toNodeError(
	node: INode,
	error: unknown,
	itemIndex: number,
	retry?: RetryInfo,
): NodeApiError | NodeOperationError {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) {
		// n8n already wrapped this (for example a timeout). Keep the error and add the retry hint.
		if (!retry) return error;
		const note = retryNoteFor(retry).trim();
		error.description = error.description ? error.description + ' ' + note : note;
		return attachRetry(error, retry);
	}
	const failure = error as PixelloomError;
	const base = failure instanceof Error ? failure.message : String(error);
	const retryNote = retry ? retryNoteFor(retry) : '';
	if (typeof failure?.statusCode !== 'number') {
		return attachRetry(new NodeOperationError(node, base, { itemIndex, description: retryNote.trim() || undefined }), retry);
	}
	const parts = ['HTTP ' + failure.statusCode];
	if (failure.code) parts.push(failure.code);
	const waitNote = failure.retryAfterSeconds === undefined ? '' : 'Retry after ' + failure.retryAfterSeconds + ' seconds.';
	const description = (waitNote + retryNote).trim() || undefined;
	const mapped = new NodeApiError(node, { message: base } as JsonObject, {
		message: base + ' (' + parts.join(', ') + ')',
		description,
		httpCode: String(failure.statusCode),
		itemIndex,
	});
	return attachRetry(mapped, retry);
}

function retryNoteFor(retry: RetryInfo): string {
	return ' To retry the same render, set Idempotency Key to ' + retry.idempotency_key
		+ ' and the frame upload IDs to ' + JSON.stringify(retry.upload_ids) + '.';
}

export type NodeErrorWithRetry = (NodeApiError | NodeOperationError) & { retry?: RetryInfo };

function attachRetry<T extends NodeApiError | NodeOperationError>(error: T, retry?: RetryInfo): T {
	if (retry) (error as NodeErrorWithRetry).retry = retry;
	return error;
}

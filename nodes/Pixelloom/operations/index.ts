import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { toNodeError } from '../transport/errors';
import { newIdempotencyKey, parseRetryAfter, pixelloomRequest, uploadImage } from '../transport/client';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{22,128}$/;

type RenderRequest = {
  mode: 'i2v' | 'flf2v' | 't2v'; prompt: string; orientation: 'landscape' | 'portrait';
  first_frame?: string; last_frame?: string; seed?: number; metadata?: Record<string, string>;
};

function asItem(json: unknown, binary?: INodeExecutionData['binary']): INodeExecutionData {
  return { json: (json ?? {}) as INodeExecutionData['json'], ...(binary ? { binary } : {}) };
}

function parseMetadata(value: unknown): Record<string, string> | undefined {
  if (typeof value !== 'string' || value.trim() === '' || value.trim() === '{}') return undefined;
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Metadata must be a JSON object of string values.');
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length > 16 || entries.some(([, entry]) => typeof entry !== 'string') || new TextEncoder().encode(JSON.stringify(parsed)).length > 2048) {
    throw new Error('Metadata must contain at most 16 string values and be no larger than 2 KB.');
  }
  return parsed as Record<string, string>;
}

export async function executeOperation(
  ctx: IExecuteFunctions,
  itemIndex: number,
  resource: string,
  operation: string,
): Promise<INodeExecutionData | INodeExecutionData[]> {
  if (resource === 'account' && operation === 'get') {
    return asItem((await pixelloomRequest(ctx, { method: 'GET', path: '/account', itemIndex })).body);
  }
  if (resource === 'pricing' && operation === 'get') {
    return asItem((await pixelloomRequest(ctx, { method: 'GET', path: '/pricing', itemIndex })).body);
  }
  if (resource === 'upload' && operation === 'create') {
    const binaryName = ctx.getNodeParameter('binaryPropertyName', itemIndex) as string;
    return asItem(await uploadImage(ctx, itemIndex, binaryName));
  }
  if (resource !== 'render') throw new Error(`Unsupported Pixelloom resource: ${resource}`);

  const renderId = ctx.getNodeParameter('renderId', itemIndex, '') as string;
  const pathId = encodeURIComponent(renderId);
  if (operation === 'get') {
    const response = await pixelloomRequest<Record<string, unknown>>(ctx, { method: 'GET', path: `/renders/${pathId}`, itemIndex });
    return asItem({ ...response.body, recommended_wait_s: parseRetryAfter(response.headers) ?? 15 });
  }
  if (operation === 'getDownloadUrl') return asItem((await pixelloomRequest(ctx, { method: 'GET', path: `/renders/${pathId}/download`, itemIndex })).body);
  if (operation === 'delete') {
    await pixelloomRequest(ctx, { method: 'DELETE', path: `/renders/${pathId}`, itemIndex });
    return asItem({ deleted: true });
  }
  if (operation === 'downloadVideo') {
    const result = await pixelloomRequest<{ url: string; expires_in: number }>(ctx, { method: 'GET', path: `/renders/${pathId}/download`, itemIndex });
    const response = await ctx.helpers.httpRequest({ method: 'GET', url: result.body.url, encoding: 'arraybuffer', returnFullResponse: true });
    const bytes = response.body instanceof Uint8Array
      ? response.body
      : new Uint8Array(response.body as ArrayBuffer);
    return asItem({ id: renderId, download_expires_in: result.body.expires_in }, {
      data: await ctx.helpers.prepareBinaryData(bytes as never, `${renderId}.mp4`, 'video/mp4'),
    });
  }
  if (operation === 'create') {
    const mode = ctx.getNodeParameter('mode', itemIndex) as RenderRequest['mode'];
    const prompt = ctx.getNodeParameter('prompt', itemIndex) as string;
    const orientation = ctx.getNodeParameter('orientation', itemIndex) as RenderRequest['orientation'];
    const request: RenderRequest = { mode, prompt, orientation };
    const options = ctx.getNodeParameter('options', itemIndex, {}) as { seed?: number; firstFrameUploadId?: string; lastFrameUploadId?: string };
    const suppliedKey = (ctx.getNodeParameter('idempotencyKey', itemIndex, '') as string).trim();
    if (suppliedKey && !IDEMPOTENCY_KEY_PATTERN.test(suppliedKey)) {
      throw new Error('Idempotency Key must be 22 to 128 characters from A-Z, a-z, 0-9, underscore, or hyphen.');
    }
    if (mode === 'i2v' || mode === 'flf2v') {
      request.first_frame = options.firstFrameUploadId?.trim()
        || (await uploadImage(ctx, itemIndex, ctx.getNodeParameter('firstImageProperty', itemIndex) as string)).upload_id;
    }
    if (mode === 'flf2v') {
      request.last_frame = options.lastFrameUploadId?.trim()
        || (await uploadImage(ctx, itemIndex, ctx.getNodeParameter('lastImageProperty', itemIndex) as string)).upload_id;
    }
    if (options.seed !== undefined && options.seed !== null) request.seed = options.seed;
    const metadata = parseMetadata(ctx.getNodeParameter('metadata', itemIndex, '{}'));
    if (metadata) request.metadata = metadata;
    const key = suppliedKey || newIdempotencyKey();
    const uploadIds = { first_frame: request.first_frame ?? null, last_frame: request.last_frame ?? null };
    let response;
    try {
      response = await pixelloomRequest<Record<string, unknown>>(ctx, {
        method: 'POST', path: '/renders', body: request, idempotencyKey: key, itemIndex,
      });
    } catch (error) {
      // Keep what a retry needs. A timeout may mean the server already created the render.
      throw toNodeError(ctx.getNode(), error, itemIndex, { idempotency_key: key, upload_ids: uploadIds });
    }
    return asItem({
      ...response.body,
      idempotency_key: key,
      upload_ids: uploadIds,
    });
  }
  throw new Error(`Unsupported Pixelloom render operation: ${operation}`);
}

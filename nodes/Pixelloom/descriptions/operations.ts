import type { INodeProperties } from 'n8n-workflow';

export const operationFields: INodeProperties[] = [
  {
    displayName: 'Resource', name: 'resource', type: 'options', noDataExpression: true,
    options: [
      { name: 'Account', value: 'account' },
      { name: 'Pricing', value: 'pricing' },
      { name: 'Upload', value: 'upload' },
      { name: 'Render', value: 'render' },
    ], default: 'render',
  },
  {
    displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true,
    displayOptions: { show: { resource: ['account'] } },
    options: [{ name: 'Get', value: 'get', action: 'Get account', description: 'Retrieve credits, active jobs, and limits' }], default: 'get',
  },
  {
    displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true,
    displayOptions: { show: { resource: ['pricing'] } },
    options: [{ name: 'Get', value: 'get', action: 'Get pricing', description: 'Retrieve current pricing' }], default: 'get',
  },
  {
    displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true,
    displayOptions: { show: { resource: ['upload'] } },
    options: [{ name: 'Upload Image', value: 'create', action: 'Upload image', description: 'Upload an image for a later render' }], default: 'create',
  },
  {
    displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true,
    displayOptions: { show: { resource: ['render'] } },
    options: [
      { name: 'Create', value: 'create', action: 'Create render', description: 'Create a new video render' },
      { name: 'Delete', value: 'delete', action: 'Delete render', description: 'Delete a completed render permanently' },
      { name: 'Download Video', value: 'downloadVideo', action: 'Download video', description: 'Download the video of a finished render' },
      { name: 'Get', value: 'get', action: 'Get render', description: 'Retrieve the status of a render' },
      { name: 'Get Download URL', value: 'getDownloadUrl', action: 'Get download URL', description: 'Retrieve a short-lived download URL of a render' },
    ], default: 'create',
  },
  {
    displayName: 'Mode', name: 'mode', type: 'options', required: true,
    displayOptions: { show: { resource: ['render'], operation: ['create'] } },
    options: [
      { name: 'Image to Video', value: 'i2v' },
      { name: 'First and Last Frame to Video', value: 'flf2v' },
      { name: 'Text to Video', value: 't2v' },
    ], default: 'i2v',
  },
  {
    displayName: 'Prompt', name: 'prompt', type: 'string', typeOptions: { rows: 4 }, required: true,
    placeholder: 'e.g. The paper boat drifts slowly toward the camera',
    displayOptions: { show: { resource: ['render'], operation: ['create'] } }, default: '',
    description: 'Motion description, up to 1,500 characters',
  },
  {
    displayName: 'Orientation', name: 'orientation', type: 'options', required: true,
    displayOptions: { show: { resource: ['render'], operation: ['create'] } },
    options: [{ name: 'Landscape', value: 'landscape' }, { name: 'Portrait', value: 'portrait' }], default: 'landscape',
  },
  {
    displayName: 'First Image Binary Property', name: 'firstImageProperty', type: 'string', required: true,
    displayOptions: { show: { resource: ['render'], operation: ['create'], mode: ['i2v', 'flf2v'] } }, default: 'data',
    description: 'Binary property containing a PNG, JPEG, or WebP image (maximum 20 MiB)',
  },
  {
    displayName: 'Last Image Binary Property', name: 'lastImageProperty', type: 'string', required: true,
    displayOptions: { show: { resource: ['render'], operation: ['create'], mode: ['flf2v'] } }, default: 'lastFrame',
  },
  {
    displayName: 'Options', name: 'options', type: 'collection', placeholder: 'Add Option', default: {},
    displayOptions: { show: { resource: ['render'], operation: ['create'] } },
    options: [
      {
        displayName: 'First Frame Upload ID', name: 'firstFrameUploadId', type: 'string', default: '',
        description: 'Reuse an upload_id from an earlier run instead of uploading the first image again. Required when retrying with the same Idempotency Key.',
      },
      {
        displayName: 'Last Frame Upload ID', name: 'lastFrameUploadId', type: 'string', default: '',
        description: 'Reuse an upload_id from an earlier run instead of uploading the last image again. Used by First and Last Frame to Video.',
      },
      {
        displayName: 'Seed', name: 'seed', type: 'number', typeOptions: { minValue: 0, maxValue: 2147483647 }, default: 0,
        description: 'Deterministic seed from 0 to 2,147,483,647. Sent only when this option is added.',
      },
    ],
  },
  {
    displayName: 'Metadata (JSON)', name: 'metadata', type: 'json',
    displayOptions: { show: { resource: ['render'], operation: ['create'] } }, default: '{}',
    description: 'Optional string values only, at most 16 properties and 2 KB serialized',
  },
  {
    displayName: 'Idempotency Key', name: 'idempotencyKey', type: 'string',
    displayOptions: { show: { resource: ['render'], operation: ['create'] } }, default: '',
    description: 'Reuse this key only when retrying the same request, together with the same upload IDs. Leave empty to generate a fresh key. Must be 22 to 128 characters from A-Z, a-z, 0-9, underscore, or hyphen.',
  },
  {
    displayName: 'Render ID', name: 'renderId', type: 'string', required: true, placeholder: 'e.g. rnd_01ABCDEF',
    displayOptions: { show: { resource: ['render'], operation: ['get', 'getDownloadUrl', 'downloadVideo', 'delete'] } }, default: '',
  },
  {
    displayName: 'Binary Property', name: 'binaryPropertyName', type: 'string', required: true,
    displayOptions: { show: { resource: ['upload'], operation: ['create'] } }, default: 'data',
    description: 'Input binary property containing the image',
  },
];

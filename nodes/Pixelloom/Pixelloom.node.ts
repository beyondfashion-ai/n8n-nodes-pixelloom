import { NodeConnectionTypes, type INodeType, type INodeTypeDescription, type IExecuteFunctions, type INodeExecutionData } from 'n8n-workflow';
import { operationFields } from './descriptions/operations';
import { executeOperation } from './operations';
import { toNodeError, type NodeErrorWithRetry } from './transport/errors';

export class Pixelloom implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Pixelloom',
    name: 'pixelloom',
    icon: { light: 'file:pixelloom.light.svg', dark: 'file:pixelloom.dark.svg' },
    subtitle: '={{ $parameter["operation"] }}',
    group: ['transform'],
    version: 1,
    description: 'Manage Pixelloom image-to-video uploads and renders',
    defaults: { name: 'Pixelloom' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials: [{ name: 'pixelloomApi', required: true }],
    properties: [
      {
        displayName: 'Render Cost', name: 'renderCostNotice', type: 'notice', default: '',
        displayOptions: { show: { resource: ['render'], operation: ['create'] } },
        description: 'Each render costs 10 credits. Credit purchases are PayPal-only. Image uploads require at least 10 credits or a completed purchase.',
      },
      ...operationFields,
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const returnData: INodeExecutionData[] = [];
    for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
      try {
        const resource = this.getNodeParameter('resource', itemIndex) as string;
        const operation = this.getNodeParameter('operation', itemIndex) as string;
        const result = await executeOperation(this, itemIndex, resource, operation);
        const produced = Array.isArray(result) ? result : [result];
        for (const entry of produced) returnData.push({ ...entry, pairedItem: { item: itemIndex } });
      } catch (error) {
        const nodeError = toNodeError(this.getNode(), error, itemIndex);
        if (this.continueOnFail()) {
          const retry = (nodeError as NodeErrorWithRetry).retry;
          returnData.push({ json: { error: nodeError.message, ...(retry ?? {}) }, pairedItem: { item: itemIndex } });
          continue;
        }
        throw nodeError;
      }
    }
    return [returnData];
  }
}

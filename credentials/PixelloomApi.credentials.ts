import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';
import { API_BASE } from '../nodes/Pixelloom/transport/client';

export class PixelloomApi implements ICredentialType {
	name = 'pixelloomApi';
	displayName = 'Pixelloom API';
	icon: Icon = { light: 'file:pixelloom.light.svg', dark: 'file:pixelloom.dark.svg' };
	documentationUrl = 'https://pixelloom.dev';
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
		},
	];

	authenticate = {
		type: 'generic' as const,
		properties: {
			headers: {
				'X-Api-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	test = {
		request: {
			baseURL: API_BASE,
			url: '/account',
			method: 'GET' as const,
		},
	};
}

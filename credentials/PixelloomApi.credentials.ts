import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class PixelloomApi implements ICredentialType {
	name = 'pixelloomApi';
	displayName = 'Pixelloom API';
	icon: Icon = { light: 'file:pixelloom.light.svg', dark: 'file:pixelloom.dark.svg' };
	documentationUrl = 'https://pixelloom.dev/docs/integrations/n8n';
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description: 'Create a key in the Pixelloom dashboard at https://pixelloom.dev/dashboard',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-Api-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://pixelloom.dev/v1',
			url: '/account',
			method: 'GET',
		},
	};
}

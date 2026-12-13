import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class EasyTranscriberApi implements ICredentialType {
	name = 'easyTranscriberApi';

	displayName = 'EasyTranscriber API';

	icon: Icon = {
		light: 'file:../icons/easytranscriber.svg',
		dark: 'file:../icons/easytranscriber.svg',
	};

	documentationUrl = 'https://www.easytranscriber.com/docs/api#authentication';

	// n8n checks the requesting node before decrypting, even for imported keys.
	restrictToSupportedNodes = true as const;

	hideDomainRestrictionFields = true;

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Your EasyTranscriber API key. It starts with "et_". Create one on the API Keys page of your EasyTranscriber dashboard.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	// GET /credits is free (no credit cost), so testing the credential never spends credits.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://www.easytranscriber.com/api/v1',
			disableFollowRedirect: true,
			maxRedirects: 0,
			url: '/credits',
			method: 'GET',
		},
	};
}

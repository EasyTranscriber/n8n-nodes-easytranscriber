import type { INodeProperties } from 'n8n-workflow';
import { costNotice } from '../../shared/descriptions';

const showForAccount = { resource: ['account'] };
const showForCredits = { resource: ['account'], operation: ['getCredits'] };

export const accountDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showForAccount },
		options: [
			{
				name: 'Get Credits',
				value: 'getCredits',
				action: 'Get developer credit balance',
				description: 'Get the developer credit balance for this API key’s owner',
				routing: { request: { method: 'GET', url: '/credits' } },
			},
		],
		default: 'getCredits',
	},
	costNotice(showForCredits, 'Free: costs no credits.', 'accountCreditsNotice'),
];

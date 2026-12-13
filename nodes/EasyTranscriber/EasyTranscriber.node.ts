import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import { accountDescription } from './resources/account';
import { channelDescription } from './resources/channel';
import { playlistDescription } from './resources/playlist';
import { transcriptDescription } from './resources/transcript';
import { videoDescription } from './resources/video';

export class EasyTranscriber implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'EasyTranscriber',
		name: 'easyTranscriber',
		icon: {
			light: 'file:../../icons/easytranscriber.svg',
			dark: 'file:../../icons/easytranscriber.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Transcribe YouTube, X, Instagram Reels and TikTok videos, summarize text, and search YouTube with EasyTranscriber',
		defaults: {
			name: 'EasyTranscriber',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'easyTranscriberApi',
				required: true,
			},
		],
		requestDefaults: {
			baseURL: 'https://www.easytranscriber.com/api/v1',
			disableFollowRedirect: true,
			maxRedirects: 0,
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Channel', value: 'channel' },
					{ name: 'Playlist', value: 'playlist' },
					{ name: 'Transcript', value: 'transcript' },
					{ name: 'Video', value: 'video' },
				],
				default: 'transcript',
			},
			...transcriptDescription,
			...videoDescription,
			...channelDescription,
			...playlistDescription,
			...accountDescription,
		],
	};
}

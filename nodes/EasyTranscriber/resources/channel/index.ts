import type { INodeProperties } from 'n8n-workflow';
import { channelParameter, costNotice, returnAllAndLimit } from '../../shared/descriptions';

const showForChannel = { resource: ['channel'] };
const showForGet = { resource: ['channel'], operation: ['get'] };
const showForLatest = { resource: ['channel'], operation: ['getLatestVideos'] };
const showForVideos = { resource: ['channel'], operation: ['getVideos'] };
const showForSearch = { resource: ['channel'], operation: ['searchVideos'] };

export const channelDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showForChannel },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get channel',
				description: 'Resolve a channel @handle, URL, or ID to its channel ID, name, and thumbnail',
				routing: { request: { method: 'GET', url: '/youtube/channel/resolve' } },
			},
			{
				name: 'Get Latest Videos',
				value: 'getLatestVideos',
				action: 'Get latest channel videos',
				description: "Get the most recent uploads from the channel's RSS feed, without pagination",
				routing: {
					request: { method: 'GET', url: '/youtube/channel/latest' },
					output: { postReceive: [{ type: 'rootProperty', properties: { property: 'videos' } }] },
				},
			},
			{
				name: 'Get Videos',
				value: 'getVideos',
				action: 'Get channel videos',
				description: 'List the uploads of a channel, with pagination',
				routing: { request: { method: 'GET', url: '/youtube/channel/videos' } },
			},
			{
				name: 'Search Videos',
				value: 'searchVideos',
				action: 'Search videos in channel',
				description: 'Search for videos within one channel',
				routing: { request: { method: 'GET', url: '/youtube/channel/search' } },
			},
		],
		default: 'getLatestVideos',
	},

	// Channel > Get (GET /youtube/channel/resolve)
	costNotice(showForGet, 'Free: costs no credits.', 'channelGetNotice'),
	channelParameter(showForGet),

	// Channel > Get Latest Videos (GET /youtube/channel/latest)
	costNotice(showForLatest, 'Free: costs no credits.', 'channelLatestNotice'),
	channelParameter(showForLatest),

	// Channel > Get Videos (GET /youtube/channel/videos)
	costNotice(
		showForVideos,
		'Costs 1 credit per page of up to 50 videos. The node requests only the pages it needs for the limit.',
		'channelVideosNotice',
	),
	channelParameter(showForVideos),
	...returnAllAndLimit(showForVideos, { rootProperty: 'videos', pageSize: 50 }),

	// Channel > Search Videos (GET /youtube/channel/search)
	costNotice(
		showForSearch,
		'Costs 1 credit per page. Getting 50 results costs 5 credits with full 10-result pages, or more if pages are short.',
		'channelSearchNotice',
	),
	channelParameter(showForSearch),
	{
		displayName: 'Query',
		name: 'query',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. review',
		description: 'Search terms',
		displayOptions: { show: showForSearch },
		routing: { send: { type: 'query', property: 'q' } },
	},
	...returnAllAndLimit(showForSearch, { rootProperty: 'results', pageSize: 10 }),
];

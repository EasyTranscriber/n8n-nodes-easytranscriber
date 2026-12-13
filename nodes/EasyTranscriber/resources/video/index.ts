import type { INodeProperties } from 'n8n-workflow';
import { costNotice, returnAllAndLimit } from '../../shared/descriptions';

const showForVideo = { resource: ['video'] };
const showForSearch = { resource: ['video'], operation: ['search'] };
const showForComments = { resource: ['video'], operation: ['getComments'] };

export const videoDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showForVideo },
		options: [
			{
				name: 'Get Comments',
				value: 'getComments',
				action: 'Get video comments',
				description: 'Get top-level comments of a YouTube video, with the replies YouTube includes',
				routing: { request: { method: 'GET', url: '/youtube/comments' } },
			},
			{
				name: 'Search',
				value: 'search',
				action: 'Search videos or channels',
				description: 'Search YouTube for videos or channels',
				routing: { request: { method: 'GET', url: '/youtube/search' } },
			},
		],
		default: 'search',
	},

	// Video > Search (GET /youtube/search)
	costNotice(
		showForSearch,
		'Costs 1 credit per page. Getting 50 results costs 5 credits with full 10-result pages, or more if pages are short.',
		'videoSearchNotice',
	),
	{
		displayName: 'Query',
		name: 'query',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. n8n tutorial',
		description: 'Search terms',
		displayOptions: { show: showForSearch },
		routing: { send: { type: 'query', property: 'q' } },
	},
	{
		displayName: 'Type',
		name: 'type',
		type: 'options',
		options: [
			{ name: 'Channel', value: 'channel', description: 'Return channels. Video ID is null.' },
			{ name: 'Video', value: 'video', description: 'Return videos' },
		],
		default: 'video',
		description: 'Kind of results to return',
		displayOptions: { show: showForSearch },
		routing: { send: { type: 'query', property: 'type' } },
	},
	...returnAllAndLimit(showForSearch, { rootProperty: 'results', pageSize: 10 }),

	// Video > Get Comments (GET /youtube/comments)
	costNotice(
		showForComments,
		'Costs 1 credit per page of up to 100 comment threads. Comments disabled on the video return an error and the credit is refunded.',
		'videoCommentsNotice',
	),
	{
		displayName: 'Video',
		name: 'video',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. https://www.youtube.com/watch?v=dQw4w9WgXcQ',
		description: 'YouTube video URL (watch, youtu.be, Shorts, or embed) or video ID',
		displayOptions: { show: showForComments },
		routing: { send: { type: 'query', property: 'video' } },
	},
	...returnAllAndLimit(showForComments, {
		rootProperty: 'comments',
		pageSize: 100,
		pageSizeParameter: 'max_results',
	}),
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: showForComments },
		options: [
			{
				displayName: 'Order',
				name: 'order',
				type: 'options',
				options: [
					{ name: 'Relevance', value: 'relevance', description: 'Top comments first' },
					{ name: 'Time', value: 'time', description: 'Newest comments first' },
				],
				default: 'relevance',
				description: 'Order of the comment threads',
				routing: { send: { type: 'query', property: 'order' } },
			},
		],
	},
];

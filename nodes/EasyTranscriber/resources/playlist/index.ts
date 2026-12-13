import type { INodeProperties } from 'n8n-workflow';
import { costNotice, returnAllAndLimit } from '../../shared/descriptions';

const showForPlaylist = { resource: ['playlist'] };
const showForVideos = { resource: ['playlist'], operation: ['getVideos'] };

export const playlistDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showForPlaylist },
		options: [
			{
				name: 'Get Videos',
				value: 'getVideos',
				action: 'Get playlist videos',
				description: 'List the videos in a YouTube playlist, with pagination',
				routing: { request: { method: 'GET', url: '/youtube/playlist/videos' } },
			},
		],
		default: 'getVideos',
	},

	// Playlist > Get Videos (GET /youtube/playlist/videos)
	costNotice(
		showForVideos,
		'Costs 1 credit per page of up to 50 videos. The node requests only the pages it needs for the limit.',
		'playlistVideosNotice',
	),
	{
		displayName: 'Playlist',
		name: 'playlist',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. https://www.youtube.com/playlist?list=PLxxxxxxxxxxxxxxxx',
		description: 'Playlist ID starting with PL, or a playlist URL with a PL list parameter',
		displayOptions: { show: showForVideos },
		routing: { send: { type: 'query', property: 'playlist' } },
	},
	...returnAllAndLimit(showForVideos, { rootProperty: 'videos', pageSize: 50 }),
];

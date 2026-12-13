import type { INodeProperties } from 'n8n-workflow';
import { allowLongRequest, costNotice, summaryLanguageOptions } from '../../shared/descriptions';

const showForTranscript = { resource: ['transcript'] };
const showForGet = { resource: ['transcript'], operation: ['get'] };
const showForSummarize = { resource: ['transcript'], operation: ['summarize'] };

export const transcriptDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showForTranscript },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get transcript',
				description: 'Transcribe a public YouTube, X (Twitter), Instagram Reel or TikTok URL',
				routing: {
					request: { method: 'POST', url: '/transcribe' },
					send: { preSend: [allowLongRequest] },
				},
			},
			{
				name: 'Summarize',
				value: 'summarize',
				action: 'Summarize transcript',
				description: 'Generate a Markdown AI summary from transcript text',
				routing: {
					request: { method: 'POST', url: '/summarize' },
					send: { preSend: [allowLongRequest] },
				},
			},
		],
		default: 'get',
	},

	// Transcript > Get (POST /transcribe)
	costNotice(
		showForGet,
		'X and TikTok (up to 60 minutes) and Instagram Reels (up to 15 minutes, paid subscribers only) cost 1 API credit each, including repeats. YouTube: free when cached, otherwise 1 credit up to 2 hours or 2 credits up to 4 hours.',
		'transcriptGetNotice',
	),
	{
		displayName: 'Video URL',
		name: 'url',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. https://www.youtube.com/watch?v=dQw4w9WgXcQ',
		description:
			'Public YouTube video, X (Twitter) video post, Instagram Reel or TikTok video URL. Use the full link, not a video ID.',
		displayOptions: { show: showForGet },
		routing: { send: { type: 'body', property: 'url' } },
	},

	// Transcript > Summarize (POST /summarize, JSON response)
	costNotice(
		showForSummarize,
		'Costs 1 credit per call, separate from transcription, even when the transcript was cached.',
		'transcriptSummarizeNotice',
	),
	{
		displayName: 'Transcript',
		name: 'transcript',
		type: 'string',
		typeOptions: { rows: 6 },
		required: true,
		default: '',
		placeholder: 'e.g. {{ $json.transcript }}',
		description:
			"Full transcript text to summarize, for example the 'transcript' field returned by Transcript > Get",
		displayOptions: { show: showForSummarize },
		routing: { send: { type: 'body', property: 'transcript' } },
	},
	{
		displayName: 'Summary Language',
		name: 'language',
		type: 'options',
		options: summaryLanguageOptions,
		default: 'Auto',
		description:
			'Language of the summary. It does not translate the transcript itself.',
		displayOptions: { show: showForSummarize },
		routing: { send: { type: 'body', property: 'language' } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: showForSummarize },
		options: [
			{
				displayName: 'Video ID',
				name: 'videoId',
				type: 'string',
				default: '',
				placeholder: 'e.g. dQw4w9WgXcQ',
				description:
					'Saves the summary on your most recent saved transcription of this video in your EasyTranscriber history. It does not fetch the transcript.',
				routing: { send: { type: 'body', property: 'video_id' } },
			},
		],
	},
];

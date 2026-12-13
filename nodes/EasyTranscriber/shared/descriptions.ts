import type {
	DeclarativeRestApiSettings,
	IDataObject,
	IDisplayOptions,
	IExecutePaginationFunctions,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	INodeProperties,
	INodePropertyOptions,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';
import { SUMMARY_LANGUAGES } from './languages';

type Show = NonNullable<IDisplayOptions['show']>;

/**
 * The transcribe and summarize routes may run for up to 300 seconds on the server.
 * n8n's declarative default timeout is also 300 seconds, so a slow but successful
 * (and already billed) response could be cut off. Give these calls 360 seconds,
 * unless the user set a longer timeout under the node's request options.
 */
export async function allowLongRequest(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const minimumTimeout = 360_000;
	if (!requestOptions.timeout || requestOptions.timeout < minimumTimeout) {
		requestOptions.timeout = minimumTimeout;
	}
	return requestOptions;
}

interface PaginationOptions {
	/** Response property holding the result array, e.g. `results` or `videos`. */
	rootProperty: string;
	/** Maximum number of results the endpoint returns per page. */
	pageSize: number;
	/** Query parameter that sets the page size, if the endpoint has one. */
	pageSizeParameter?: string;
}

class PageRequestError extends NodeApiError {
	retryAfterMs = 1000;
}

// Inspect the original headers before n8n turns an HTTP error into a node error.
async function checkPageResponse(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	const { statusCode, headers } = response;
	if (statusCode >= 200 && statusCode < 300) return items;
	const detail = items[0]?.json?.error as IDataObject | undefined;
	const code = detail?.code ?? response.statusMessage ?? 'Request failed';
	const message = `HTTP ${statusCode}: ${code}${detail?.message ? ` — ${detail.message}` : ''}`;
	const error = new PageRequestError(this.getNode(), {}, { httpCode: String(statusCode), message });
	const retryAfter = String(headers['retry-after'] ?? headers['Retry-After'] ?? '').trim();
	if (/^\d+$/.test(retryAfter)) error.retryAfterMs = Number(retryAfter) * 1000;
	else if (Number.isFinite(Date.parse(retryAfter))) {
		error.retryAfterMs = Math.max(0, Date.parse(retryAfter) - Date.now());
	}
	throw error;
}

/**
 * Cursor pagination shared by every paginated EasyTranscriber endpoint: the previous
 * response's `next_page_token` goes back as the `page_token` query parameter. Every page
 * costs 1 credit, so this requests only as many pages as 'Limit' needs, or every page
 * with 'Return All', and stops at a null token or an empty page.
 */
export function paginateByPageToken({ rootProperty, pageSize, pageSizeParameter }: PaginationOptions) {
	return async function (
		this: IExecutePaginationFunctions,
		requestData: DeclarativeRestApiSettings.ResultOptions,
	): Promise<INodeExecutionData[]> {
		const returnAll = this.getNodeParameter('returnAll', false) as boolean;
		const limit = returnAll ? Infinity : (this.getNodeParameter('limit', 50) as number);
		if (!returnAll && (!Number.isSafeInteger(limit) || limit < 1)) {
			throw new NodeOperationError(this.getNode(), 'Limit must be a positive whole number.');
		}
		const items: INodeExecutionData[] = [];
		const startToken = this.getNodeParameter('pageToken', '');
		if (typeof startToken !== 'string') {
			throw new NodeOperationError(
				this.getNode(),
				'Page Token must be a string. Leave it blank to start at the first page.',
			);
		}
		let pageToken = startToken;
		const seen = new Set<string>();

		while (items.length < limit) {
			if (seen.has(pageToken)) {
				items.push({
					json: {
						partial: true,
						next_page_token: null,
						message: 'The API repeated a page token. Pagination stopped to avoid paying for the same page again.',
					},
				});
				break;
			}
			seen.add(pageToken);
			const qs: IDataObject = { ...(requestData.options.qs ?? {}) };
			if (pageToken) qs.page_token = pageToken;
			if (pageSizeParameter) qs[pageSizeParameter] = Math.min(pageSize, limit - items.length);

			for (let retries = 0; ; retries++) {
				try {
					const [page] = await this.makeRoutingRequest({
						...requestData,
						options: { ...requestData.options, qs, ignoreHttpStatusErrors: true },
					});
					const entries = page?.json?.[rootProperty];
					if (!Array.isArray(entries)) {
						throw new NodeOperationError(this.getNode(), `API response is missing the ${rootProperty} array.`);
					}
					for (const entry of entries) {
						if (items.length === limit) break;
						items.push({ json: entry as IDataObject });
					}
					const next = page.json.next_page_token;
					if (!entries.length || typeof next !== 'string' || !next) return items;
					pageToken = next;
					break;
				} catch (error) {
					if (error instanceof PageRequestError && error.httpCode === '429' && retries < 2 && error.retryAfterMs <= 60_000) {
						await sleep(error.retryAfterMs);
						continue;
					}
					if (!items.length) {
						if (error instanceof NodeApiError) {
							throw new NodeApiError(this.getNode(), {}, { httpCode: error.httpCode ?? undefined, message: error.message });
						}
						throw new NodeOperationError(this.getNode(), error instanceof Error ? error : String(error));
					}
					items.push({
						json: {
							partial: true,
							next_page_token: pageToken,
							message: `Pagination stopped: ${error instanceof Error ? error.message : String(error)}`,
						},
					});
					return items;
				}
			}
		}
		return items;
	};
}

export function returnAllAndLimit(show: Show, options: PaginationOptions): INodeProperties[] {
	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			displayOptions: { show },
			default: false,
			description: 'Whether to return all results or only up to a given limit',
			routing: {
				send: { paginate: true },
				output: { postReceive: [checkPageResponse] },
				operations: { pagination: paginateByPageToken(options) },
			},
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			displayOptions: { show: { ...show, returnAll: [false] } },
			typeOptions: { minValue: 1 },
			default: 50,
			description: 'Max number of results to return',
		},
		{
			displayName: 'Page Token',
			name: 'pageToken',
			type: 'string',
			typeOptions: { password: true },
			displayOptions: { show },
			default: '',
			description: 'Leave blank to start at the first page, or enter a next_page_token to resume',
		},
	];
}

export function costNotice(show: Show, text: string, name: string): INodeProperties {
	return {
		displayName: text,
		name,
		type: 'notice',
		default: '',
		displayOptions: { show },
	};
}

const AUTO_LANGUAGE: INodePropertyOptions = {
	name: 'Auto (Source Language)',
	value: 'Auto',
	description: 'Write the summary in the language of the transcript',
};

export const summaryLanguageOptions: INodePropertyOptions[] = [
	AUTO_LANGUAGE,
	...SUMMARY_LANGUAGES.map((language) => ({ name: language, value: language })),
].sort((a, b) => a.name.localeCompare(b.name, 'en'));

export const channelParameter = (show: Show): INodeProperties => ({
	displayName: 'Channel',
	name: 'channel',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. @MrBeast',
	description: 'Channel @handle (with or without @), channel URL, or channel ID starting with UC',
	displayOptions: { show },
	routing: { send: { type: 'query', property: 'channel' } },
});

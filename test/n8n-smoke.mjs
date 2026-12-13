// Real n8n engine smoke test against the offline API mock: no real key, no credits,
// no network beyond 127.0.0.1. It packs the built package with `npm pack`, unpacks it
// where n8n keeps installed community packages in a throwaway user folder, imports
// credentials (fake et_mock keys) and a workflow that runs every
// operation, executes it with the n8n CLI, then checks outputs and the requests the
// mock received.
//
//   npm run build && N8N_BIN=/path/to/n8n npm run test:n8n
//
// Without N8N_BIN it runs `npx --yes n8n@<N8N_VERSION|2.32.5>`, which downloads n8n.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const mockServer = fileURLToPath(new URL('./mock-api-server.mjs', import.meta.url));
const MOCK = 'http://127.0.0.1:15680';
const KEY = 'et_mock_local_only';
const NO_CREDITS_KEY = 'et_mock_no_credits';

// Install the packed npm tarball the way n8n installs a community package: into
// <user folder>/.n8n/nodes/node_modules/<package>, loaded by package.json's `n8n` field.
const userFolder = mkdtempSync(path.join(tmpdir(), '.n8n-smoke-'));
process.on('exit', () => {
	if (!process.env.KEEP_N8N_FOLDER) rmSync(userFolder, { recursive: true, force: true });
	else console.log('n8n user folder kept at', userFolder);
});
const communityModules = path.join(userFolder, '.n8n', 'nodes', 'node_modules');
const installDir = path.join(communityModules, 'n8n-nodes-easytranscriber');
mkdirSync(installDir, { recursive: true });
const pack = spawnSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', userFolder], { cwd: packageDir, encoding: 'utf8' });
assert.equal(pack.status, 0, pack.stderr);
const tarball = path.join(userFolder, JSON.parse(pack.stdout)[0].filename);
assert.equal(spawnSync('tar', ['-xzf', tarball, '-C', installDir, '--strip-components=1']).status, 0);
// Never make the production host configurable. Redirect only the installed test copy.
const productionApi = 'https://www.easytranscriber.com/api/v1';
const dist = path.join(installDir, 'dist');
let patched = 0;
for (const file of readdirSync(dist, { recursive: true }).filter(name => name.endsWith('.js'))) {
	const installed = path.join(dist, file);
	const source = readFileSync(installed, 'utf8');
	if (!source.includes(productionApi)) continue;
	writeFileSync(installed, source.replaceAll(productionApi, `${MOCK}/api/v1`));
	patched++;
}
assert.ok(patched, 'packed node must contain the fixed production API URL');
writeFileSync(path.join(userFolder, '.n8n', 'nodes', 'package.json'), JSON.stringify({ name: 'installed-nodes', private: true }));
// No n8n-workflow copy is installed next to the package: n8n must supply the peer dependency.

const env = {
	PATH: process.env.PATH,
	HOME: userFolder,
	N8N_USER_FOLDER: userFolder,
	N8N_DIAGNOSTICS_ENABLED: 'false',
	N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
	N8N_RUNNERS_ENABLED: 'false',
	N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS: 'false',
	N8N_LOG_LEVEL: 'info',
	DB_SQLITE_POOL_SIZE: '1',
};
const n8nCommand = process.env.N8N_BIN
	? [process.env.N8N_BIN]
	: ['npx', '--yes', `n8n@${process.env.N8N_VERSION ?? '2.32.5'}`];
function n8nRaw(...args) {
	return spawnSync(n8nCommand[0], [...n8nCommand.slice(1), ...args], { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}
function n8n(...args) {
	const result = n8nRaw(...args);
	if (result.status !== 0 || process.env.DEBUG_N8N) {
		const message = `n8n ${args.join(' ')} exited ${result.status}:\n${result.stdout}\n${result.stderr}`;
		if (result.status !== 0) throw new Error(message);
		console.error(message);
	}
	return result.stdout;
}

let id = 0;
const node = (name, parameters, extra = {}) => ({
	id: `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`,
	name,
	type: 'n8n-nodes-easytranscriber.easyTranscriber',
	typeVersion: 1,
	position: [400, id * 120],
	parameters,
	credentials: { easyTranscriberApi: { id: extra.credentialId ?? 'etMockCred000001', name: 'EasyTranscriber mock' } },
	...(extra.onError ? { onError: extra.onError } : {}),
});
const continued = { onError: 'continueRegularOutput' };
const paginationCases = [
	['@page402', [null, 'p50'], 50, 'p50'],
	['@page503', [null, 'p50'], 50, 'p50'],
	['@persistent429', [null, 'p50', 'p50', 'p50'], 50, 'p50'],
	['@recover429', [null, 'p50', 'p50', 'p100'], 120],
	['@cycle', [null, 'p50'], 100, null],
];
const resumeCases = [
	[{ resource: 'video', operation: 'search', query: 'resume' }, '/youtube/search', 'q', 'p10', 'video_id', 'res00000011'],
	[{ resource: 'video', operation: 'getComments', video: 'resume00001' }, '/youtube/comments', 'video', 'p100', 'text', 'Comment 101'],
	[{ resource: 'channel', operation: 'getVideos', channel: '@resume' }, '/youtube/channel/videos', 'channel', 'p50', 'video_id', 'vid00000051'],
	[{ resource: 'channel', operation: 'searchVideos', channel: '@resume', query: 'resume' }, '/youtube/channel/search', 'channel', 'p10', 'video_id', 'res00000011'],
	[{ resource: 'playlist', operation: 'getVideos', playlist: 'PLresume' }, '/youtube/playlist/videos', 'playlist', 'p50', 'video_id', 'vid00000051'],
];
const invalidTokens = { null: '={{ null }}', missing: '={{ $json.next_page_token }}', numeric: '={{ 123 }}' };
const socialUrls = {
	X: 'https://x.com/example/status/1345678901234567890',
	Instagram: 'https://www.instagram.com/reel/MockReel123/',
	TikTok: 'https://www.tiktok.com/@example/video/7356789012345678901',
};
const nodes = [
	node('Get credits', { resource: 'account', operation: 'getCredits' }),
	...Object.entries(socialUrls).map(([name, url]) => node(name, { resource: 'transcript', operation: 'get', url })),
	node('Invalid key', { resource: 'video', operation: 'search', query: 'unauthorized' }, { ...continued, credentialId: 'etMockCred000003' }),
	node('Get transcript', { resource: 'transcript', operation: 'get', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
	node('Get cached transcript', { resource: 'transcript', operation: 'get', url: 'https://youtu.be/cached00001' }),
	node('Summarize', { resource: 'transcript', operation: 'summarize', transcript: 'Mock transcript text to summarize.', language: 'Japanese', options: { videoId: 'dQw4w9WgXcQ' } }),
	node('Summarize auto', { resource: 'transcript', operation: 'summarize', transcript: 'Another transcript.' }),
	node('Search videos', { resource: 'video', operation: 'search', query: 'n8n tutorial', limit: 15 }),
	node('Search short pages', { resource: 'video', operation: 'search', query: 'short pages', limit: 50 }),
	node('Search channels all', { resource: 'video', operation: 'search', query: 'cooking', type: 'channel', returnAll: true }),
	node('Get comments', { resource: 'video', operation: 'getComments', video: 'dQw4w9WgXcQ', limit: 30, options: { order: 'time' } }),
	node('Get all comments', { resource: 'video', operation: 'getComments', video: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', returnAll: true }),
	node('Resolve channel', { resource: 'channel', operation: 'get', channel: '@mockchannel' }),
	node('Latest channel videos', { resource: 'channel', operation: 'getLatestVideos', channel: '@mockchannel' }),
	node('Channel videos', { resource: 'channel', operation: 'getVideos', channel: '@mockchannel' }),
	node('All channel videos', { resource: 'channel', operation: 'getVideos', channel: '@mockchannel', returnAll: true }),
	node('Search channel', { resource: 'channel', operation: 'searchVideos', channel: '@mockchannel', query: 'review', limit: 5 }),
	node('Playlist videos all', { resource: 'playlist', operation: 'getVideos', playlist: 'https://www.youtube.com/playlist?list=PLmock123', returnAll: true }),
	node('No credits', { resource: 'transcript', operation: 'get', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, { credentialId: 'etMockCred000002', onError: 'continueRegularOutput' }),
	node('Unknown channel', { resource: 'channel', operation: 'get', channel: '@missing' }, { onError: 'continueRegularOutput' }),
	...paginationCases.map(([channel]) => node(channel, { resource: 'channel', operation: 'getVideos', channel, returnAll: true })),
	...resumeCases.map(([params, endpoint, , pageToken]) => node(`Resume ${endpoint}`, { ...params, pageToken, limit: 1 })),
	...Object.entries(invalidTokens).map(([kind, pageToken]) => node(`Token ${kind}`, { resource: 'video', operation: 'search', query: `invalid-${kind}`, pageToken }, continued)),
	node('Fractional limit', { resource: 'video', operation: 'search', query: 'fractional', limit: '={{ 1.5 }}' }, continued),
	node('Busy search', { resource: 'video', operation: 'search', query: 'busy' }, continued),
	node('Disabled comments', { resource: 'video', operation: 'getComments', video: 'disabled001' }, continued),
	node('Silent transcript', { resource: 'transcript', operation: 'get', url: 'https://youtu.be/silent00001' }, continued),
	node('Cross-origin redirect', { resource: 'channel', operation: 'get', channel: '@redirect' }, continued),
	{
		...node('Generic credential reuse', {
			authentication: 'predefinedCredentialType',
			nodeCredentialType: 'easyTranscriberApi',
			url: `${MOCK}/api/v1/credits`,
		}, continued),
		type: 'n8n-nodes-base.httpRequest',
		typeVersion: 4.2,
	},
];
const trigger = { id: '00000000-0000-4000-8000-000000000000', name: 'Start', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} };
// Not connected and never executed: n8n refuses to build a workflow with an unknown node
// type, so this only proves n8n generated the AI-agent tool variant from usableAsTool.
const toolVariant = {
	...node('EasyTranscriber tool variant', { resource: 'account', operation: 'getCredits' }),
	type: 'n8n-nodes-easytranscriber.easyTranscriberTool',
};
const workflow = {
	id: 'etNodeSmoke00001',
	name: 'OFFLINE ONLY - EasyTranscriber node smoke',
	active: false,
	nodes: [trigger, ...nodes, toolVariant],
	connections: { Start: { main: [nodes.map((n) => ({ node: n.name, type: 'main', index: 0 }))] } },
	settings: { executionOrder: 'v1' },
	pinData: {},
};
const credentials = [
	{ id: 'etMockCred000001', name: 'EasyTranscriber mock', type: 'easyTranscriberApi', data: { apiKey: KEY } },
	{ id: 'etMockCred000002', name: 'EasyTranscriber mock (no credits)', type: 'easyTranscriberApi', data: { apiKey: NO_CREDITS_KEY } },
	{ id: 'etMockCred000003', name: 'Invalid key', type: 'easyTranscriberApi', data: { apiKey: 'et_mock_invalid' } },
];
writeFileSync(path.join(userFolder, 'workflow.json'), JSON.stringify(workflow, null, 2));
writeFileSync(path.join(userFolder, 'credentials.json'), JSON.stringify(credentials, null, 2));

const servers = [];
async function startServer(script, overrides) {
	const child = spawn(process.execPath, [script], { env: { ...process.env, ...overrides }, stdio: ['ignore', 'pipe', 'inherit'] });
	servers.push(child);
	return await new Promise((resolve, reject) => {
		child.stdout.on('data', chunk => {
			if (String(chunk).includes('listening')) resolve(String(chunk));
		});
		child.on('error', reject);
		child.on('exit', code => reject(new Error(`${script} exited (${code})`)));
	});
}

try {
	const receiver = (await startServer(mockServer, { MOCK_PORT: '0' })).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
	await startServer(mockServer, { MOCK_PORT: '15680', MOCK_REDIRECT_TARGET: `${receiver}/api/v1/credits` });
	await fetch(`${MOCK}/api-log`, { method: 'DELETE' });
	n8n('import:credentials', `--input=${path.join(userFolder, 'credentials.json')}`);
	n8n('import:workflow', `--input=${path.join(userFolder, 'workflow.json')}`);
	const stdout = n8n('execute', `--id=${workflow.id}`, '--rawOutput');
	if (!stdout.includes('{')) throw new Error(`n8n execute printed no JSON:\n${stdout}`);
	const execution = JSON.parse(stdout.slice(stdout.indexOf('{')));
	assert.equal(execution.data.resultData.error, undefined);
	const runData = execution.data.resultData.runData;
	const out = (name) => {
		const run = runData[name]?.[0];
		assert.ok(run, `node "${name}" did not run`);
		return run.data.main[0].map((item) => item.json);
	};
	const requests = (await (await fetch(`${MOCK}/api-log`)).json()).requests;
	const calls = (p) => requests.filter((r) => r.path === p);
	assert.ok(requests.every((r) => r.bearer), 'every request must send Authorization: Bearer et_...');

	assert.deepEqual(out('Get credits'), [{ balance: 42 }]);
	// The imported credential has no domain settings. Only the dedicated node
	// above may use it; even targeting the same URL does not grant generic access.
	assert.match(out('Generic credential reuse')[0].error.message, /credential type .*restricted to specific nodes/i);
	assert.equal(calls('/credits').length, 1);

	const [transcript] = out('Get transcript');
	assert.deepEqual(Object.keys(transcript).sort(), ['cached', 'credits_used', 'method', 'transcript', 'video_id', 'video_title']);
	assert.equal(transcript.video_id, 'dQw4w9WgXcQ');
	assert.equal(transcript.credits_used, 1);
	assert.deepEqual(out('Get cached transcript')[0].credits_used, 0);
	assert.ok(calls('/transcribe').every((r) => r.method === 'POST' && Object.keys(r.body).join() === 'url'));

	assert.deepEqual(out('Summarize'), [{ summary: '## Summary (Japanese)\n\nMock transcript text to summarize.', video_id: 'dQw4w9WgXcQ', credits_used: 1 }]);
	assert.equal(out('Summarize auto')[0].video_id, null);
	const summarizeBodies = calls('/summarize').map((r) => r.body);
	assert.deepEqual(summarizeBodies.find((b) => b.language === 'Japanese'), { transcript: 'Mock transcript text to summarize.', language: 'Japanese', video_id: 'dQw4w9WgXcQ' });
	assert.deepEqual(summarizeBodies.find((b) => b.language === 'Auto'), { transcript: 'Another transcript.', language: 'Auto' });
	assert.ok(calls('/summarize').every((r) => r.query.stream === undefined), 'summaries must use the JSON response');

	// Limit 15 over 10-result pages: exactly 2 requests (2 credits), 15 items.
	assert.equal(out('Search videos').length, 15);
	const searches = calls('/youtube/search').filter((r) => r.query.q === 'n8n tutorial');
	assert.deepEqual(searches.map((r) => r.query.page_token ?? null), [null, 'p10']);
	assert.ok(searches.every((r) => r.query.type === 'video'));
	assert.equal(out('Search short pages').length, 50);
	const shortPages = calls('/youtube/search').filter(r => r.query.q === 'short pages');
	assert.deepEqual(shortPages.map(r => r.query.page_token ?? null), [null, 'p9', 'p18', 'p27', 'p36', 'p45']);
	// Return All: every page (25 results over 3 pages), video_id null for channel results.
	const channels = out('Search channels all');
	assert.equal(channels.length, 25);
	assert.ok(channels.every((c) => c.video_id === null));
	assert.equal(calls('/youtube/search').filter((r) => r.query.type === 'channel').length, 3);

	assert.equal(out('Get comments').length, 30);
	const limitedComments = calls('/youtube/comments').filter((r) => r.query.order === 'time');
	assert.deepEqual(limitedComments.map((r) => r.query.max_results), ['30'], 'limit 30 fits one page: 1 credit');
	assert.equal(out('Get all comments').length, 130);
	assert.deepEqual(calls('/youtube/comments').filter((r) => r.query.video.startsWith('https://')).map((r) => r.query.max_results), ['100', '100']);

	assert.deepEqual(Object.keys(out('Resolve channel')[0]).sort(), ['channel_id', 'handle', 'name', 'subscribers', 'thumbnail']);
	assert.equal(out('Latest channel videos').length, 15);
	assert.equal(out('Channel videos').length, 50, 'default limit 50 = one page');
	assert.equal(out('All channel videos').length, 120);
	assert.equal(calls('/youtube/channel/videos').filter(r => r.query.channel === '@mockchannel').length, 1 + 3);
	assert.equal(out('Search channel').length, 5);
	assert.equal(calls('/youtube/channel/search').filter(r => r.query.channel === '@mockchannel').length, 1);
	const playlist = out('Playlist videos all');
	assert.equal(playlist.length, 60);
	assert.deepEqual(Object.keys(playlist[0]).sort(), ['published_at', 'thumbnail', 'title', 'video_id']);
	assert.equal(calls('/youtube/playlist/videos').filter(r => r.query.playlist === 'https://www.youtube.com/playlist?list=PLmock123').length, 2);

	for (const [channel, cursors, count, resume] of paginationCases) {
		const rows = out(channel);
		assert.deepEqual(calls('/youtube/channel/videos').filter(r => r.query.channel === channel).map(r => r.query.page_token ?? null), cursors, channel);
		assert.deepEqual(rows.slice(0, count), out('All channel videos').slice(0, count), channel);
		assert.equal(rows.length, count + Number(resume !== undefined), channel);
		if (resume !== undefined) {
			assert.equal(rows[count].partial, true, channel);
			assert.equal(rows[count].next_page_token, resume, channel);
			assert.ok(rows[count].message, channel);
		}
	}
	for (const [params, endpoint, key, token, field, value] of resumeCases) {
		const matching = calls(endpoint).filter(r => r.query[key] === params[key === 'q' ? 'query' : key]);
		assert.deepEqual(matching.map(r => r.query.page_token), [token], endpoint);
		const rows = out(`Resume ${endpoint}`);
		assert.equal(rows.length, 1, endpoint);
		assert.equal(rows[0][field], value, endpoint);
	}
	for (const kind of Object.keys(invalidTokens)) {
		assert.match(out(`Token ${kind}`)[0].error, /page token/i);
		assert.ok(!requests.some(r => r.query.q === `invalid-${kind}`), `${kind} token must not send an API request`);
	}
	assert.match(out('Fractional limit')[0].error, /limit/i);
	assert.equal(calls('/youtube/search').filter(r => r.query.q === 'fractional').length, 0);
	assert.match(out('Busy search')[0].error, /429.*Rate limit exceeded/);
	assert.equal(calls('/youtube/search').filter(r => r.query.q === 'busy').length, 3);
	assert.match(out('Disabled comments')[0].error, /403.*disabled/i);
	assert.match(out('Silent transcript')[0].error, /422|unprocessable|could not be processed|no speech/i);
	assert.match(out('Cross-origin redirect')[0].error, /302|moved|redirect|found/i);
	assert.equal(calls('/youtube/channel/resolve').filter(r => r.query.channel === '@redirect').length, 1);
	assert.deepEqual((await (await fetch(`${receiver}/api-log`)).json()).requests, [], 'redirect must not be followed, even without credentials');

	// With 'Continue (using regular output)', failed items carry n8n's error message.
	const noCredits = runData['No credits'][0].data.main[0][0].json;
	assert.match(noCredits.error, /Payment required/);
	const unknownChannel = runData['Unknown channel'][0].data.main[0][0].json;
	assert.match(unknownChannel.error, /could not be found/);
	assert.equal(calls('/transcribe').length, 4 + Object.keys(socialUrls).length);
	for (const [name, url] of Object.entries(socialUrls)) {
		assert.equal(calls('/transcribe').filter(r => r.body.url === url).length, 1, name);
		assert.deepEqual(out(name), [{ video_id: 'audio_mock00000001', video_title: 'Mock social video', transcript: 'Social transcript.', method: 'deepgram', cached: false, credits_used: 1 }]);
	}
	assert.match(out('Invalid key')[0].error, /401.*unauthorized/i);
	assert.equal(calls('/youtube/search').filter(r => r.query.q === 'unauthorized').length, 1);

	// Default error handling stops the workflow; the API's own message becomes the
	// error description shown in the n8n editor.
	const failing = {
		...workflow,
		id: 'etNodeSmoke00002',
		name: 'OFFLINE ONLY - EasyTranscriber node error',
		nodes: [trigger, { ...nodes.find((n) => n.name === 'No credits'), onError: undefined }],
		connections: { Start: { main: [[{ node: 'No credits', type: 'main', index: 0 }]] } },
	};
	writeFileSync(path.join(userFolder, 'failing.json'), JSON.stringify(failing, null, 2));
	n8n('import:workflow', `--input=${path.join(userFolder, 'failing.json')}`);
	const failed = n8nRaw('execute', `--id=${failing.id}`, '--rawOutput');
	const failedOutput = failed.stdout + failed.stderr;
	assert.match(failedOutput, /Payment required - perhaps check your payment details\?/);
	assert.match(failedOutput, /Not enough credits\. Upgrade your plan at \/pricing\/developer\./);
	const afterFailure = (await (await fetch(`${MOCK}/api-log`)).json()).requests;
	assert.deepEqual(afterFailure.slice(requests.length).map(r => r.path), ['/transcribe'], '402 must not be retried');

	// The README's example workflow, exactly as published, with the mock credential selected.
	const readme = readFileSync(path.join(packageDir, 'README.md'), 'utf8');
	const exampleJson = readme.split('<!-- example-workflow:start -->')[1].split('<!-- example-workflow:end -->')[0].replace(/^\s*```json|```\s*$/g, '');
	const example = JSON.parse(exampleJson);
	example.id = 'etNodeSmoke00003';
	for (const n of example.nodes) {
		if (n.type.startsWith('n8n-nodes-easytranscriber.')) n.credentials = { easyTranscriberApi: { id: 'etMockCred000001', name: 'EasyTranscriber mock' } };
	}
	writeFileSync(path.join(userFolder, 'example.json'), JSON.stringify(example, null, 2));
	n8n('import:workflow', `--input=${path.join(userFolder, 'example.json')}`);
	const exampleOut = n8n('execute', `--id=${example.id}`, '--rawOutput');
	const exampleRun = JSON.parse(exampleOut.slice(exampleOut.indexOf('{'))).data.resultData.runData;
	const [exampleSummary, ...extra] = exampleRun['Summarize transcript'][0].data.main[0].map((i) => i.json);
	assert.equal(extra.length, 0);
	assert.match(exampleSummary.summary, /^## Summary \(English\)\n\nMock transcript for dQw4w9WgXcQ/);
	assert.equal(exampleSummary.video_id, 'dQw4w9WgXcQ');
	assert.equal(exampleSummary.credits_used, 1);
	const finalLog = (await (await fetch(`${MOCK}/api-log`)).json()).requests;
	assert.deepEqual(finalLog.slice(afterFailure.length).map((r) => r.path), ['/transcribe', '/summarize']);
	assert.deepEqual(finalLog.at(-1).body, { transcript: 'Mock transcript for dQw4w9WgXcQ. Second sentence.', language: 'English', video_id: 'dQw4w9WgXcQ' });

	console.log('n8n engine:', n8n('--version').trim());
	console.log(`OK: ${nodes.length} node cases executed in n8n against the mock; ${finalLog.length} mock API requests, all with Bearer et_ auth.`);
	console.log('Continue-on-fail items:', JSON.stringify(noCredits), JSON.stringify(unknownChannel));
	console.log('Stop-on-error run exit code:', failed.status, '- message and API description both present.');
	console.log('README example workflow: Get transcript -> Summarize transcript ran and returned the expected summary.');
	console.log('Mock server:', path.relative(packageDir, mockServer));
} finally {
	for (const child of servers) child.kill();
}

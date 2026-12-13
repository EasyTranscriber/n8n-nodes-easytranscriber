// Static contract check: every operation of the built node must map to a real public
// endpoint in the EasyTranscriber OpenAPI file, with matching parameter names.
// Run after `pnpm run build`. Set OPENAPI to override the deployed specification.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(root + 'package.json', 'utf8'));

async function loadOpenApi() {
	const source = process.env.OPENAPI ?? 'https://www.easytranscriber.com/openapi-complete.json';
	console.log('OpenAPI source:', source);
	if (/^https?:/.test(source)) return (await fetch(source)).json();
	return JSON.parse(readFileSync(source, 'utf8'));
}
const openapi = await loadOpenApi();
const deref = (value) => (value && value.$ref ? deref(value.$ref.split('/').slice(1).reduce((o, k) => o[k], openapi)) : value);

// package.json requirements from the n8n community-node docs
assert.match(pkg.name, /^n8n-nodes-/);
assert.ok(pkg.keywords.includes('n8n-community-node-package'));
assert.equal(pkg.license, 'MIT');
assert.equal(pkg.homepage, 'https://www.easytranscriber.com/api');
assert.deepEqual(pkg.files, ['dist']);
assert.equal(pkg.dependencies, undefined, 'verified community nodes must not have runtime dependencies');
assert.deepEqual(pkg.peerDependencies, { 'n8n-workflow': '*' });
for (const file of [...pkg.n8n.nodes, ...pkg.n8n.credentials]) assert.ok(existsSync(root + file), `${file} missing; run npm run build`);
assert.ok(existsSync(root + 'dist/icons/easytranscriber.svg'));

const { EasyTranscriber } = require(root + pkg.n8n.nodes[0]);
const { EasyTranscriberApi } = require(root + pkg.n8n.credentials[0]);
const description = new EasyTranscriber().description;
const codex = JSON.parse(readFileSync(root + pkg.n8n.nodes[0].replace(/\.js$/, '.json'), 'utf8'));
assert.equal(codex.node, `${pkg.name}.${description.name}`);
const credential = new EasyTranscriberApi();
assert.equal(description.usableAsTool, true);
assert.deepEqual(description.credentials.map((c) => c.name), [credential.name]);

// Credential: Authorization: Bearer <key>, tested against the free GET /credits endpoint.
assert.equal(credential.authenticate.properties.headers.Authorization, '=Bearer {{$credentials.apiKey}}');
assert.equal(credential.properties.find((p) => p.name === 'apiKey').typeOptions.password, true);
assert.ok(!credential.properties.some((p) => p.name === 'baseUrl'));
for (const request of [description.requestDefaults, credential.test.request]) {
	assert.equal(request.baseURL, 'https://www.easytranscriber.com/api/v1');
}
assert.equal(credential.test.request.url, '/credits');

const props = description.properties;
const visible = (p, resource, operation) => {
	const show = p.displayOptions?.show ?? {};
	return (!show.resource || show.resource.includes(resource)) && (!show.operation || show.operation.includes(operation));
};
const resources = props.find((p) => p.name === 'resource').options.map((o) => o.value);
const covered = new Set();
let operationCount = 0;

for (const resource of resources) {
	const operationProp = props.find((p) => p.name === 'operation' && p.displayOptions.show.resource.includes(resource));
	for (const operation of operationProp.options) {
		operationCount++;
		const { method, url } = operation.routing.request;
		const path = '/api/v1' + url;
		const spec = openapi.paths[path]?.[method.toLowerCase()];
		assert.ok(spec, `${resource}/${operation.value}: ${method} ${path} is not in the OpenAPI file`);
		assert.deepEqual(spec.security ?? openapi.security, [{ ApiKeyAuth: [] }]);
		covered.add(`${method} ${path}`);
		assert.match(operation.action, /^[A-Z][a-z]/, 'action must be sentence case');

		const queryParams = new Map((spec.parameters ?? []).map(deref).filter((p) => p.in === 'query').map((p) => [p.name, p]));
		const bodySchema = deref(spec.requestBody?.content['application/json'].schema);
		const sent = { query: new Map(), body: new Map() };
		const fields = props.filter((p) => p.name !== 'operation' && p.name !== 'resource' && visible(p, resource, operation.value));
		for (const field of fields.flatMap((p) => (p.type === 'collection' ? p.options : [p]))) {
			const send = field.routing?.send;
			if (send?.property) sent[send.type === 'body' ? 'body' : 'query'].set(send.property, field);
			if (field.name === 'returnAll') {
				assert.ok(queryParams.has('page_token'), `${path} has no page_token but the node paginates it`);
				assert.equal(typeof field.routing.operations.pagination, 'function');
			}
		}
		if (method === 'GET') assert.equal(sent.body.size, 0);
		for (const [name, field] of sent.query) {
			assert.ok(queryParams.has(name), `${path}: query parameter "${name}" is not in the OpenAPI file`);
			if (queryParams.get(name).required) assert.equal(field.required, true, `${path}: "${name}" must be required`);
		}
		for (const [name, param] of queryParams) {
			if (param.required) assert.ok(sent.query.has(name), `${path}: required "${name}" is never sent`);
		}
		for (const [name, field] of sent.body) {
			assert.ok(bodySchema.properties[name], `${path}: body field "${name}" is not in the OpenAPI schema`);
			if (bodySchema.required?.includes(name)) assert.equal(field.required, true);
		}
		for (const name of bodySchema?.required ?? []) assert.ok(sent.body.has(name), `${path}: required body field "${name}" is never sent`);
		// Summaries use the non-streaming JSON response: the node never sends stream=true.
		assert.ok(!sent.query.has('stream'));
	}
}

// Summary languages: exactly "Auto" plus the 65 display names of the SummaryLanguage enum.
const language = props.find((p) => p.name === 'language');
const enumValues = openapi.components.schemas.SummaryLanguage.enum;
assert.equal(enumValues.length, 66);
assert.deepEqual(language.options.map((o) => o.value).sort(), [...enumValues].sort());
assert.equal(language.default, 'Auto');

assert.equal(covered.size, 10, 'expected ten distinct supported endpoints');
assert.equal(operationCount, covered.size, 'operations must not duplicate an endpoint');

console.log(`OK: ${operationCount} operations across ${resources.length} resources map to ${covered.size} public OpenAPI endpoints; ${language.options.length} summary language options; credential test uses the free GET /api/v1/credits.`);

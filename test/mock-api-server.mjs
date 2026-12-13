// Local mock of the EasyTranscriber REST API for test/n8n-smoke.mjs.
//   node test/mock-api-server.mjs        (port 15680, or MOCK_PORT)
// Serves /api/v1/* from test/api-mock.mjs, GET /api-log (requests received) and
// DELETE /api-log (clear). Listens on 127.0.0.1 only.
import http from 'node:http';
import { apiLog, handleApiRequest, resetApiLog } from './api-mock.mjs';

const port = Number(process.env.MOCK_PORT ?? 15680);

const server = http
	.createServer(async (request, response) => {
		const url = new URL(request.url, `http://127.0.0.1:${port}`);
		let status = 404;
		let body = { error: { code: 'not_found', message: 'Unknown mock path' } };
		let headers = {};
		if (url.pathname.startsWith('/api/v1/')) {
			let text = '';
			for await (const chunk of request) text += chunk.toString();
			({ status, body, headers } = handleApiRequest(request.method, url, request.headers, text));
		} else if (url.pathname === '/api-log') {
			if (request.method === 'DELETE') resetApiLog();
			status = 200;
			body = { requests: apiLog() };
			// Close the socket: the test polls this between long n8n runs, past keep-alive.
			headers = { Connection: 'close' };
		}
		response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
		response.end(JSON.stringify(body));
	})
	.listen(port, '127.0.0.1', () => console.log(`EasyTranscriber API mock listening on http://127.0.0.1:${server.address().port}`));

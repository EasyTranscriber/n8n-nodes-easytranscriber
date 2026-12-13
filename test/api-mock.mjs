// Offline stand-in for the public EasyTranscriber REST API (/api/v1), used to exercise this
// n8n community node without real keys or credits. Shapes follow the EasyTranscriber OpenAPI
// file: plain JSON success bodies (no `data` envelope) and {error: {code, message}} errors.
// Deterministic fixtures; no network access. Served by test/mock-api-server.mjs.
import { readFileSync } from 'node:fs';

// "Auto" plus the 65 display names from the node source (test/check-description.mjs checks
// that list against the OpenAPI SummaryLanguage enum).
const languageSource = readFileSync(new URL('../nodes/EasyTranscriber/shared/languages.ts', import.meta.url), 'utf8');
const SUMMARY_LANGUAGES = ['Auto', ...[...languageSource.matchAll(/^\t'([^']+)',$/gm)].map((m) => m[1])];
if (SUMMARY_LANGUAGES.length !== 66) throw new Error('Could not read the 65 summary languages');

// Keys the mock understands. Any other et_ key behaves like a funded account.
export const MOCK_KEYS = { ok: 'et_mock_local_only', noCredits: 'et_mock_no_credits', rateLimited: 'et_mock_rate_limited' };

const log = [];
export const apiLog = () => log.slice();
export const resetApiLog = () => { log.length = 0; };

const error = (status, code, message, headers = {}) => ({ status, headers, body: { error: { code, message } } });
const ok = body => ({ status: 200, headers: {}, body });

function extractVideoId(value) {
  return /^(?:https?:\/\/)?(?:(?:www\.)?youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(value)?.[1] ?? null;
}

function extractPlaylistId(value) {
  const text = value.trim();
  if (/^PL[\w-]+$/.test(text)) return text;
  try {
    const id = new URL(text.startsWith('http') ? text : `https://${text}`).searchParams.get('list');
    return id && /^PL[\w-]+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// Cursor pagination over a fixed list: page_token is "p<offset>".
function page(items, pageToken, size) {
  const offset = pageToken ? Number(String(pageToken).replace(/^p/, '')) : 0;
  if (!Number.isInteger(offset) || offset < 0) return null;
  const slice = items.slice(offset, offset + size);
  const next = offset + size < items.length ? 'p' + (offset + size) : null;
  return { slice, next };
}

const channelId = 'UC' + 'mockchannel0000000000a'.slice(0, 22);
const videos = count => Array.from({ length: count }, (_, i) => ({
  video_id: 'vid' + String(i + 1).padStart(8, '0'), title: 'Mock video ' + (i + 1),
  published_at: '2026-01-' + String((i % 28) + 1).padStart(2, '0') + 'T12:00:00Z',
  thumbnail: i % 7 === 0 ? null : 'https://i.ytimg.com/vi/vid' + (i + 1) + '/hqdefault.jpg',
}));
const searchResults = (count, type) => Array.from({ length: count }, (_, i) => ({
  video_id: type === 'channel' ? null : 'res' + String(i + 1).padStart(8, '0'),
  channel_id: channelId, title: (type === 'channel' ? 'Mock channel ' : 'Mock result ') + (i + 1),
  channel: 'Mock Channel', published_at: '2026-02-01T10:00:00Z', thumbnail: null,
}));
const comments = Array.from({ length: 130 }, (_, i) => ({
  author: 'viewer' + (i + 1), text: 'Comment ' + (i + 1), likes: i, published_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z', reply_count: i % 3,
  replies: i % 3 ? [{ author: 'reply' + i, text: 'Reply', likes: 0, published_at: '2026-03-02T00:00:00Z', updated_at: '2026-03-02T00:00:00Z' }] : [],
}));

function route(method, path, query, body, key) {
  const paid = () => key === MOCK_KEYS.noCredits ? error(402, 'insufficient_credits', 'Not enough credits. Upgrade your plan at /pricing/developer.') : null;
  switch (`${method} ${path}`) {
    case 'GET /credits':
      return ok({ balance: key === MOCK_KEYS.noCredits ? 0 : 42 });
    case 'POST /transcribe': {
      if (!body || typeof body.url !== 'string' || !body.url) return error(400, 'invalid_request', 'Missing required field: url');
      const social = /^https:\/\/(?:x\.com\/\w+\/status\/\d+|www\.instagram\.com\/reel\/[\w-]+\/|www\.tiktok\.com\/@\w+\/video\/\d+)$/.test(body.url);
      if (social) {
        const denied = paid(); if (denied) return denied;
        return ok({ video_id: 'audio_mock00000001', video_title: 'Mock social video', transcript: 'Social transcript.', method: 'deepgram', cached: false, credits_used: 1 });
      }
      const videoId = extractVideoId(body.url);
      if (!videoId) return error(400, 'invalid_request', 'Unsupported video URL');
      if (videoId === 'silent00001') return error(422, 'no_speech_detected', 'No speech detected in the video.');
      if (videoId === 'cached00001') return ok({ video_id: videoId, video_title: 'Cached mock video', transcript: 'Cached transcript text.', method: 'yt-dlp', cached: true, credits_used: 0 });
      const denied = paid(); if (denied) return denied;
      const long = videoId === 'long0000001';
      return ok({ video_id: videoId, video_title: long ? null : 'Mock video ' + videoId, transcript: 'Mock transcript for ' + videoId + '. Second sentence.', method: 'innertube', cached: false, credits_used: long ? 2 : 1 });
    }
    case 'POST /summarize': {
      if (!body || typeof body.transcript !== 'string' || !body.transcript) return error(400, 'invalid_request', 'Missing required field: transcript');
      const denied = paid(); if (denied) return denied;
      const language = SUMMARY_LANGUAGES.includes(body.language) ? body.language : 'Auto';
      return ok({ summary: '## Summary (' + language + ')\n\n' + body.transcript.slice(0, 40), video_id: body.video_id ?? null, credits_used: 1 });
    }
    case 'GET /youtube/search': {
      if (!query.get('q')) return error(400, 'invalid_request', 'Missing required parameter: q');
      const type = query.get('type') ?? 'video';
      if (type !== 'channel' && type !== 'video') return error(400, 'invalid_request', 'Invalid type parameter.');
      if (query.get('q') === 'busy') return error(429, 'rate_limited', 'Rate limit exceeded.', { 'Retry-After': '0' });
      const denied = paid(); if (denied) return denied;
      const shortPages = query.get('q') === 'short pages';
      const p = page(searchResults(shortPages ? 60 : 25, type), query.get('page_token'), shortPages ? 9 : 10);
      if (!p) return error(400, 'invalid_request', 'Invalid page_token');
      return ok({ results: p.slice, next_page_token: p.next, credits_used: 1 });
    }
    case 'GET /youtube/channel/resolve':
    case 'GET /youtube/channel/latest':
    case 'GET /youtube/channel/videos':
    case 'GET /youtube/channel/search': {
      const channel = query.get('channel');
      if (!channel) return error(400, 'invalid_request', 'Missing required parameter: channel');
      if (channel === '@missing') return error(404, 'not_found', 'Channel not found');
      if (channel === '@redirect' && process.env.MOCK_REDIRECT_TARGET) return { status: 302, headers: { Location: process.env.MOCK_REDIRECT_TARGET }, body: {} };
      if (path.endsWith('/resolve')) return ok({ channel_id: channelId, name: 'Mock Channel', handle: '@mockchannel', subscribers: '1000', thumbnail: null });
      if (path.endsWith('/latest')) return ok({ channel_id: channelId, videos: videos(15).map(v => ({ ...v, thumbnail: 'https://i.ytimg.com/vi/' + v.video_id + '/hqdefault.jpg' })) });
      if (path.endsWith('/search') && !query.get('q')) return error(400, 'invalid_request', 'Missing required parameter: q');
      const denied = paid(); if (denied) return denied;
      if (path.endsWith('/search')) {
        const p = page(searchResults(12, 'video'), query.get('page_token'), 10);
        return ok({ channel_id: channelId, results: p.slice, next_page_token: p.next, credits_used: 1 });
      }
      const all = videos(120);
      const p = page(all, query.get('page_token'), 50);
      if (!p) return error(400, 'invalid_request', 'Invalid page_token');
      if (query.get('page_token') === 'p50') {
        if (channel === '@page402') return error(402, 'insufficient_credits', 'Not enough credits. Upgrade your plan at /pricing/developer.');
        if (channel === '@page503') return error(503, 'quota_exceeded', 'YouTube quota exceeded.');
        if (channel === '@persistent429' || (channel === '@recover429' && log.filter(r => r.query.channel === channel && r.query.page_token === 'p50').length === 1)) {
          return error(429, 'rate_limited', 'Rate limit exceeded.', { 'Retry-After': '1' });
        }
        // Bound the fixture even against a broken consumer that re-requests the cursor.
        if (channel === '@cycle' && log.filter(r => r.query.channel === channel && r.query.page_token === 'p50').length === 1) p.next = 'p50';
      }
      return ok({ channel_id: channelId, videos: p.slice, next_page_token: p.next, total_results: all.length, credits_used: 1 });
    }
    case 'GET /youtube/playlist/videos': {
      const playlist = query.get('playlist') ?? '';
      const playlistId = extractPlaylistId(playlist);
      if (!playlistId) return error(400, 'invalid_request', 'Invalid playlist ID or URL');
      const denied = paid(); if (denied) return denied;
      const all = videos(60);
      const p = page(all, query.get('page_token'), 50);
      return ok({ playlist_id: playlistId, videos: p.slice, next_page_token: p.next, total_results: all.length, credits_used: 1 });
    }
    case 'GET /youtube/comments': {
      const video = query.get('video');
      if (!video) return error(400, 'invalid_request', 'Missing required parameter: video');
      if (video === 'disabled001') return error(403, 'comments_disabled', 'Comments are disabled for this video.');
      const denied = paid(); if (denied) return denied;
      const parsed = Number.parseInt(query.get('max_results') ?? '', 10);
      const size = !parsed ? 20 : Math.min(100, Math.max(1, parsed));
      const p = page(comments, query.get('page_token'), size);
      return ok({ video_id: extractVideoId(video) ?? video, comments: p.slice, next_page_token: p.next, total_results: comments.length, credits_used: 1 });
    }
    default:
      return error(404, 'not_found', 'Unknown mock endpoint');
  }
}

/** Handles one /api/v1/* request. `text` is the raw request body. */
export function handleApiRequest(method, url, headers, text) {
  const path = url.pathname.replace(/^\/api\/v1/, '');
  let body = null;
  if (text) {
    try { body = JSON.parse(text); } catch { return error(400, 'invalid_request', 'Invalid JSON request body'); }
  }
  const auth = headers.authorization ?? '';
  const key = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  log.push({ method, path, query: Object.fromEntries(url.searchParams), body, bearer: auth.startsWith('Bearer et_') });
  if (!key.startsWith('et_') || key === 'et_mock_invalid') return error(401, 'unauthorized', 'Missing or invalid Authorization header. Use: Bearer et_xxx');
  if (key === MOCK_KEYS.rateLimited) return error(429, 'rate_limited', 'Rate limit exceeded.', { 'Retry-After': '7' });
  return route(method, path, url.searchParams, body, key);
}

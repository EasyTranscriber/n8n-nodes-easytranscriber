# n8n-nodes-easytranscriber

Transcribe public **YouTube, X (Twitter), Instagram Reels and TikTok** links in [n8n](https://n8n.io) with the [EasyTranscriber API](https://www.easytranscriber.com/api). Turn transcripts or other text into Markdown summaries in 65 languages. Search, channels, playlists and comments are YouTube-only.

EasyTranscriber is independent and is not affiliated with or endorsed by these platforms.

- API overview: https://www.easytranscriber.com/api
- REST API reference: https://www.easytranscriber.com/docs/api

[Installation](#installation) · [Credentials](#credentials) · [Operations and credit costs](#operations-and-credit-costs) · [Example workflow](#example-workflow) · [Use as an AI agent tool](#use-as-an-ai-agent-tool) · [Errors and retries](#errors-and-retries) · [Compatibility](#compatibility) · [Development](#development)

## Installation

Follow n8n's [community node installation guide](https://docs.n8n.io/integrations/community-nodes/installation-and-management).

- **In the n8n editor (self-hosted, Owner or Admin role):** go to **Settings > Community Nodes**, select **Install**, enter `n8n-nodes-easytranscriber` in **Enter npm package name**, tick the risk confirmation, and select **Install**.
- **Manual install (for example queue mode):** in `~/.n8n/nodes` (create it if needed), run `npm i n8n-nodes-easytranscriber`, then restart n8n.

The package has no runtime dependencies.

## Credentials

1. Create a free EasyTranscriber account at https://www.easytranscriber.com. Sandbox includes 10 one-time developer credits for REST and MCP. Personal credits are separate. No credit card required.
2. Create an API key on the [API Keys page](https://www.easytranscriber.com/dashboard/api-keys). Keys start with `et_` and are shown only once.
3. In n8n, create an **EasyTranscriber API** credential and paste the key into **API Key**. The API host is fixed and the node does not follow redirects.

The node sends the key as `Authorization: Bearer et_...`. n8n's credential test calls `GET /api/v1/credits`, which costs no credits.

REST and MCP share one request limit per account: Sandbox 5, Starter 30, Growth 100 and Scale 300 requests per minute. Free operations count toward this limit too.

## Operations and credit costs

| Resource | Operation | Endpoint | Credits |
| --- | --- | --- | --- |
| Transcript | Get | `POST /api/v1/transcribe` | X, Instagram and TikTok: 1 per successful request, even on repeat. YouTube: free if cached, otherwise 1 up to 2 hours (or unknown duration), 2 up to 4 hours. |
| Transcript | Summarize | `POST /api/v1/summarize` | 1 per call, separate from transcription, even when the transcript was cached |
| Video | Search | `GET /api/v1/youtube/search` | 1 per page of up to 10 results |
| Video | Get Comments | `GET /api/v1/youtube/comments` | 1 per page of up to 100 comment threads |
| Channel | Get | `GET /api/v1/youtube/channel/resolve` | Free |
| Channel | Get Latest Videos | `GET /api/v1/youtube/channel/latest` | Free |
| Channel | Get Videos | `GET /api/v1/youtube/channel/videos` | 1 per page of up to 50 videos |
| Channel | Search Videos | `GET /api/v1/youtube/channel/search` | 1 per page of up to 10 results |
| Playlist | Get Videos | `GET /api/v1/youtube/playlist/videos` | 1 per page of up to 50 videos |
| Account | Get Credits | `GET /api/v1/credits` | Free |

Transcript > Get and Transcript > Summarize return the API's `credits_used` field, which reports the actual charge. List operations return one n8n item per result, so the per-page `credits_used` is not in their output. Fields are passed through unchanged from the API's JSON; there is no `data` wrapper.

### Transcript > Get

- **Video URL** (required): a public video link, not a bare ID. Map an incoming link with `{{ $json.url }}`. No separate platform setting is needed.
- **X (Twitter)** video posts and **TikTok** videos: up to 60 minutes. **Instagram Reels**: up to 15 minutes, active paid personal or developer subscription required. All three use API credits and return a history ID in `video_id`; pass it to Summarize, not to YouTube operations.
- **YouTube**: watch, youtu.be, Shorts and embed links are supported.
- Returns `video_id`, `video_title` (can be null), `transcript` (plain text), `method` (`innertube`, `yt-dlp`, or `deepgram`), `cached`, and `credits_used`.
- Videos without captions are transcribed with speech-to-text (`method: "deepgram"`).
- The transcript keeps the language of the video's captions or audio. It does not include a summary; use **Transcript > Summarize** for that.

### Transcript > Summarize

- **Transcript** (required): the full transcript text, for example `{{ $json.transcript }}` from **Transcript > Get**.
- **Summary Language**: **Auto (Source Language)** or one of the 65 languages below. The node sends the exact display name the API expects, such as `English` or `Japanese`, not a code such as `en`. The language applies to the summary; the transcript is not translated.
- **Options > Video ID**: saves the summary on your latest saved transcription of that video in your EasyTranscriber history. It does not fetch the transcript.
- Uses the default JSON response (not streaming) and returns `summary` (Markdown), `video_id` (null when not set), and `credits_used`.

Summary languages: Afrikaans, Albanian, Amharic, Arabic, Armenian, Azerbaijani, Bengali, Bulgarian, Burmese, Catalan, Chinese, Croatian, Czech, Danish, Dutch, English, Estonian, Finnish, French, Georgian, German, Greek, Gujarati, Hebrew, Hindi, Hungarian, Icelandic, Indonesian, Italian, Japanese, Kannada, Kazakh, Khmer, Korean, Latvian, Lithuanian, Macedonian, Malay, Malayalam, Marathi, Mongolian, Nepali, Norwegian, Persian, Polish, Portuguese, Punjabi, Romanian, Russian, Serbian, Sinhala, Slovak, Slovenian, Spanish, Swahili, Swedish, Tagalog, Tamil, Telugu, Thai, Turkish, Ukrainian, Urdu, Vietnamese, Welsh.

### Video > Search and Channel > Search Videos

- **Query** (required) and, for Channel > Search Videos, **Channel** (required).
- Video > Search also has **Type**: **Video** (default) or **Channel**. Channel results have `video_id: null`.
- Each result is one n8n item: `video_id`, `channel_id`, `title`, `channel`, `published_at`, `thumbnail` (can be null).

### Video > Get Comments

- **Video** (required): a YouTube video URL or video ID.
- **Options > Order**: **Relevance** (default) or **Time** (newest first).
- Each comment thread is one item: `author`, `text`, `likes`, `published_at`, `updated_at`, `reply_count`, and `replies` (the replies YouTube includes, which can be fewer than `reply_count`). If comments are disabled on the video, the API returns an error and refunds the credit.

### Channel > Get, Get Latest Videos, Get Videos

- **Channel** (required): an @handle (with or without `@`), a channel URL, or a channel ID starting with `UC`.
- **Get** returns `channel_id`, `name`, `handle`, `subscribers` (a string, or null), and `thumbnail`.
- **Get Latest Videos** reads the channel's RSS feed: the most recent uploads, without pagination. Each video has `video_id`, `title`, `published_at` (empty if missing from the feed), and `thumbnail`.
- **Get Videos** lists uploads with pagination. Each video has `video_id`, `title`, `published_at`, and `thumbnail` (can be null).

### Playlist > Get Videos

- **Playlist** (required): a playlist ID starting with `PL`, or a playlist URL with a `PL…` `list` parameter.
- Each video has `video_id`, `title`, `published_at` (the playlist entry's timestamp, not necessarily the video's publication date), and `thumbnail` (can be null).

### Account > Get Credits

Returns `{ "balance": <integer> }`. Free.

### Limit and Return All

Paginated operations (Video > Search, Video > Get Comments, Channel > Get Videos, Channel > Search Videos, Playlist > Get Videos) have **Return All** and **Limit** (default 50). Every page is a separate request that costs 1 credit, even an empty one, so the node:

- stops after collecting **Limit** results. Limit is not a credit cap. For 50 results, five full search pages cost 5 credits; one full channel or playlist video page costs 1 credit. If pages are short, reaching 50 results takes more requests and costs more.
- with **Return All**, stops when the API returns no token, an empty page, or a token it already requested.

Leave **Page Token** blank to start at page one. If a later request fails, the node returns the results it already fetched, followed by a note with `partial: true`. Route this note separately from result items. To resume, use its non-empty `next_page_token` as **Page Token** with the same search or list settings. If the cursor repeats, the note's token is `null`: **stop** rather than substituting a blank string, which would pay for page one again.

## Example workflow

Get a transcript and an English summary for one video. This costs 2 credits for a new video (3 if it is over 2 hours), or 1 credit when the transcript is cached. In n8n, copy the JSON below and paste it into an empty workflow canvas, then select your **EasyTranscriber API** credential in both EasyTranscriber nodes.

<!-- example-workflow:start -->
```json
{
  "name": "YouTube transcript and summary with EasyTranscriber",
  "nodes": [
    {
      "parameters": {},
      "name": "When clicking 'Execute workflow'",
      "type": "n8n-nodes-base.manualTrigger",
      "typeVersion": 1,
      "position": [0, 0]
    },
    {
      "parameters": {
        "resource": "transcript",
        "operation": "get",
        "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
      },
      "name": "Get transcript",
      "type": "n8n-nodes-easytranscriber.easyTranscriber",
      "typeVersion": 1,
      "position": [220, 0]
    },
    {
      "parameters": {
        "resource": "transcript",
        "operation": "summarize",
        "transcript": "={{ $json.transcript }}",
        "language": "English",
        "options": {
          "videoId": "={{ $json.video_id }}"
        }
      },
      "name": "Summarize transcript",
      "type": "n8n-nodes-easytranscriber.easyTranscriber",
      "typeVersion": 1,
      "position": [440, 0]
    }
  ],
  "connections": {
    "When clicking 'Execute workflow'": {
      "main": [[{ "node": "Get transcript", "type": "main", "index": 0 }]]
    },
    "Get transcript": {
      "main": [[{ "node": "Summarize transcript", "type": "main", "index": 0 }]]
    }
  }
}
```
<!-- example-workflow:end -->

To process a whole channel, start with **Channel > Get Latest Videos** (free), then build each video URL with an expression such as `https://www.youtube.com/watch?v={{ $json.video_id }}` in **Transcript > Get**. Each new transcript and each summary costs credits, so check the item count first.

## Use as an AI agent tool

The node sets `usableAsTool`, so n8n offers an **EasyTranscriber Tool** for the AI Agent node. Connect it as a tool and let the agent fill fields such as **Video URL** or **Query** with `$fromAI()`. Free operations (Channel > Get Latest Videos, Channel > Get, Account > Get Credits) are a good way for an agent to look around before it spends credits.

## Errors and retries

API errors use `{ "error": { "code", "message" } }`. n8n shows its own message for the HTTP status (for example "Payment required" for 402) and the API's message as the error description (for example "Not enough credits. Upgrade your plan at /pricing/developer.").

| Status | Code | What to do |
| --- | --- | --- |
| 400 | `invalid_request` | Fix the input, for example a missing or invalid URL, or an uncached video longer than 4 hours. No credit is charged. |
| 401 | `unauthorized` | Check the API key in the credential. |
| 402 | `insufficient_credits` | [Upgrade your plan](https://www.easytranscriber.com/pricing/developer) or wait for your paid plan to renew. Sandbox does not refill. |
| 403 | `subscription_required` | Instagram Reels require an active paid personal or developer subscription. |
| 403 | `comments_disabled` | The video has comments disabled. The credit is refunded. |
| 404 | `not_found` | Check the channel or playlist. |
| 422 | `transcription_unavailable`, `no_speech_detected` | No transcript is available or no speech was detected. Try another video. |
| 429 | `rate_limited` | Pagination retries the same page at most twice, respecting `Retry-After` up to 60 seconds. For other calls, wait before trying again. |
| 5xx | various | Failures after a charge trigger a refund attempt. |

- **Do not turn on Retry On Fail for paid operations.** A timeout or network error does not prove that the request failed: the server may have completed it and charged credits. Check your balance and history before running it again.
- Transcription and summarization can take up to 300 seconds on the server, so the node allows 360 seconds for these calls.

## Compatibility

- Use n8n 2.32.5 or newer. The credential relies on n8n to deny generic HTTP Request nodes access to the key, even when an imported credential has no domain settings. Older engines that ignore this restriction are not supported.
- Built with n8n's [`@n8n/node-cli`](https://docs.n8n.io/connect/create-nodes/build-your-node/using-the-n8n-node-tool) starter (n8n nodes API version 1).
- Tested by installing the packed package into n8n 2.32.5 and running every operation against a local mock of the API.

## Development

```sh
pnpm install --frozen-lockfile
pnpm run lint
pnpm run build
pnpm test                         # checks every operation against the EasyTranscriber OpenAPI file
N8N_BIN=$(which n8n) pnpm run test:n8n   # runs every operation in a real n8n against a local mock API
pnpm run dev                      # n8n with this node loaded, at http://localhost:5678
```

`pnpm test` checks the built node against `https://www.easytranscriber.com/openapi-complete.json`. Set `OPENAPI` to use a local file instead. `pnpm run test:n8n` installs the packed package in a throwaway n8n user folder and runs every operation and the example workflow against a loopback mock with fake credentials. It never calls the real API.

## License

[MIT](LICENSE.md)

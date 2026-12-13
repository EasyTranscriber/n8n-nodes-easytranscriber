# Changelog

## 0.1.0

- EasyTranscriber node (declarative, usable as an AI agent tool) with the 10 public REST API endpoints:
  Transcript (Get, Summarize), Video (Search, Get Comments), Channel (Get, Get Latest Videos, Get Videos,
  Search Videos), Playlist (Get Videos), Account (Get Credits).
- On n8n 2.32.5 the generic HTTP Request node cannot use the EasyTranscriber credential, even for keys imported without domain settings. EasyTranscriber requests do not follow redirects.
- All five paginated operations accept a starting cursor, preserve completed pages after failures, and stop before requesting a repeated cursor.

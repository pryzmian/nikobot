# Niko

A Discord bot that chats with Google Gemini when you mention it and plays music. It's built on
[Seyfert](https://seyfert.dev), with [NodeLink](https://github.com/PerformanC/NodeLink) as the audio node and
[Hoshimi](https://github.com/Ganyu-Studios/Hoshimi) as the Lavalink v4 client.

## Features

- **Chatbot**: mention the bot (`@Niko what's a monad?`). Each server has its own history, stored in MongoDB and capped
  at the newest `CHATBOT_HISTORY_LIMIT` messages. Each user is rate-limited, using Redis when it's set up and memory otherwise.
  With Redis, replies go through a BullMQ queue (see below). `/history-reset` clears a server's history.
- **Code from the chat**: the chatbot writes code when asked, under the limits in `src/chatbot/securityPolicy.ts`
  (nothing malicious or meant to harm). With `PASTES_API_KEY` set, blocks longer than 5 lines are uploaded to
  [pastes.io](https://pastes.io) (unlisted, deleted after a month) and the reply links to them. Its free plan allows
  2 pastes every 5 minutes and 20 a day; past that, or without a key, the code stays in the message.
- **Music from the chat**: the chatbot can join your voice channel and search, play, queue and control music
  (`@Niko pon algo de Bad Bunny`, `@Niko búscame canciones de lofi`, `@Niko salta esta`, `@Niko baja el volumen a 30`).
  See [Music tools](#music-tools-gemini-function-calling).
- **Music**: `/play` (with search autocomplete), `/skip`, `/previous`, `/pause`, `/stop`, `/queue`, `/nowplaying`,
  `/volume`, `/loop`, `/shuffle`, `/seek`, `/autoplay`, `/filter`, `/lyrics`.
- **Advanced autoplay** (`/autoplay mode:…`, the 📻 button cycles modes, or ask the chatbot):
  - Modes: *similares* (YouTube mix of the last song), *mismo artista*, *descubrir* (mixes of several songs of the
    session, favouring new artists). Works from any source: other seeds are matched on YouTube Music first.
  - Never repeats a song in the session (nor another upload of it), skips streams and tracks under 1 min or over
    10 min, and limits one song per artist per batch.
  - An autoplay track skipped in its first 30 s leaves its artist out for the session.
  - Fills ahead when the last song starts, so "up next" shows the pick; a song someone asks for replaces the queued
    picks, and the next ones follow it. Off while repeating.
- **Music UI (Components V2)**: every music message is a V2 container (in Spanish).
  - *Now playing*: artwork, progress, volume/loop/autoplay/filter, what's next, playback buttons, loop/autoplay/volume
    buttons, a filter menu, and "Letra" / "Cola" buttons that answer privately. It is edited in place whenever the
    player changes (buttons, commands or the chatbot).
  - *Queue* (`/queue` or "Cola", private): 10 tracks per page with « ‹ › » buttons, "jump to" and "remove" menus
    (checked against the queue as it is now), shuffle and clear.
  - *Filters* (`/filter` without a preset): each preset with an Apply button, a compact menu and a reset button.
  - Buttons that change the player need you in the bot's voice channel; viewing (queue, lyrics) doesn't.
- **Resilience**: NodeLink session resuming plus Redis-backed queues, so the music keeps playing through a bot
  restart.
- **Seyfert cache in Redis** (`@slipher/redis-adapter`, Redis 8+): guilds, channels, members and voice states live in
  Redis instead of the bot's memory. It's emptied on start (the gateway re-sends every guild). On an older Redis, or with
  `REDIS_CACHE=false`, the cache stays in memory and the bot says so on start.
- **Idle disconnect**: the bot leaves `MUSIC_IDLE_TIMEOUT_MS` (default 3 minutes) after the queue ends. With Redis this
  is a delayed BullMQ job per guild, so a pending timeout still fires after a restart.
- **Empty channel**: when the last person leaves the bot's voice channel (other bots don't count), the bot pauses and
  leaves after `MUSIC_EMPTY_TIMEOUT_MS` (default 1 minute). If someone rejoins first, it resumes.

## Getting started

Requirements: Node 22 or newer, pnpm, MongoDB, a NodeLink node and, optionally, Redis.

```bash
cp .env.example .env              # fill in DISCORD_TOKEN, GEMINI_API_KEY, ...
docker compose up -d mongo redis nodelink
pnpm install
pnpm dev                          # tsx watch, loads from src/
```

Production:

```bash
pnpm build && pnpm start          # loads from dist/
pnpm worker                       # only with CHAT_WORKER_MODE=external
# or
docker compose up -d --build      # bot + chat-worker + mongo + redis + nodelink
```

Enable the **Message Content** privileged intent in the Developer Portal, because the chatbot reads mentions. Slash
commands are uploaded on `botReady`, and only when they changed (`commands.json` stores a snapshot of the last upload).

## Architecture

```
src/
├─ index.ts               Client bootstrap, plugins, module augmentation (SeyfertRegistry, CustomEvents)
├─ env.ts                 zod-validated environment (fails fast on boot)
├─ plugins/               Seyfert plugins = services with a lifecycle
│  ├─ infrastructure.ts   MongoDB + Redis (client.redis), setup/teardown
│  ├─ chatbot.ts          client.chatbot (ChatService), client.chatLimiter
│  └─ music.ts            client.music (NikoHoshimi), client.musicController, music tool worker
├─ music/
│  ├─ NikoHoshimi.ts      Hoshimi subclass whose emit() forwards to Seyfert custom events
│  ├─ RedisQueueStorage.ts QueueStorageAdapter backed by Redis
│  ├─ MusicController.ts  /play's enqueue and the chatbot's music tools
│  ├─ actions.ts          Player operations shared by commands and buttons
│  ├─ autoplay.ts         Advanced autoplay: modes, picking, session memory
│  ├─ filters.ts          Filter presets and the active one (player.data)
│  └─ ui.ts, nowPlaying.ts Components V2 views (now playing, queue, filters, lyrics), in-place refresh
├─ worker.ts              Standalone chat worker entrypoint (`pnpm worker`)
├─ queues/chat.ts         BullMQ chat queue: dispatchers, worker, retry / rate-limit policy
├─ queues/musicTools.ts   Music tool calls: in-process, or chat worker → bot over BullMQ
├─ queues/idle.ts         Idle-disconnect scheduler: BullMQ delayed jobs (Redis) or timers
├─ chatbot/               ChatService (Gemini), HistoryRepository port (Mongo / memory),
│                         DiscordReplier (REST-only, so it works outside the gateway process),
│                         musicTools (Gemini function declarations), pastes (uploads long code to pastes.io),
│                         securityPolicy (prompt-injection defense and limits on code)
├─ middlewares/           musicReady, inVoice, sameVoice, hasPlayer (passes the player via ctx.metadata)
├─ commands/              Slash commands (general/, music/, chatbot/)
├─ components/            Button and menu handlers: player:*, queue:*, filter:* (see CustomIds in constants.ts)
└─ events/
   ├─ discord/            Gateway events: botReady, raw (voice → Hoshimi), messageCreate (chatbot),
   │                      voiceStateUpdate (empty-channel check)
   └─ music/              Hoshimi events, handled as Seyfert custom events
```

### Hoshimi events through Seyfert

`NikoHoshimi` overrides `emit()`, so every event Hoshimi emits internally is forwarded to
`client.events.emit(name, ...args)`. `src/index.ts` maps `HoshimiEvents` into Seyfert's `CustomEvents`, so music events
are ordinary typed Seyfert event files:

```ts
// src/events/music/trackStart.ts
export default createEvent({
    data: { name: 'trackStart' },
    async run(player, track, payload, client) { /* fully typed */ }
});
```

Some details of the override:

- `manager.on(...)` listeners still fire. The native emitter only runs when something is listening, so an unhandled
  `error` event never throws.
- Hoshimi only builds debug strings when someone listens. A `debug` event file counts as a listener.
- The manager takes a small structural bridge (`emit`/`has`/`onError`) instead of the client type. Typing it with the
  client would create a cycle (`UsingClient` → plugins → manager → `UsingClient`).

### Chat job queue (BullMQ)

```
messageCreate ─► rate limit ─► chatDispatcher.dispatch()
                                   │
              REDIS_URL set ───────┤──────── no Redis
                    │                           │
          BullMQ "niko-chat" queue       InlineChatDispatcher
          (jobId = chat-<message id>)    (answers in-process, no retries)
                    │
     worker: in the bot (CHAT_WORKER_MODE=inline)
             or `pnpm worker` processes (external)
                    │
     Gemini ─► reply over Discord REST
```

- **Model fallback**: inside one attempt, a 429/5xx from `GEMINI_MODEL` moves on to the next model in
  `GEMINI_FALLBACK_MODELS` (default `gemini-flash-lite-latest`). The job is retried only when every model fails.
- **Speed**: each Gemini request is cut off after `GEMINI_TIMEOUT_MS` (default 15s) and the next model is tried.
  `GEMINI_THINKING_BUDGET=0` turns thinking off on models that allow it, which makes answers much faster.
  Every reply logs how long the model took and how long the job waited in the queue.
- **Retries**: 3 attempts with exponential backoff for network errors, 5xx and 408. Other 4xx errors fail at once
  (`UnrecoverableError`). After the final failure the user gets an error reply.
- **Quota**: `CHAT_RATE_MAX` requests per `CHAT_RATE_WINDOW_MS` across **all** workers. If Gemini still answers 429,
  the whole queue pauses for 60s and the job is retried without using up an attempt.
- **Dedupe**: the job id is `chat-<message id>` (BullMQ rejects ids that parse as integers), so a message the gateway delivers twice is answered once.
- **Scaling**: workers only need MongoDB, Redis, Gemini and the bot token (REST). They hold no gateway connection,
  so you can run as many as you like.
- **Shutdown**: `worker.close()` lets in-flight replies finish before the process exits.
### Music tools (Gemini function calling)

The chatbot gets five tools (`src/chatbot/musicTools.ts`): `search_music`, `play_music`, `get_music_queue`,
`control_music` (pause, resume, skip, previous, stop, shuffle) and `set_volume`. Gemini decides when to call them;
the results go back to Gemini, which answers in the user's language.

```
chat worker ── Gemini: functionCall play_music ──► MusicToolPort
                                                   ├─ same process: MusicController.runTool()
                                                   └─ standalone worker: BullMQ "niko-music-tools" ──► bot ──► MusicController
                                                                          (waits ≤ 20s for the result)
```

- Only the bot process holds voice connections, so a standalone chat worker sends tool calls to it through Redis
  and waits for the answer. A call older than 20s (bot was down) is skipped instead of playing late.
- The same rules as the slash commands apply: the user must be in a voice channel, and in the bot's channel when it
  is already playing. `/play` and `play_music` share `MusicController.enqueue`.
- Tools never throw; errors come back as `{ ok: false, message }` so Gemini can explain them. If Gemini fails after a
  tool already ran, the reply is the tool's own message, so a job retry never queues the same song twice.
- Up to 4 tool rounds per message (e.g. search, then play).

- Redis must use `maxmemory-policy noeviction` (the Compose file sets it), or BullMQ can lose jobs.

## Roadmap: improvements for long-term sustainability

Already done in this rewrite: BullMQ chat queue with standalone workers, idle disconnect as delayed jobs, env validation, plugins with a lifecycle, a repository interface for chat history,
history capped atomically with `$push`/`$slice`, Redis queue persistence, rate limiting, typed custom events,
centralized error and middleware-denial handling, Docker/Compose, CI (typecheck + lint + build), and a committed
lockfile.

Suggested next steps, highest impact first:

1. **More BullMQ queues**: the chat queue, idle disconnect and empty-channel disconnect are done. Next:
   - Reminders and scheduled history pruning (repeatable jobs).
   - A Bull Board dashboard for owners.
2. **Shared Redis cache adapter**: done (`src/cache/RedisCache.ts`, `asyncCache: true`). For item 3, stop emptying it on
   start once several processes share it.
3. **Sharding with workers**: Seyfert's `WorkerManager` (`mode: 'clusters'`), or `@slipher/scaler` across hosts,
   once the bot is in about 2,500 guilds. Hoshimi players then need the guild → shard → worker mapping in
   `sendPayload`.
4. **Multiple NodeLink nodes**
   - Read `NODELINK_NODES` as JSON, use Hoshimi's least-used node selection, and set
     `moveOptions.move` so players fail over when a node dies.
   - Add a `/node` status command for owners.
5. **Swappable adapters**
   - AI provider: a `ChatProvider` interface (Gemini, OpenAI-compatible, local Ollama) chosen by env.
   - Storage: `HistoryRepository` already exists. Add the same port for guild settings (DJ role, default volume,
     chatbot channel whitelist, language).
6. **Per-guild settings + DJ role**: a `GuildSettings` Mongo model cached in Redis. Add a `djOnly` middleware for
   destructive actions (`/stop`, `/skip` without vote, `/volume`), and vote-skip.
7. **i18n with Seyfert langs**: the bot mixes Spanish and English today. Move strings to `src/langs/{es,en}.ts`, use
   `ctx.t`, and set `preferGuildLocale: true`.
8. **Tests**
   - `vitest` for pure units: `splitMessage`, `formatDuration`, `RateLimiter`, `ChatService` with a fake
     repository, and the `NikoHoshimi` bridge.
   - `@slipher/testing` for command flows.
   - Add a `pnpm test` step to CI.
9. **Observability**: structured logs (pino) shipped to Loki, which the old code already used. Add Prometheus metrics
   (active players, queue sizes, Gemini latency and errors, command usage) and Sentry for exceptions.
10. **Chatbot quality**
    - Stream responses (`generateContentStream`) by editing the reply as it arrives.
    - Summarize old history instead of dropping it.
    - Use per-channel threads, and let the bot read replies to its own messages without a mention.
11. **Music UX**
    - Paginated `/queue` with buttons, `/remove`, `/move`, `/jump`, `/clear`.
    - Saved playlists per user (Mongo).
    - Live lyrics with `player.lyrics.subscribe()` and the `lyricsLine` event.
    - Refresh the now-playing progress on a timer.
12. **Release hygiene**: Renovate or Dependabot (Hoshimi is pre-1.0 and moves fast), conventional commits with
    changesets, and a Docker image published to GHCR from CI.

## License

Apache-2.0

# Niko

A Discord bot that chats with Google Gemini when you mention it and plays music. It's built on
[Seyfert](https://seyfert.dev), with [NodeLink](https://github.com/PerformanC/NodeLink) as the audio node and
[Hoshimi](https://github.com/Ganyu-Studios/Hoshimi) as the Lavalink v4 client.

## Features

- **Chatbot**: mention the bot (`@Niko what's a monad?`). Each server has its own history, stored in MongoDB and capped
  at the newest `CHATBOT_HISTORY_LIMIT` messages. Each user is rate-limited, using Redis when it's set up and memory otherwise.
  `/history-reset` clears a server's history.
- **Music**: `/play` (with search autocomplete), `/skip`, `/previous`, `/pause`, `/stop`, `/queue`, `/nowplaying`,
  `/volume`, `/loop`, `/shuffle`, `/seek`, `/autoplay`, `/filter`, `/lyrics`. The "Now playing" message has
  control buttons.
- **Resilience**: NodeLink session resuming plus Redis-backed queues, so the music keeps playing through a bot
  restart.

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
# or
docker compose up -d --build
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
│  └─ music.ts            client.music (NikoHoshimi)
├─ music/
│  ├─ NikoHoshimi.ts      Hoshimi subclass whose emit() forwards to Seyfert custom events
│  ├─ RedisQueueStorage.ts QueueStorageAdapter backed by Redis
│  ├─ actions.ts          Player operations shared by commands and buttons
│  └─ ui.ts, nowPlaying.ts Embeds, buttons, formatting
├─ chatbot/               ChatService (Gemini) + HistoryRepository port (Mongo / memory)
├─ middlewares/           musicReady, inVoice, sameVoice, hasPlayer (passes the player via ctx.metadata)
├─ commands/              Slash commands (general/, music/, chatbot/)
├─ components/            Persistent button handlers
└─ events/
   ├─ discord/            Gateway events: botReady, raw (voice → Hoshimi), messageCreate (chatbot)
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

## Roadmap: improvements for long-term sustainability

Already done in this rewrite: env validation, plugins with a lifecycle, a repository interface for chat history,
history capped atomically with `$push`/`$slice`, Redis queue persistence, rate limiting, typed custom events,
centralized error and middleware-denial handling, Docker/Compose, CI (typecheck + lint + build), and a committed
lockfile.

Suggested next steps, highest impact first:

1. **Job queue (BullMQ on the existing Redis)**
   - Move Gemini calls into a `chat` queue: the gateway handler only enqueues, and workers call the API with
     concurrency limits, retries with backoff, and a global limit that matches the Gemini quota.
   - Use delayed jobs for idle disconnect (replacing the in-process `setTimeout` in `queueEnd`), reminders, and
     scheduled history pruning.
   - Workers can run as a separate process or container, so slow AI calls never block the gateway.
2. **Shared Redis cache adapter** (`@slipher/redis-adapter`)
   - Keep Seyfert's cache in Redis, so restarts are warm and several processes share one cache.
   - It's needed for item 3. Set `asyncCache: true` in `InternalOptions`.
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
    - Optional tool calling so the AI can queue songs ("play something chill").
11. **Music UX**
    - Paginated `/queue` with buttons, `/remove`, `/move`, `/jump`, `/clear`.
    - Saved playlists per user (Mongo).
    - Live lyrics with `player.lyrics.subscribe()` and the `lyricsLine` event.
    - Refresh the now-playing progress on a timer.
12. **Release hygiene**: Renovate or Dependabot (Hoshimi is pre-1.0 and moves fast), conventional commits with
    changesets, and a Docker image published to GHCR from CI.

## License

Apache-2.0

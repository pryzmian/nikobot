import type { Worker } from 'bullmq';
import { type HoshimiOptions, SearchSources } from 'hoshimi';
import { type Client, createPlugin, type UsingClient } from 'seyfert';
import { env } from '../env';
import { fillAutoplay } from '../music/autoplay';
import { disconnectIfIdle } from '../music/idle';
import { MusicController } from '../music/MusicController';
import { NikoHoshimi } from '../music/NikoHoshimi';
import { RedisQueueStorage } from '../music/RedisQueueStorage';
import { type IdleScheduler, QueuedIdleScheduler, TimerIdleScheduler } from '../queues/idle';
import { createMusicToolWorker } from '../queues/musicTools';
import { infrastructurePlugin } from './infrastructure';

let musicToolWorker: Worker | undefined;

/** `events.emit` is keyed by `CustomEvents`; the bridge forwards arbitrary Hoshimi event names. */
type UntypedEmit = (name: string, ...args: readonly unknown[]) => Promise<void>;

export const musicPlugin = createPlugin({
    name: 'niko:music',
    imports: [infrastructurePlugin],
    client: {
        music: (base): NikoHoshimi => {
            // Plugin factories receive the base client type; this plugin only runs on the gateway client.
            const client = base as unknown as Client<[]>;

            const options: HoshimiOptions = {
                nodes: [
                    {
                        id: 'nodelink-main',
                        host: env.NODELINK_HOST,
                        port: env.NODELINK_PORT,
                        password: env.NODELINK_PASSWORD,
                        secure: env.NODELINK_SECURE
                    }
                ],
                defaultSearchSource: SearchSources.Youtube,
                sendPayload: async (guildId, payload) => {
                    await client.gateway.send(client.gateway.calculateShardId(guildId), payload);
                },
                nodeOptions: {
                    // NodeLink keeps players alive for `timeout` seconds while the bot restarts.
                    sessionOptions: { resumable: true, timeout: 60 }
                },
                queueOptions: {
                    maxHistory: 25,
                    autoPlay: false, // per guild: /autoplay sets player.data "autoplayMode" and "enabledAutoplay"
                    // Runs when the queue ends and autoplay is on (normally the queue was already filled ahead in trackStart).
                    autoplayFn: async (player, lastTrack) => {
                        await fillAutoplay(player, lastTrack).catch((error: unknown) =>
                            client.logger.warn('[music] Autoplay failed:', error)
                        );
                    },
                    ...(base.redis ? { storage: new RedisQueueStorage(base.redis) } : {})
                },
                playerOptions: {
                    onDisconnect: { autoDestroy: true },
                    onError: { autoStop: false, autoDestroy: false }
                }
            };

            return new NikoHoshimi(
                {
                    // Seyfert appends the client as the last argument of every custom event handler.
                    emit: (event, args) => (client.events.emit as UntypedEmit).call(client.events, event, ...args),
                    has: (event) => event in client.events.values,
                    onError: (event, error) => client.logger.error(`[music] "${event}" handler failed:`, error)
                },
                options
            );
        },
        /** `/play` and the chatbot's music tools share it. */
        musicController: (base): MusicController => new MusicController(base as unknown as UsingClient),
        /** Delayed "leave if still idle" jobs: BullMQ with Redis (survives restarts), timers without. */
        musicIdle: (base): IdleScheduler =>
            env.REDIS_URL
                ? new QueuedIdleScheduler(env.REDIS_URL, (error) =>
                      base.logger.error('[music] Idle job failed:', error)
                  )
                : new TimerIdleScheduler()
    },
    async setup(client) {
        await client.musicIdle.start((guildId, reason) =>
            disconnectIfIdle(client as unknown as UsingClient, guildId, reason)
        );

        // Music tool calls from standalone chat workers (CHAT_WORKER_MODE=external) arrive through Redis.
        if (env.REDIS_URL) {
            musicToolWorker = createMusicToolWorker(
                env.REDIS_URL,
                (call) => client.musicController.runTool(call),
                (error) => client.logger.error('[music] Tool worker error:', error)
            );
        }
    },
    async teardown(client) {
        await Promise.allSettled([client.musicIdle.close(), musicToolWorker?.close()]);
    }
});

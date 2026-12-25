import { LoadType, type Player, type Track } from 'hoshimi';
import type { UsingClient } from 'seyfert';
import {
    isMusicToolName,
    MUSIC_CONTROL_ACTIONS,
    type MusicControlAction,
    type MusicToolCall,
    type MusicToolContext,
    type MusicToolName,
    type MusicToolResult
} from '../chatbot/musicTools';
import { PlayerActions } from './actions';
import { AUTOPLAY_MODES, ensureUpcoming, isAutoplayMode, removeQueuedAutoplay, setAutoplayMode } from './autoplay';
import { refreshNowPlaying } from './nowPlaying';
import type { TrackRequesterData } from './types';
import { formatDuration } from './ui';

export interface EnqueueRequest {
    guildId: string;
    voiceChannelId: string;
    textChannelId: string;
    query: string;
    requester: TrackRequesterData;
}

export type EnqueueResult =
    | { ok: true; tracks: Track[]; playlistName?: string; startedPlaying: boolean; position: number }
    | { ok: false; reason: string };

/** What Gemini sees about a track: short and without the requester's data. Queued tracks may be unresolved (partial info). */
function describeTrack(track: {
    info: { title: string; author?: string; uri?: string; length?: number; isStream?: boolean };
}) {
    const { info } = track;
    return {
        title: info.title,
        author: info.author,
        duration: info.isStream ? 'LIVE' : info.length ? formatDuration(info.length) : undefined,
        url: info.uri
    };
}

/**
 * Music operations behind both `/play` and the chatbot's tools. Tool methods never throw: they
 * return `{ ok: false, message }` so Gemini can explain what went wrong.
 */
export class MusicController {
    public constructor(private readonly client: UsingClient) {}

    /** Searches, creates/connects the player when needed, queues the result and starts playback. */
    public async enqueue(request: EnqueueRequest): Promise<EnqueueResult> {
        const music = this.client.music;
        const result = await music.search({ query: request.query, requester: request.requester });

        if (result.loadType === LoadType.Error || result.loadType === LoadType.Empty || !result.tracks.length) {
            return { ok: false, reason: result.exception?.message ?? 'No results found.' };
        }

        const player =
            music.getPlayer(request.guildId) ??
            music.createPlayer({
                guildId: request.guildId,
                voiceId: request.voiceChannelId,
                textId: request.textChannelId,
                volume: 50,
                selfDeaf: true
            });

        if (!player.connected) await player.connect();
        // Someone chose a song: it goes before the autoplay picks, which are dropped and picked again after it.
        await removeQueuedAutoplay(player);

        const isPlaylist = result.loadType === LoadType.Playlist;
        const tracks = isPlaylist ? result.tracks : [result.tracks[0]];
        // 1 = next up (only meaningful when something is already playing).
        const position = player.queue.size + 1;
        await player.queue.add(tracks);

        const startedPlaying = !player.playing && !player.paused;
        if (startedPlaying) await player.play();

        return {
            ok: true,
            tracks,
            playlistName: isPlaylist ? (result.playlist?.info.name ?? 'Unknown') : undefined,
            startedPlaying,
            position
        };
    }

    /** Entry point for the chatbot's function calls. */
    public async runTool(call: MusicToolCall): Promise<MusicToolResult> {
        const { name } = call;
        if (!isMusicToolName(name)) return { ok: false, message: `Unknown tool ${name}.` };
        if (!this.client.music.isUsable()) {
            return { ok: false, message: 'The music server is not available right now, try again later.' };
        }

        try {
            const result = await this.dispatch({ ...call, name });
            // Tools that change the player: keep the "Now playing" message's state lines in step.
            // A tool that started playback gets a brand-new message from trackStart instead.
            const changesPlayer =
                !['search_music', 'get_music_queue'].includes(call.name) && result.nowPlaying !== true;
            const player = this.client.music.getPlayer(call.context.guildId);
            if (result.ok && changesPlayer && player) await refreshNowPlaying(this.client, player);
            return result;
        } catch (error) {
            this.client.logger.error(`[music] Tool ${call.name} failed:`, error);
            return { ok: false, message: 'Something went wrong while doing that.' };
        }
    }

    private async dispatch(call: MusicToolCall & { name: MusicToolName }): Promise<MusicToolResult> {
        switch (call.name) {
            case 'search_music':
                return await this.search(String(call.args.query ?? ''), Number(call.args.limit ?? 5));
            case 'play_music':
                return await this.play(call.context, String(call.args.query ?? ''));
            case 'get_music_queue':
                return this.queue(call.context.guildId);
            case 'control_music':
                return await this.control(call.context, String(call.args.action ?? ''));
            case 'set_volume':
                return await this.volume(call.context, Number(call.args.volume));
            case 'set_autoplay':
                return await this.autoplay(call.context, call.args.mode);
        }
    }

    private async search(query: string, limit: number): Promise<MusicToolResult> {
        if (!query.trim()) return { ok: false, message: 'The search is empty.' };
        const result = await this.client.music.search({ query, requester: null });
        const results = (result.tracks ?? []).slice(0, Math.min(Math.max(limit || 5, 1), 10)).map(describeTrack);
        if (!results.length) return { ok: false, message: `No results for "${query}".` };
        return { ok: true, message: `Found ${results.length} results.`, results };
    }

    private async play(context: MusicToolContext, query: string): Promise<MusicToolResult> {
        if (!query.trim()) return { ok: false, message: 'Nothing to play: the query is empty.' };

        const voiceChannelId = await this.userVoiceChannel(context);
        if (!voiceChannelId) {
            return { ok: false, message: 'The user is not in a voice channel. They need to join one first.' };
        }

        const player = this.client.music.getPlayer(context.guildId);
        if (player?.voiceId && player.voiceId !== voiceChannelId) {
            return {
                ok: false,
                message: `The bot is already playing in another voice channel (<#${player.voiceId}>). The user must join it.`
            };
        }

        const result = await this.enqueue({
            guildId: context.guildId,
            voiceChannelId,
            textChannelId: context.textChannelId,
            query,
            requester: await this.requester(context)
        });
        if (!result.ok) return { ok: false, message: result.reason };

        const [first] = result.tracks;
        const what = result.playlistName
            ? `playlist "${result.playlistName}" (${result.tracks.length} tracks)`
            : `"${first.info.title}" by ${first.info.author}`;
        return {
            ok: true,
            message: result.startedPlaying
                ? `Joined <#${voiceChannelId}> and started playing ${what}.`
                : `Added ${what} to the queue at position ${result.position}.`,
            nowPlaying: result.startedPlaying,
            track: describeTrack(first)
        };
    }

    private queue(guildId: string): MusicToolResult {
        const player = this.client.music.getPlayer(guildId);
        const current = player?.queue.current;
        if (!player || !current) return { ok: true, message: 'Nothing is playing.', playing: null, upcoming: [] };

        return {
            ok: true,
            message: `${player.paused ? 'Paused' : 'Playing'}: "${current.info.title}". ${player.queue.size} tracks up next.`,
            playing: describeTrack(current),
            paused: player.paused,
            volume: player.volume,
            upcoming: player.queue.tracks.slice(0, 10).map(describeTrack),
            upcomingTotal: player.queue.size
        };
    }

    private async control(context: MusicToolContext, action: string): Promise<MusicToolResult> {
        if (!(MUSIC_CONTROL_ACTIONS as readonly string[]).includes(action)) {
            return { ok: false, message: `Unknown action "${action}".` };
        }
        const access = await this.playerFor(context);
        if (!access.ok) return access.result;
        const { player } = access;

        switch (action as MusicControlAction) {
            case 'pause':
                if (player.paused) return { ok: true, message: 'The player was already paused.' };
                await player.setPaused(true);
                return { ok: true, message: 'Paused the player.' };
            case 'resume':
                if (!player.paused) return { ok: true, message: 'The player was not paused.' };
                await player.setPaused(false);
                return { ok: true, message: 'Resumed the player.' };
            case 'skip':
                return { ok: true, message: await PlayerActions.skip(player) };
            case 'previous':
                return { ok: true, message: await PlayerActions.previous(player) };
            case 'shuffle':
                return { ok: true, message: await PlayerActions.shuffle(player) };
            case 'stop':
                return { ok: true, message: await PlayerActions.stop(player) };
        }
    }

    private async volume(context: MusicToolContext, volume: number): Promise<MusicToolResult> {
        if (!Number.isFinite(volume) || volume < 0 || volume > 100) {
            return { ok: false, message: 'The volume must be between 0 and 100.' };
        }
        const access = await this.playerFor(context);
        if (!access.ok) return access.result;
        await access.player.setVolume(Math.round(volume));
        return { ok: true, message: `Volume set to ${Math.round(volume)}%.` };
    }

    private async autoplay(context: MusicToolContext, mode: unknown): Promise<MusicToolResult> {
        if (!isAutoplayMode(mode)) return { ok: false, message: 'Unknown autoplay mode.' };
        const access = await this.playerFor(context);
        if (!access.ok) return access.result;
        await setAutoplayMode(access.player, mode);
        const added = await ensureUpcoming(access.player);
        return {
            ok: true,
            message:
                mode === 'off'
                    ? 'Autoplay turned off.'
                    : `Autoplay set to "${AUTOPLAY_MODES[mode].label}"${added ? `, ${added} tracks queued` : ''}.`
        };
    }

    /** Same rules as the slash commands: a player must exist and the user must be in its channel. */
    private async playerFor(
        context: MusicToolContext
    ): Promise<{ ok: true; player: Player } | { ok: false; result: MusicToolResult }> {
        const player = this.client.music.getPlayer(context.guildId);
        if (!player?.queue.current)
            return { ok: false, result: { ok: false, message: 'Nothing is playing right now.' } };

        const voiceChannelId = await this.userVoiceChannel(context);
        if (player.voiceId && voiceChannelId !== player.voiceId) {
            return {
                ok: false,
                result: { ok: false, message: `The user needs to be in <#${player.voiceId}> to control the music.` }
            };
        }
        return { ok: true, player };
    }

    private async userVoiceChannel(context: MusicToolContext): Promise<string | undefined> {
        const state = await this.client.cache.voiceStates?.get(context.userId, context.guildId);
        return state?.channelId ?? undefined;
    }

    private async requester(context: MusicToolContext): Promise<TrackRequesterData> {
        const user = await this.client.users.fetch(context.userId).catch(() => null);
        return { id: context.userId, username: context.displayName, avatarUrl: user?.avatarURL() ?? '' };
    }
}

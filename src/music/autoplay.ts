import { LoopMode, type Player, SearchSources, type Track } from 'hoshimi';
import type { TrackRequesterData } from './types';

/*
 * Advanced autoplay. Replaces Hoshimi's default (a YouTube mix of the last track, YouTube/Spotify only):
 * - Modes: similar (mix of the last song), artist (more of the same artist), discovery (mixes of several
 *   songs of the session, favouring other artists).
 * - Works from any source: a non-YouTube seed is first matched on YouTube Music.
 * - Never repeats a song in the session (also another upload of it: "Official Video", "Lyrics"...), skips
 *   streams and very short or very long tracks, and limits how many in a row come from one artist.
 * - Learns: an autoplay track skipped in its first 30 seconds bans its artist for the session.
 * - Fills ahead: the next track is queued when the last one starts, so "up next" shows it.
 * - Steps aside: a song someone asks for replaces the queued autoplay tracks, and the next picks follow it.
 */

export type AutoplayMode = 'off' | 'similar' | 'artist' | 'discovery';

export const AUTOPLAY_MODES: Record<AutoplayMode, { label: string; description: string }> = {
    off: { label: 'desactivado', description: 'Se detiene cuando se acaba la cola.' },
    similar: { label: 'similares', description: 'Canciones parecidas a la última que sonó.' },
    artist: { label: 'mismo artista', description: 'Más canciones del artista que está sonando.' },
    discovery: { label: 'descubrir', description: 'Mezcla de toda la sesión, con artistas nuevos.' }
};

export const AUTOPLAY_MODE_LIST = Object.keys(AUTOPLAY_MODES) as AutoplayMode[];

export function isAutoplayMode(value: unknown): value is AutoplayMode {
    return typeof value === 'string' && value in AUTOPLAY_MODES;
}

/** Requester of the tracks autoplay queues: shown as "Autoplay", and how its tracks are told apart. */
export const AUTOPLAY_REQUESTER: TrackRequesterData = { id: 'autoplay', username: 'Autoplay', avatarUrl: '' };

/** Tracks queued per fill: enough to show what's next, few enough to follow the session's turns. */
const BATCH_SIZE = 3;
/** A skip within this time of an autoplay track counts as "not this artist". */
const DISLIKE_WINDOW_MS = 30_000;
const MIN_LENGTH_MS = 60_000;
const MAX_LENGTH_MS = 10 * 60_000;
const PLAYED_MEMORY = 300;
const DISLIKED_MEMORY = 50;

interface TrackInfoLike {
    title: string;
    author?: string;
    identifier?: string;
    sourceName?: string;
    length?: number;
    isStream?: boolean;
}

interface TrackLike {
    info: TrackInfoLike;
    requester?: { id?: string } | null;
}

export function isAutoplayTrack(track: TrackLike | null | undefined): boolean {
    return track?.requester?.id === AUTOPLAY_REQUESTER.id;
}

export async function getAutoplayMode(player: Player): Promise<AutoplayMode> {
    const mode = await player.data.get('autoplayMode');
    if (isAutoplayMode(mode)) return mode;
    return (await player.data.get('enabledAutoplay')) ? 'similar' : 'off';
}

/** Hoshimi only runs the autoplay function while `enabledAutoplay` is set: keep both in step. */
export async function setAutoplayMode(player: Player, mode: AutoplayMode): Promise<void> {
    await player.data.set('autoplayMode', mode);
    await player.data.set('enabledAutoplay', mode !== 'off');
    // Picks made for the old mode no longer fit: drop the queued ones and pick again.
    await removeQueuedAutoplay(player);
}

export function nextAutoplayMode(mode: AutoplayMode): AutoplayMode {
    return AUTOPLAY_MODE_LIST[(AUTOPLAY_MODE_LIST.indexOf(mode) + 1) % AUTOPLAY_MODE_LIST.length] ?? 'off';
}

/** Removes the tracks autoplay queued that haven't played yet. Returns how many. */
export async function removeQueuedAutoplay(player: Player): Promise<number> {
    let removed = 0;
    for (let index = player.queue.tracks.length - 1; index >= 0; index--) {
        if (!isAutoplayTrack(player.queue.tracks[index])) continue;
        await player.queue.splice(index, 1);
        removed++;
    }
    return removed;
}

// ── Song identity ─────────────────────────────────────────────────────────────

const NOISE =
    /\b(official|video|music|audio|lyrics?|letra|visuali[sz]er|hd|hq|4k|remaster(ed)?|explicit|clip|oficial|en vivo|live|version|mv)\b/g;

/** A " - …" ending that only describes the recording: "Remastered 2011", "Remix", "Live". */
const DESCRIPTOR = /^(\s|\d{4}|remix|edit|radio|extended|acoustic|acustico|mix|single|album|mono|stereo)*$/;

function clean(text: string): string {
    return text
        .replace(NOISE, ' ')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

/**
 * The same song across uploads: "Bad Bunny - Tití Me Preguntó (Official Video)" → "titi me pregunto",
 * "Bohemian Rhapsody - Remastered 2011" → "bohemian rhapsody".
 */
export function songKey(info: TrackInfoLike): string {
    const title = info.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const parts = title
        .replace(/[([{].*?[)\]}]/g, ' ')
        .replace(/\b(feat|ft|prod)\b\.?.*$/g, ' ')
        .split(/\s[-–—]\s/);

    // "Artist - Song" or "Song - Remastered 2011": drop trailing descriptions, then the artist in front.
    while (parts.length > 1 && DESCRIPTOR.test(clean(parts[parts.length - 1] ?? ''))) parts.pop();
    if (parts.length > 1) parts.shift();

    // Titles made only of such words ("Live", "Video") keep them: an empty key would match nothing.
    return clean(parts.join(' ')) || title.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** "Bad Bunny, Jhay Cortez - Topic" → "bad bunny". */
export function primaryArtist(author: string): string {
    return author
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s*-\s*topic$/, '')
        .replace(/vevo$/, '')
        .split(/,|&|\bx\b|\bfeat\.?|\bft\.?|\bwith\b|\by\b/)[0]
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

// ── Session memory ───────────────────────────────────────────────────────────

/** Called on every trackStart: songs played this session are never picked again. */
export async function rememberPlayed(player: Player, track: TrackLike): Promise<void> {
    const played = (await player.data.get('autoplayPlayed')) ?? [];
    const keys = [track.info.identifier, songKey(track.info)].filter((key): key is string => Boolean(key));
    await player.data.set(
        'autoplayPlayed',
        [...keys, ...played.filter((key) => !keys.includes(key))].slice(0, PLAYED_MEMORY)
    );
}

/** An autoplay track skipped early: leave its artist out for the rest of the session. */
export async function noteSkip(player: Player): Promise<void> {
    const current = player.queue.current;
    if (!current || !isAutoplayTrack(current) || player.position > DISLIKE_WINDOW_MS) return;

    const artist = primaryArtist(current.info.author);
    if (!artist) return;
    const disliked = (await player.data.get('autoplayDisliked')) ?? [];
    if (!disliked.includes(artist))
        await player.data.set('autoplayDisliked', [artist, ...disliked].slice(0, DISLIKED_MEMORY));
}

// ── Picking ──────────────────────────────────────────────────────────────────

async function search(player: Player, query: string, source?: SearchSources): Promise<Track[]> {
    const result = await player.search({ query, source, requester: AUTOPLAY_REQUESTER }).catch(() => null);
    return result?.tracks ?? [];
}

/** YouTube's "Mix" of a song: the best "similar songs" list there is. Other sources are matched on YouTube Music first. */
async function mixOf(player: Player, seed: TrackLike): Promise<Track[]> {
    let identifier =
        seed.info.sourceName === 'youtube' || seed.info.sourceName === 'youtubemusic'
            ? seed.info.identifier
            : undefined;
    if (!identifier) {
        const [match] = await search(
            player,
            `${seed.info.author ?? ''} ${seed.info.title}`,
            SearchSources.YoutubeMusic
        );
        identifier = match?.info.identifier;
    }
    if (!identifier) return [];
    return search(player, `https://www.youtube.com/watch?v=${identifier}&list=RD${identifier}`);
}

async function candidatesFor(player: Player, mode: Exclude<AutoplayMode, 'off'>, seed: TrackLike): Promise<Track[]> {
    if (mode === 'similar') return mixOf(player, seed);

    if (mode === 'artist') {
        const artist = primaryArtist(seed.info.author ?? '');
        if (!artist) return mixOf(player, seed);
        const [songs, mix] = await Promise.all([
            search(player, artist, SearchSources.YoutubeMusic),
            mixOf(player, seed)
        ]);
        return [...songs, ...mix].filter((track) => primaryArtist(track.info.author).includes(artist));
    }

    // discovery: mixes of up to three songs people picked this session, interleaved.
    const picked = [seed, ...player.queue.history].filter((track, index) => index === 0 || !isAutoplayTrack(track));
    const seeds = shuffle(unique(picked, (track) => songKey(track.info))).slice(0, 3);
    const mixes = await Promise.all(seeds.map((track) => mixOf(player, track)));
    const seedArtist = primaryArtist(seed.info.author ?? '');
    return interleave(mixes).sort(
        (a, b) =>
            Number(primaryArtist(a.info.author) === seedArtist) - Number(primaryArtist(b.info.author) === seedArtist)
    );
}

/**
 * Queues the next autoplay tracks after `seed` (normally the last song). Returns how many it queued.
 * Safe to call from Hoshimi's autoplay function: it only searches and adds to the queue.
 */
export async function fillAutoplay(player: Player, seed: TrackLike | null): Promise<number> {
    const mode = await getAutoplayMode(player);
    if (mode === 'off' || !seed) return 0;

    const played = new Set((await player.data.get('autoplayPlayed')) ?? []);
    const disliked = new Set((await player.data.get('autoplayDisliked')) ?? []);
    const queued = new Set(player.queue.tracks.map((track) => songKey(track.info)));
    queued.add(songKey(seed.info));
    if (seed.info.identifier) played.add(seed.info.identifier);
    for (const track of player.queue.history) played.add(track.info.identifier);

    const fits = (track: Track) => {
        const { info } = track;
        if (info.isStream || info.length < MIN_LENGTH_MS || info.length > MAX_LENGTH_MS) return false;
        const key = songKey(info);
        if (!key || played.has(key) || played.has(info.identifier) || queued.has(key)) return false;
        return !disliked.has(primaryArtist(info.author));
    };

    const candidates = unique((await candidatesFor(player, mode, seed)).filter(fits), (track) => songKey(track.info));

    // A little randomness among the best matches, and (outside "mismo artista") one song per artist per batch.
    const pool = shuffle(candidates.slice(0, 12));
    const picks: Track[] = [];
    // "descubrir" also avoids the artist that just played; "similares" may repeat it once.
    const artists = new Set(mode === 'discovery' ? [primaryArtist(seed.info.author ?? '')] : []);
    for (const track of pool) {
        const artist = primaryArtist(track.info.author);
        if (mode !== 'artist' && artists.has(artist)) continue;
        artists.add(artist);
        picks.push(track);
        if (picks.length === BATCH_SIZE) break;
    }
    // Not enough different artists: top up with what's left rather than stop the music.
    for (const track of pool) {
        if (picks.length === BATCH_SIZE) break;
        if (!picks.includes(track)) picks.push(track);
    }

    // The search took a while: the mode may have changed, the player stopped, or something else been queued.
    if (!picks.length || player.destroyed || player.queue.size || (await getAutoplayMode(player)) !== mode) return 0;
    await player.queue.add(picks);
    return picks.length;
}

/**
 * Fills ahead when the last queued song starts, so the queue never runs dry and "up next" shows the pick.
 * Not while repeating (the queue never ends then). Returns how many tracks it queued.
 */
export async function ensureUpcoming(player: Player): Promise<number> {
    if (player.queue.size || player.loop !== LoopMode.Off || !player.queue.current) return 0;
    return fillAutoplay(player, player.queue.current);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function unique<T>(items: T[], key: (item: T) => string): T[] {
    const seen = new Set<string>();
    return items.filter((item) => {
        const value = key(item);
        if (seen.has(value)) return false;
        seen.add(value);
        return true;
    });
}

function shuffle<T>(items: T[]): T[] {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1));
        [copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
    }
    return copy;
}

function interleave<T>(lists: T[][]): T[] {
    const result: T[] = [];
    for (let index = 0; lists.some((list) => index < list.length); index++) {
        for (const list of lists) if (index < list.length) result.push(list[index] as T);
    }
    return result;
}

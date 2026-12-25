import { type FunctionDeclaration, Type } from '@google/genai';

/**
 * Music tools the chatbot (Gemini function calling) can use. This file only describes them and
 * carries no Discord or Hoshimi code, so the standalone chat worker can import it: the calls are
 * executed by the bot process, which owns the voice connections (see `src/music/MusicController.ts`).
 */

export const MUSIC_TOOL_NAMES = [
    'search_music',
    'play_music',
    'get_music_queue',
    'control_music',
    'set_volume',
    'set_autoplay'
] as const;
export type MusicToolName = (typeof MUSIC_TOOL_NAMES)[number];

export const MUSIC_CONTROL_ACTIONS = ['pause', 'resume', 'skip', 'previous', 'stop', 'shuffle'] as const;
export type MusicControlAction = (typeof MUSIC_CONTROL_ACTIONS)[number];

/** Who asked and where: the bot joins this user's voice channel and posts "Now playing" in this text channel. */
export interface MusicToolContext {
    guildId: string;
    textChannelId: string;
    userId: string;
    displayName: string;
}

export interface MusicToolCall {
    name: string;
    args: Record<string, unknown>;
    context: MusicToolContext;
}

/** Sent back to Gemini as the function response. `message` is a one-line summary of what happened. */
export interface MusicToolResult {
    ok: boolean;
    message: string;
    [key: string]: unknown;
}

/** Runs a tool call: in-process (bot) or through Redis (standalone chat worker → bot). */
export interface MusicToolPort {
    run(call: MusicToolCall): Promise<MusicToolResult>;
    close(): Promise<void>;
}

export function isMusicToolName(name: string): name is MusicToolName {
    return (MUSIC_TOOL_NAMES as readonly string[]).includes(name);
}

export const MUSIC_TOOL_INSTRUCTION = [
    "You can play music in the user's voice channel with your tools.",
    'When someone asks you to play, put on, queue or add a song, artist, playlist or URL, call play_music right away',
    '(it joins their voice channel by itself); do not ask for confirmation.',
    'Use search_music only when they want to see options; to play one of the results, pass its url to play_music.',
    'Use control_music to pause, resume, skip, go back, stop or shuffle, set_volume for the volume,',
    'set_autoplay for what plays when the queue ends, and get_music_queue to say what is playing.',
    'Base your answer on the tool result: if ok is false, explain its message to the user; never claim something',
    'played or changed unless the tool said so. Keep confirmations short and do not repeat full URLs.'
].join(' ');

/**
 * `parameters` (Gemini's OpenAPI-style schema) rather than `parametersJsonSchema`: every model accepts it.
 * A tool without arguments has no `parameters` at all (an OBJECT with no properties is rejected).
 */
export const MUSIC_TOOL_DECLARATIONS: FunctionDeclaration[] = [
    {
        name: 'search_music',
        description: 'Searches for songs without playing anything. Returns titles, authors, durations and urls.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                query: { type: Type.STRING, description: 'Song name, artist, or both.' },
                limit: { type: Type.INTEGER, description: 'How many results, 1 to 10 (default 5).' }
            },
            required: ['query']
        }
    },
    {
        name: 'play_music',
        description:
            "Joins the requesting user's voice channel and plays a song, or adds it to the queue if something is already playing. " +
            'Accepts a search text, a song/playlist URL, or a url returned by search_music. Playlists are queued whole.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                query: { type: Type.STRING, description: 'What to play: "artist - song", free text, or a URL.' }
            },
            required: ['query']
        }
    },
    {
        name: 'get_music_queue',
        description: 'Returns the track playing now, the next tracks in the queue, and the player state.'
    },
    {
        name: 'control_music',
        description: 'Controls the current player: pause, resume, skip, previous (go back), stop (and leave), shuffle.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                action: { type: Type.STRING, format: 'enum', enum: [...MUSIC_CONTROL_ACTIONS] }
            },
            required: ['action']
        }
    },
    {
        name: 'set_volume',
        description: 'Sets the player volume, from 0 to 100.',
        parameters: {
            type: Type.OBJECT,
            properties: { volume: { type: Type.INTEGER, description: 'From 0 to 100.' } },
            required: ['volume']
        }
    },
    {
        name: 'set_autoplay',
        description:
            'Sets what plays when the queue runs out: off, similar (songs like the last one), artist (more of the same ' +
            'artist) or discovery (a mix of the whole session, favouring new artists).',
        parameters: {
            type: Type.OBJECT,
            properties: {
                mode: { type: Type.STRING, format: 'enum', enum: ['off', 'similar', 'artist', 'discovery'] }
            },
            required: ['mode']
        }
    }
];

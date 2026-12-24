/** Shared visual constants. Swap the emoji strings for custom `<:name:id>` emojis if you have them. */
export const Colors = {
    /** Accent bar of the music containers. */
    Primary: 0x5865f2,
    /** Accent bar of the filters panel. */
    Accent: 0xeb459e,
    Success: 0x57f287,
    Error: 0xed4245,
    Warning: 0xfee75c
} as const;

export const Emojis = {
    success: '✅',
    error: '❌',
    previous: '⏮️',
    pause: '⏸️',
    resume: '▶️',
    next: '⏭️',
    stop: '⏹️',
    shuffle: '🔀',
    loop: '🔁',
    loopTrack: '🔂',
    music: '🎶',
    autoplay: '📻',
    volumeDown: '🔉',
    volumeUp: '🔊',
    queue: '📜',
    lyrics: '🎤',
    filter: '🎛️'
} as const;

/** customId prefixes of the music components (`src/components`): `<prefix>:<action>[:<arg>]`. */
export const CustomIds = {
    /** Buttons of the "Now playing" message. */
    player: 'player',
    /** Pages, jump/remove menus and buttons of the queue view. */
    queue: 'queue',
    /** Filter buttons and menus (now playing and the /filter panel). */
    filter: 'filter'
} as const;

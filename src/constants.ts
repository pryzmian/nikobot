/** Shared visual constants. Swap the emoji strings for custom `<:name:id>` emojis if you have them. */
export const Colors = {
    Primary: 0x2b2d31,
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
    music: '🎶'
} as const;

/** Prefix of every player-control button customId; the handler matches `player:<action>`. */
export const PLAYER_BUTTON_PREFIX = 'player';

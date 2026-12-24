/** Plain, serializable requester stored on each track (survives Redis queue persistence). */
/** Why an idle-disconnect timeout was scheduled. */
export type IdleReason = 'queueEnd' | 'empty';

export interface TrackRequesterData {
    id: string;
    username: string;
    avatarUrl: string;
}

declare module 'hoshimi' {
    interface CustomizableTrack {
        requester: TrackRequesterData;
    }

    interface CustomizablePlayerStorage {
        /** Read by Hoshimi itself to decide whether to run the autoplay function on queue end. */
        enabledAutoplay: boolean;
        /** Id of the last "Now playing" message, deleted/replaced on the next track. */
        nowPlayingMessageId: string;
        /** Set while no human is left in the bot's voice channel (see music/emptyChannel.ts). */
        aloneSince: number;
        /** The player was paused because the channel emptied, so it resumes when someone rejoins. */
        pausedByEmpty: boolean;
        /** Autoplay mode (see music/autoplay.ts); `enabledAutoplay` mirrors `mode !== 'off'`. */
        autoplayMode: string;
        /** Ids and song keys played this session, newest first: autoplay never picks them again. */
        autoplayPlayed: string[];
        /** Artists whose autoplay tracks were skipped early: left out for the session. */
        autoplayDisliked: string[];
        /** Filter preset applied with /filter or the menus (`off` or a key of FILTER_PRESETS). */
        activeFilter: string;
    }
}

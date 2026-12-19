/** Plain, serializable requester stored on each track (survives Redis queue persistence). */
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
    }
}

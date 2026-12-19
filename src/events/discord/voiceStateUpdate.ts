import { createEvent } from 'seyfert';
import { checkVoiceChannel } from '../../music/emptyChannel';

/** Pauses and leaves when the bot is left alone in its voice channel; resumes when someone comes back. */
export default createEvent({
    data: { name: 'voiceStateUpdate' },
    async run([state, old], client) {
        // The bot's own voice state is handled by Hoshimi (raw.ts) and the playerMove event.
        if (state.userId === client.botId) return;

        const player = client.music.getPlayer(state.guildId);
        if (!player?.voiceId) return;

        const touchesPlayer = state.channelId === player.voiceId || old?.channelId === player.voiceId;
        if (!touchesPlayer || state.channelId === old?.channelId) return; // mute/deafen etc.

        await checkVoiceChannel(client, player, { userId: state.userId, channelId: state.channelId ?? null });
    }
});

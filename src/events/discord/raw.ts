import type { Hoshimi } from 'hoshimi';
import { createEvent } from 'seyfert';

type VoicePacket = Parameters<Hoshimi['updateVoiceState']>[0];
const VOICE_PACKETS = new Set(['VOICE_STATE_UPDATE', 'VOICE_SERVER_UPDATE', 'CHANNEL_DELETE']);

/** Feeds Discord voice packets to Hoshimi so it can hand the voice session to NodeLink. */
export default createEvent({
    data: { name: 'raw' },
    async run(packet, client) {
        if (!packet.t || !VOICE_PACKETS.has(packet.t)) return;
        await client.music.updateVoiceState(packet as unknown as VoicePacket);
    }
});

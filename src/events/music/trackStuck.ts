import { createEvent } from 'seyfert';

export default createEvent({
    data: { name: 'trackStuck' },
    async run(player, _track, payload, client) {
        client.logger.warn(`[music] Track stuck for ${payload.thresholdMs}ms in ${player.guildId}, skipping`);
        await player.skip({ throwError: false }).catch(() => null);
    }
});

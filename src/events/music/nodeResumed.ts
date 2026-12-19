import { createEvent } from 'seyfert';

export default createEvent({
    data: { name: 'nodeResumed' },
    run(node, players, _payload, client) {
        client.logger.info(`[music] Node "${node.id}" resumed its session with ${players.length} player(s)`);
    }
});

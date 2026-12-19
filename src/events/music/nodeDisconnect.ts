import { createEvent } from 'seyfert';

export default createEvent({
    data: { name: 'nodeDisconnect' },
    run(node, client) {
        client.logger.warn(`[music] Node "${node.id}" disconnected`);
    }
});

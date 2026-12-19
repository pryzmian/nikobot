import { createEvent } from 'seyfert';

export default createEvent({
    data: { name: 'nodeReconnecting' },
    run(node, retriesLeft, delay, client) {
        client.logger.warn(`[music] Node "${node.id}" reconnecting in ${delay}ms (${retriesLeft} retries left)`);
    }
});

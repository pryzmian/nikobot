import { createEvent } from 'seyfert';

export default createEvent({
    data: { name: 'nodeReady' },
    run(node, retries, _payload, client) {
        client.logger.info(`[music] Node "${node.id}" ready${retries ? ` after ${retries} retries` : ''}`);
    }
});

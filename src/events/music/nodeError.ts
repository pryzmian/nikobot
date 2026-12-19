import { createEvent } from 'seyfert';

export default createEvent({
    data: { name: 'nodeError' },
    run(node, error, client) {
        client.logger.error(`[music] Node "${node.id}" error:`, error);
    }
});

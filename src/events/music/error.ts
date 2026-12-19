import { createEvent } from 'seyfert';

export default createEvent({
    data: { name: 'error' },
    run(error, client) {
        client.logger.error('[music] Manager error:', error);
    }
});

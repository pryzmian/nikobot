import { ActivityType, createEvent, PresenceUpdateStatus } from 'seyfert';

export default createEvent({
    data: { name: 'botReady', once: true },
    async run(user, client) {
        client.logger.info(`Logged in as ${user.username}`);

        // Hoshimi connects to NodeLink once it knows who the bot is.
        client.music.init({ id: user.id, username: user.username });

        client.gateway.setPresence({
            status: PresenceUpdateStatus.Online,
            activities: [{ name: 'music & your questions', type: ActivityType.Listening }],
            since: null,
            afk: false
        });

        // Only uploads when the command definitions changed since the last boot.
        await client.uploadCommands({ cachePath: './commands.json' });
    }
});

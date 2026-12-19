import { type Player, type Track } from 'hoshimi';
import { ActionRow, Button, ButtonStyle, Embed } from 'seyfert';
import { Colors, Emojis, PLAYER_BUTTON_PREFIX } from '../constants';

export type PlayerButtonAction = 'previous' | 'pause' | 'skip' | 'stop' | 'shuffle';

/** `90_061_000` -> `25:01:01`, `61_000` -> `01:01`. */
export function formatDuration(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (value: number) => value.toString().padStart(2, '0');
    return hours ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function trackLength(track: Track): string {
    return track.info.isStream ? 'LIVE' : formatDuration(track.info.length);
}

/** `[Title](url)` with markdown-breaking characters stripped from the title. */
export function trackLink(track: Track): string {
    const title = track.info.title.replace(/[[\]()]/g, '').slice(0, 80);
    return `[${title}](${track.info.uri})`;
}

export function progressBar(position: number, length: number, size = 15): string {
    if (!length) return `🔘${'▬'.repeat(size - 1)}`;
    const filled = Math.min(size - 1, Math.round((position / length) * (size - 1)));
    return `${'▬'.repeat(filled)}🔘${'▬'.repeat(size - 1 - filled)}`;
}

export function nowPlayingEmbed(track: Track, player?: Player): Embed {
    const embed = new Embed()
        .setColor(Colors.Primary)
        .setAuthor({ name: track.requester.username, iconUrl: track.requester.avatarUrl })
        .setDescription(`**Now playing ${Emojis.music}**\n${trackLink(track)}\nby **${track.info.author}**`)
        .addFields({ name: 'Duration', value: trackLength(track), inline: true });

    if (track.info.artworkUrl) embed.setThumbnail(track.info.artworkUrl);

    if (player) {
        embed.addFields({ name: 'Volume', value: `${player.volume}%`, inline: true });
        if (player.queue.size) embed.setFooter({ text: `${player.queue.size} more in queue` });
    }

    return embed;
}

export function playerControls(paused = false): ActionRow<Button> {
    const button = (action: PlayerButtonAction, emoji: string, style = ButtonStyle.Secondary) =>
        new Button().setCustomId(`${PLAYER_BUTTON_PREFIX}:${action}`).setEmoji(emoji).setStyle(style);

    return new ActionRow<Button>().addComponents(
        button('previous', Emojis.previous),
        button('pause', paused ? Emojis.resume : Emojis.pause, paused ? ButtonStyle.Success : ButtonStyle.Secondary),
        button('skip', Emojis.next),
        button('shuffle', Emojis.shuffle),
        button('stop', Emojis.stop, ButtonStyle.Danger)
    );
}

/** Small helper for consistent one-line replies. */
export function infoEmbed(description: string, color: number = Colors.Primary): Embed {
    return new Embed().setColor(color).setDescription(description);
}

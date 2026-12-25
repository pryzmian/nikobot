import { LoopMode, type Player, type Track } from 'hoshimi';
import {
    ActionRow,
    Button,
    ButtonStyle,
    Container,
    Section,
    Separator,
    Spacing,
    StringSelectMenu,
    StringSelectOption,
    TextDisplay,
    Thumbnail
} from 'seyfert';
import { Colors, CustomIds, Emojis } from '../constants';
import { container, text_ } from '../utils/messages';
import { truncate } from '../utils/text';
import { AUTOPLAY_MODES, getAutoplayMode, isAutoplayTrack } from './autoplay';
import { activeFilter, FILTER_PRESETS, type FilterChoice, type FilterPreset, filterLabel } from './filters';

export { errorNotice, notice, v2 } from '../utils/messages';

/*
 * Every music message is a Components V2 message: one Container (accent bar) holding text, sections,
 * separators and action rows. V2 messages carry no `content` or `embeds`, and need the IsComponentsV2 flag.
 */

/** Discord caps a V2 message at 40 components and 4000 characters of text in total. */
export const QUEUE_PAGE_SIZE = 10;
const LYRICS_MAX_CHARS = 3500;
export const MAX_VOLUME = 150;
const VOLUME_STEP = 10;

/** A track as the queue may hold it: lazy playlist entries only carry partial info. */
interface TrackLike {
    info: { title: string; author?: string; uri?: string; length?: number; isStream?: boolean };
    requester?: { id?: string; username?: string } | null;
}

function separator(spacing = Spacing.Small): Separator {
    return new Separator().setDivider(true).setSpacing(spacing);
}

/** Text with the track's artwork on the right, or just the text when there is none. */
function withArtwork(track: TrackLike & { info: { artworkUrl?: string | null } }, ...texts: TextDisplay[]) {
    const artwork = track.info.artworkUrl;
    if (!artwork) return texts;
    return [new Section().addComponents(...texts).setAccessory(new Thumbnail().setMedia(artwork))];
}

/** `90_061_000` -> `25:01:01`, `61_000` -> `01:01`. */
export function formatDuration(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (value: number) => value.toString().padStart(2, '0');
    return hours ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function trackLength(track: TrackLike): string {
    if (track.info.isStream) return 'EN VIVO';
    return track.info.length ? formatDuration(track.info.length) : '--:--';
}

/** `[Title](url)` with markdown-breaking characters stripped from the title. */
export function trackLink(track: TrackLike): string {
    const title = track.info.title.replace(/[[\]()]/g, '').slice(0, 80);
    // Very long urls would eat the 4000 characters a message can hold (a queue page has 10 links).
    const uri = track.info.uri;
    return uri && uri.length <= 150 ? `[${title}](${uri})` : `**${title}**`;
}

export function progressBar(position: number, length: number, size = 14): string {
    if (!length) return `🔘${'▬'.repeat(size - 1)}`;
    const filled = Math.min(size - 1, Math.round((position / length) * (size - 1)));
    return `${'▬'.repeat(filled)}🔘${'▬'.repeat(size - 1 - filled)}`;
}

export function loopLabel(mode: LoopMode): string {
    return mode === LoopMode.Track ? 'canción' : mode === LoopMode.Queue ? 'cola' : 'no';
}

export function nextLoopMode(mode: LoopMode): LoopMode {
    return mode === LoopMode.Off ? LoopMode.Track : mode === LoopMode.Track ? LoopMode.Queue : LoopMode.Off;
}

export function clampVolume(volume: number): number {
    return Math.min(MAX_VOLUME, Math.max(0, Math.round(volume)));
}

/** Short, stable id of a queued track, so a menu choice can be checked against the queue as it is now. */
export function trackKey(track: TrackLike): string {
    let hash = 5381;
    for (const char of track.info.uri ?? track.info.title) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
    return hash.toString(36);
}

function totalLength(tracks: TrackLike[]): number {
    return tracks.reduce((total, track) => total + (track.info.length ?? 0), 0);
}

// ── Now playing ──────────────────────────────────────────────────────────────

export type PlayerAction =
    'previous' | 'pause' | 'skip' | 'shuffle' | 'stop' | 'loop' | 'autoplay' | 'voldown' | 'volup' | 'queue' | 'lyrics';

const playerButton = (action: PlayerAction) => new Button().setCustomId(`${CustomIds.player}:${action}`);

/** "Now playing": track with artwork, progress, state, what's next, controls and a filter menu. */
export async function nowPlayingView(player: Player, track: Track): Promise<Container> {
    const autoplayMode = await getAutoplayMode(player);
    const autoplay = autoplayMode !== 'off';
    const filter = await activeFilter(player);
    const upcoming = player.queue.tracks as TrackLike[];

    const heading = player.paused ? `${Emojis.pause} En pausa` : `${Emojis.music} Reproduciendo ahora`;
    const title = text_(
        [
            `-# ${heading}`,
            `### ${trackLink(track)}`,
            track.info.author,
            isAutoplayTrack(track)
                ? `-# ${Emojis.autoplay} Elegida por el autoplay (${AUTOPLAY_MODES[autoplayMode].label})`
                : `-# Pedido por ${track.requester.username}`
        ].join('\n')
    );

    const progress = track.info.isStream
        ? '🔴 **EN VIVO**'
        : `\`${formatDuration(player.position)}\` ${progressBar(player.position, track.info.length)} \`${trackLength(track)}\``;

    const state = [
        `Volumen **${player.volume}%**`,
        `Repetir **${loopLabel(player.loop)}**`,
        `Autoplay **${AUTOPLAY_MODES[autoplayMode].label}**`,
        `Filtro **${filterLabel(filter)}**`
    ].join(' · ');

    const [next] = upcoming;
    const nextUp = next
        ? `-# A continuación: ${truncate(`${next.info.title} — ${next.info.author ?? ''}`, 70)} · ${upcoming.length} en cola · ${formatDuration(totalLength(upcoming))}`
        : `-# No hay más canciones en la cola${autoplay ? ': el autoplay elegirá la siguiente.' : '.'}`;

    const controls = new ActionRow<Button>().addComponents(
        playerButton('previous').setEmoji(Emojis.previous).setStyle(ButtonStyle.Secondary),
        playerButton('pause')
            .setEmoji(player.paused ? Emojis.resume : Emojis.pause)
            .setStyle(player.paused ? ButtonStyle.Success : ButtonStyle.Primary),
        playerButton('skip').setEmoji(Emojis.next).setStyle(ButtonStyle.Secondary),
        playerButton('shuffle').setEmoji(Emojis.shuffle).setStyle(ButtonStyle.Secondary),
        playerButton('stop').setEmoji(Emojis.stop).setStyle(ButtonStyle.Danger)
    );

    const settings = new ActionRow<Button>().addComponents(
        playerButton('loop')
            .setEmoji(player.loop === LoopMode.Track ? Emojis.loopTrack : Emojis.loop)
            .setLabel(`Repetir: ${loopLabel(player.loop)}`)
            .setStyle(player.loop === LoopMode.Off ? ButtonStyle.Secondary : ButtonStyle.Success),
        playerButton('autoplay')
            .setEmoji(Emojis.autoplay)
            .setLabel(autoplay ? `Autoplay: ${AUTOPLAY_MODES[autoplayMode].label}` : 'Autoplay')
            .setStyle(autoplay ? ButtonStyle.Success : ButtonStyle.Secondary),
        playerButton('voldown')
            .setEmoji(Emojis.volumeDown)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(player.volume <= 0),
        playerButton('volup')
            .setEmoji(Emojis.volumeUp)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(player.volume >= MAX_VOLUME)
    );

    return container().addComponents(
        ...withArtwork(track, title),
        new Section()
            .addComponents(text_(progress))
            .setAccessory(
                playerButton('lyrics').setEmoji(Emojis.lyrics).setLabel('Letra').setStyle(ButtonStyle.Secondary)
            ),
        separator(),
        new Section()
            .addComponents(text_(`-# ${state}`), text_(nextUp))
            .setAccessory(
                playerButton('queue').setEmoji(Emojis.queue).setLabel('Cola').setStyle(ButtonStyle.Secondary)
            ),
        controls,
        settings,
        new ActionRow<StringSelectMenu>().addComponents(filterMenu(filter, 'np'))
    );
}

export function volumeAfter(player: Player, action: 'voldown' | 'volup'): number {
    return clampVolume(player.volume + (action === 'volup' ? VOLUME_STEP : -VOLUME_STEP));
}

// ── Filters ──────────────────────────────────────────────────────────────────

/** Where a filter menu lives, so its handler re-renders the right view. */
export type FilterMenuView = 'np' | 'panel';

function filterMenu(active: FilterChoice, view: FilterMenuView): StringSelectMenu {
    const options = [
        new StringSelectOption()
            .setLabel('Sin filtro')
            .setValue('off')
            .setEmoji('⭕')
            .setDefault(active === 'off'),
        ...(Object.keys(FILTER_PRESETS) as FilterPreset[]).map((id) =>
            new StringSelectOption()
                .setLabel(FILTER_PRESETS[id].label)
                .setValue(id)
                .setDescription(FILTER_PRESETS[id].description)
                .setDefault(active === id)
        )
    ];
    return new StringSelectMenu()
        .setCustomId(`${CustomIds.filter}:select:${view}`)
        .setPlaceholder(`${Emojis.filter} Filtro de audio`)
        .addOption(...options);
}

/** `/filter` without a preset: every filter with an Apply button, a compact menu and a reset button. */
export async function filtersView(player: Player): Promise<Container> {
    const active = await activeFilter(player);

    const rows = (Object.keys(FILTER_PRESETS) as FilterPreset[]).map((id) =>
        new Section()
            .addComponents(text_(`**${FILTER_PRESETS[id].label}**\n-# ${FILTER_PRESETS[id].description}`))
            .setAccessory(
                new Button()
                    .setCustomId(`${CustomIds.filter}:apply:${id}`)
                    .setLabel(active === id ? 'Activo' : 'Aplicar')
                    .setStyle(active === id ? ButtonStyle.Success : ButtonStyle.Secondary)
            )
    );

    return container(Colors.Accent).addComponents(
        text_(
            `### ${Emojis.filter} Filtros de audio\nActivo: **${filterLabel(active)}** · se aplica a toda la sesión, no solo a esta canción.`
        ),
        separator(),
        ...rows,
        separator(),
        new ActionRow<StringSelectMenu>().addComponents(filterMenu(active, 'panel')),
        new ActionRow<Button>().addComponents(
            new Button()
                .setCustomId(`${CustomIds.filter}:reset`)
                .setLabel('Quitar filtros')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(active === 'off')
        )
    );
}

// ── Queue ────────────────────────────────────────────────────────────────────

export function queuePages(player: Player): number {
    return Math.max(1, Math.ceil(player.queue.size / QUEUE_PAGE_SIZE));
}

/** One page of the queue, with page buttons, jump/remove menus and shuffle/clear. */
export function queueView(player: Player, requestedPage: number): Container {
    const tracks = player.queue.tracks as TrackLike[];
    const current = player.queue.current;
    const pages = queuePages(player);
    const page = Math.min(Math.max(1, Math.trunc(requestedPage) || 1), pages);
    const start = (page - 1) * QUEUE_PAGE_SIZE;
    const pageTracks = tracks.slice(start, start + QUEUE_PAGE_SIZE);

    const header = text_(
        [
            `### ${Emojis.queue} Cola de reproducción`,
            current ? `Sonando: ${trackLink(current)} · ${current.info.author}` : 'No hay nada sonando.',
            current && !current.info.isStream
                ? `-# ${formatDuration(player.position)} / ${trackLength(current)} · pedido por ${current.requester.username}`
                : ''
        ]
            .filter(Boolean)
            .join('\n')
    );

    const view = container().addComponents(...(current ? withArtwork(current, header) : [header]), separator());

    if (!pageTracks.length) {
        return view.addComponents(text_('*La cola está vacía.* Usa `/play` o pídeme una canción para añadir más.'));
    }

    const lines = pageTracks.map(
        (track, index) =>
            `\`${start + index + 1}.\` ${trackLink(track)} · ${truncate(track.info.author ?? '', 40)} · \`${trackLength(track)}\`${track.requester?.username ? ` · ${track.requester.username}` : ''}`
    );

    const pageButton = (target: number, slot: string) =>
        new Button().setCustomId(`${CustomIds.queue}:page:${target}:${slot}`).setStyle(ButtonStyle.Secondary);

    const options = pageTracks.map((track, index) =>
        new StringSelectOption()
            .setLabel(truncate(`${start + index + 1}. ${track.info.title}`, 100))
            .setDescription(truncate(`${track.info.author ?? ''} · ${trackLength(track)}`, 100))
            .setValue(`${start + index}:${trackKey(track)}`)
    );

    return view.addComponents(
        text_(lines.join('\n')),
        separator(),
        text_(`-# Página ${page} de ${pages} · ${tracks.length} canciones · ${formatDuration(totalLength(tracks))}`),
        new ActionRow<Button>().addComponents(
            pageButton(1, 'first')
                .setLabel('«')
                .setDisabled(page === 1),
            pageButton(page - 1, 'prev')
                .setLabel('‹ Anterior')
                .setDisabled(page === 1),
            pageButton(page, 'current').setLabel(`${page} / ${pages}`).setDisabled(true),
            pageButton(page + 1, 'next')
                .setLabel('Siguiente ›')
                .setDisabled(page === pages),
            pageButton(pages, 'last')
                .setLabel('»')
                .setDisabled(page === pages)
        ),
        new ActionRow<StringSelectMenu>().addComponents(
            new StringSelectMenu()
                .setCustomId(`${CustomIds.queue}:jump:${page}`)
                .setPlaceholder('Saltar a una canción de esta página…')
                .addOption(...options)
        ),
        new ActionRow<StringSelectMenu>().addComponents(
            new StringSelectMenu()
                .setCustomId(`${CustomIds.queue}:remove:${page}`)
                .setPlaceholder('Quitar canciones de la cola…')
                .setValuesLength({ min: 1, max: options.length })
                .addOption(...options)
        ),
        new ActionRow<Button>().addComponents(
            new Button()
                .setCustomId(`${CustomIds.queue}:shuffle:${page}`)
                .setEmoji(Emojis.shuffle)
                .setLabel('Mezclar')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(tracks.length < 2),
            new Button()
                .setCustomId(`${CustomIds.queue}:clear:${page}`)
                .setLabel('Vaciar cola')
                .setStyle(ButtonStyle.Danger)
        )
    );
}

// ── Lyrics ───────────────────────────────────────────────────────────────────

/** Lyrics of the playing track, or a notice when the node has none. */
export async function lyricsView(player: Player, track: Track) {
    // NodeLink ships a lyrics provider; `current()` asks the node for the playing track.
    const lyrics = await player.lyrics.current().catch(() => null);
    const text = lyrics?.text ?? lyrics?.lines.map((line) => line.line).join('\n');
    if (!text) return null;

    const source = lyrics?.provider ?? lyrics?.sourceName ?? 'desconocida';
    return container().addComponents(
        ...withArtwork(
            track,
            text_(`### ${Emojis.lyrics} ${truncate(`${track.info.title} — ${track.info.author}`, 200)}`)
        ),
        separator(),
        text_(truncate(text, LYRICS_MAX_CHARS)),
        text_(`-# Fuente: ${source}`)
    );
}

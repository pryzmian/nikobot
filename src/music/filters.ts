import type { Player } from 'hoshimi';

/** Audio filter presets. One at a time: applying one resets the others, so they never stack in surprising ways. */
export const FILTER_PRESETS = {
    bassboost: {
        label: 'Bass boost',
        description: 'Graves más presentes, ideal para reggaetón y trap.',
        apply: (player: Player) =>
            player.filterManager.setEQBand([0.2, 0.15, 0.1, 0.05, 0].map((gain, band) => ({ band, gain })))
    },
    nightcore: {
        label: 'Nightcore',
        description: 'Más rápido y agudo.',
        apply: (player: Player) => player.filterManager.setNightcore()
    },
    vaporwave: {
        label: 'Vaporwave',
        description: 'Más lento y grave.',
        apply: (player: Player) => player.filterManager.setVaporwave()
    },
    '8d': {
        label: '8D',
        description: 'El sonido gira alrededor de tus auriculares.',
        apply: (player: Player) => player.filterManager.set('rotation', { rotationHz: 0.2 })
    },
    karaoke: {
        label: 'Karaoke',
        description: 'Atenúa la voz principal.',
        apply: (player: Player) => player.filterManager.setKaraoke()
    },
    tremolo: {
        label: 'Tremolo',
        description: 'Vibración rápida del volumen.',
        apply: (player: Player) => player.filterManager.setTremolo({ frequency: 4, depth: 0.6 })
    }
} as const;

export type FilterPreset = keyof typeof FILTER_PRESETS;
/** A preset, or `off` for no filter. */
export type FilterChoice = FilterPreset | 'off';

export const FILTER_CHOICES = ['off', ...(Object.keys(FILTER_PRESETS) as FilterPreset[])] as const;

export function isFilterChoice(value: string): value is FilterChoice {
    return (FILTER_CHOICES as readonly string[]).includes(value);
}

export function filterLabel(choice: FilterChoice): string {
    return choice === 'off' ? 'ninguno' : FILTER_PRESETS[choice].label;
}

/** The preset playing now (stored on the player, so it survives restarts with the rest of `player.data`). */
export async function activeFilter(player: Player): Promise<FilterChoice> {
    const stored = await player.data.get('activeFilter');
    return stored && isFilterChoice(stored) ? stored : 'off';
}

export async function applyFilter(player: Player, choice: FilterChoice): Promise<void> {
    await player.filterManager.reset();
    if (choice !== 'off') await FILTER_PRESETS[choice].apply(player);
    await player.data.set('activeFilter', choice);
}

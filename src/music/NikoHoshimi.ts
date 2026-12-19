import { type EventKey, Hoshimi, type HoshimiEvents, type HoshimiOptions } from 'hoshimi';

/**
 * The slice of Seyfert the manager needs. Kept structural (instead of `UsingClient`) so this
 * file doesn't depend on the registered client type, which itself depends on this plugin.
 */
export interface SeyfertEventBridge {
    /** Forwards to `client.events.emit(name, ...args)`. */
    emit(event: string, args: readonly unknown[]): Promise<void>;
    /** Whether a Seyfert event file is loaded for `event`. */
    has(event: string): boolean;
    onError(event: string, error: unknown): void;
}

/**
 * Hoshimi manager whose events flow through Seyfert's custom-event pipeline.
 *
 * Every `manager.emit(name, ...args)` Hoshimi makes internally is forwarded to
 * `client.events.emit(name, ...args)`, so music events are handled exactly like
 * gateway events: one `createEvent()` file per event under `src/events/music`,
 * hot-reloadable, and with failures reported through Seyfert.
 *
 * The typings live in `src/index.ts` (`CustomEvents` augmentation), which maps
 * every key of `HoshimiEvents` into Seyfert's `CustomEvents`.
 */
export class NikoHoshimi extends Hoshimi {
    /**
     * Not a `#private` field: Hoshimi may emit from inside its own constructor, before subclass
     * fields are initialized. Reading a `#private` field at that point throws; this is `undefined`.
     */
    declare private bridge: SeyfertEventBridge | undefined;

    public constructor(bridge: SeyfertEventBridge, options: HoshimiOptions) {
        super(options);
        this.bridge = bridge;
    }

    public override emit<K extends EventKey<HoshimiEvents>>(event: K, ...args: HoshimiEvents[K]): boolean {
        // Native listeners (`manager.on(...)`) keep working, handy for tests and one-off `once()` waits.
        // Only call the native emitter when someone listens: an unhandled `error` event would throw.
        const native = this.listenerCount(event) > 0 ? super.emit(event, ...args) : false;

        const bridge = this.bridge;
        if (!bridge) return native;

        const name = String(event);
        bridge.emit(name, args).catch((error: unknown) => bridge.onError(name, error));
        return bridge.has(name) || native;
    }

    /**
     * Hoshimi only builds debug strings when `listenerCount('debug') > 0`. Our listeners live in
     * Seyfert, so a loaded `debug` event file counts as a listener too.
     */
    public override debug(...[level, message]: Parameters<Hoshimi['debug']>): void {
        if (!this.bridge?.has('debug') && this.listenerCount('debug') === 0) return;
        this.emit('debug', level, typeof message === 'function' ? message() : message);
    }
}

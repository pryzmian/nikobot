import { Container, MessageFlags, TextDisplay } from 'seyfert';
import { Colors, Emojis } from '../constants';

/*
 * Components V2 helpers. A V2 message has no `content` or `embeds`: everything sits in components
 * (here, one Container with an accent bar), and the message needs the IsComponentsV2 flag.
 */

/** Body for `ctx.write`, `ctx.update`, `messages.write`...: the V2 flag, plus Ephemeral when asked. */
export function v2(components: Container[], options: { ephemeral?: boolean } = {}) {
    return {
        components,
        flags: options.ephemeral ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral : MessageFlags.IsComponentsV2
    };
}

/** A one-line message in a container, e.g. "⏭️ Saltada." */
export function notice(text: string, options: { color?: number; ephemeral?: boolean } = {}) {
    return v2([container(options.color).addComponents(text_(text))], options);
}

export function errorNotice(text: string, options: { ephemeral?: boolean } = { ephemeral: true }) {
    return notice(`${Emojis.error} ${text}`, { color: Colors.Error, ...options });
}

export function container(color: number = Colors.Primary): Container {
    return new Container().setColor(color);
}

export function text_(content: string): TextDisplay {
    return new TextDisplay().setContent(content);
}

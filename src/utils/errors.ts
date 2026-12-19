import {
    type CommandContext,
    type ComponentContext,
    type MenuCommandContext,
    MessageFlags,
    type UsingClient
} from 'seyfert';
import { Colors, Emojis } from '../constants';

// biome-ignore lint/suspicious/noExplicitAny: matches Seyfert's own `commands.defaults` signature
type AnyCommandContext = CommandContext | MenuCommandContext<any, never>;
type ReplyableContext = AnyCommandContext | ComponentContext;

function errorReply(ctx: ReplyableContext, description: string) {
    return ctx
        .editOrReply({
            flags: MessageFlags.Ephemeral,
            embeds: [{ color: Colors.Error, description: `${Emojis.error} ${description}` }]
        })
        .catch(() => null);
}

/** Shown to users when a command throws. The full error goes to the logger. */
export async function onCommandRunError(ctx: AnyCommandContext, error: unknown): Promise<void> {
    ctx.client.logger.error(`[command:${ctx.fullCommandName}]`, error);
    await errorReply(ctx, 'Something went wrong while running this command.');
}

export async function onComponentRunError(ctx: ComponentContext, error: unknown): Promise<void> {
    ctx.client.logger.error(`[component:${ctx.customId}]`, error);
    await errorReply(ctx, 'Something went wrong while handling this button.');
}

/** A middleware called `stop('reason')`: show the reason to the user. */
export async function onMiddlewaresError(ctx: ReplyableContext, reason: string): Promise<void> {
    await errorReply(ctx, reason);
}

export function onInternalError(client: UsingClient, target: { name?: string } | unknown, error?: unknown): void {
    const name = typeof target === 'object' && target && 'name' in target ? String(target.name) : 'unknown';
    client.logger.error(`[internal:${name}]`, error);
}

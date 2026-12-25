import { type CommandContext, type ComponentContext, type MenuCommandContext, type UsingClient } from 'seyfert';
import { errorNotice } from './messages';

// biome-ignore lint/suspicious/noExplicitAny: matches Seyfert's own `commands.defaults` signature
type AnyCommandContext = CommandContext | MenuCommandContext<any, never>;
type ReplyableContext = AnyCommandContext | ComponentContext;

function errorReply(ctx: ReplyableContext, description: string) {
    return ctx.editOrReply(errorNotice(description)).catch(() => null);
}

/** Shown to users when a command throws. The full error goes to the logger. */
export async function onCommandRunError(ctx: AnyCommandContext, error: unknown): Promise<void> {
    ctx.client.logger.error(`[command:${ctx.fullCommandName}]`, error);
    await errorReply(ctx, 'Algo salió mal al ejecutar este comando.');
}

export async function onComponentRunError(ctx: ComponentContext, error: unknown): Promise<void> {
    ctx.client.logger.error(`[component:${ctx.customId}]`, error);
    const reply = errorNotice('Algo salió mal al procesar esta acción.');
    // Once acknowledged, "editing the reply" would overwrite the player or queue message itself: answer apart.
    const acknowledged = ctx.interaction.replied || ctx.interaction.deferred;
    await (acknowledged ? ctx.followup(reply) : ctx.write(reply)).catch(() => null);
}

/** A middleware called `stop('reason')`: show the reason to the user. */
export async function onMiddlewaresError(ctx: ReplyableContext, reason: string): Promise<void> {
    await errorReply(ctx, reason);
}

export function onInternalError(client: UsingClient, target: { name?: string } | unknown, error?: unknown): void {
    const name = typeof target === 'object' && target && 'name' in target ? String(target.name) : 'unknown';
    client.logger.error(`[internal:${name}]`, error);
}

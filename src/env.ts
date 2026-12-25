import 'dotenv/config';
import { z } from 'zod';

const csv = z
    .string()
    .optional()
    .transform((value) =>
        (value ?? '')
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
    );

const bool = z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((value) => value === 'true' || value === '1');

const schema = z.object({
    NODE_ENV: z.enum(['development', 'production']).default('development'),
    /** Seyfert's command cache: commands are only re-uploaded when they change. Must be writable. */
    COMMANDS_CACHE_PATH: z.string().default('.cache/commands.json'),
    DISCORD_TOKEN: z.string().min(1, 'DISCORD_TOKEN is required'),
    OWNER_IDS: csv,

    GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required'),
    GEMINI_MODEL: z.string().default('gemini-flash-latest'),
    GEMINI_API_VERSION: z.string().default('v1beta'),
    /** Per-request limit before moving on to the next model (the job is retried if all of them time out). */
    GEMINI_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
    /** Gemini thinking budget in tokens; 0 turns thinking off where the model allows it. Unset: model default. */
    GEMINI_THINKING_BUDGET: z.coerce.number().int().min(0).optional(),
    /** Comma-separated models tried in order when the main one is overloaded or out of quota. */
    GEMINI_FALLBACK_MODELS: z
        .string()
        .default('gemini-flash-lite-latest')
        .transform((value) =>
            value
                .split(',')
                .map((model) => model.trim())
                .filter((model) => model && model !== 'none')
        ),
    CHATBOT_HISTORY_LIMIT: z.coerce.number().int().positive().default(30),
    /** Pastebin developer key: long code goes there and the reply links to it. Unset: it stays in the message. */
    PASTEBIN_API_KEY: z.string().optional(),
    /** `inline`: the bot process also runs the chat worker. `external`: run `pnpm worker` separately. */
    CHAT_WORKER_MODE: z.enum(['inline', 'external']).default('inline'),
    CHAT_WORKER_CONCURRENCY: z.coerce.number().int().positive().default(4),
    /** Global Gemini budget shared by all workers: at most RATE_MAX requests per RATE_WINDOW_MS. */
    CHAT_RATE_MAX: z.coerce.number().int().positive().default(15),
    CHAT_RATE_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    REDIS_URL: z.string().optional(),
    /** Keep Seyfert's cache in Redis (needs Redis 8+) when REDIS_URL is set. `false` keeps it in memory. */
    REDIS_CACHE: bool.default(true),

    NODELINK_HOST: z.string().default('localhost'),
    NODELINK_PORT: z.coerce.number().int().positive().default(2333),
    NODELINK_PASSWORD: z.string().default('youshallnotpass'),
    NODELINK_SECURE: bool,
    /** How long the bot stays in voice after the queue ends before leaving. */
    MUSIC_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(180_000),
    /** How long the bot stays (paused) in a voice channel with no humans before leaving. */
    MUSIC_EMPTY_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000)
});

/**
 * `KEY=` in .env (or Compose) means "not set". Without this, `z.coerce.number()` turns '' into 0:
 * an empty GEMINI_THINKING_BUDGET sent `thinkingBudget: 0`, and an empty timeout failed validation.
 */
const definedEnv = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value?.trim() !== ''));

const parsed = schema.safeParse(definedEnv);

if (!parsed.success) {
    console.error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
    process.exit(1);
}

/** Validated, typed environment. Import this instead of reading `process.env` directly. */
export const env = parsed.data;
export type Env = typeof env;

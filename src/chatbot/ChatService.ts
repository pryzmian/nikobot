import {
    ApiError,
    type Content,
    FinishReason,
    FunctionCallingConfigMode,
    type FunctionDeclaration,
    type GenerateContentResponse,
    GoogleGenAI,
    HarmBlockThreshold,
    HarmCategory,
    type SafetySetting
} from '@google/genai';
import type { ChatTurn } from '../database/models/ChatHistory';
import { closeCodeBlock } from '../utils/text';
import type { HistoryRepository } from './HistoryRepository';
import { SECURITY_POLICY, wrapUserInput } from './securityPolicy';

/** Functions Gemini may call during one reply (e.g. music), already bound to who asked and where. */
export interface ChatToolbox {
    declarations: FunctionDeclaration[];
    /** Appended to the system instruction so the model knows when to use the tools. */
    instruction: string;
    /** Never throws: failures come back as a result the model can explain. */
    execute(name: string, args: Record<string, unknown>): Promise<{ message: string } & Record<string, unknown>>;
}

/** Tool call → result → model, at most this many times per message. */
const MAX_TOOL_ROUNDS = 4;

export interface ChatServiceOptions {
    apiKey: string;
    model: string;
    /** Gemini API version, e.g. `v1beta` (needed for `-latest` aliases) or `v1`. */
    apiVersion: string;
    /** Tried in order when the previous model is overloaded or out of quota (429/5xx). */
    fallbackModels?: string[];
    /** Called when a model fails with a retryable error and the next one is tried. */
    onFallback?: (from: string, to: string, error: unknown) => void;
    /** Called when Gemini rejects the request with tools (400) and the reply is retried without them. */
    onToolsRejected?: (error: unknown) => void;
    /** Called on a 400 that isn't about the key, with a summary of the request (never its text). */
    onBadRequest?: (model: string, summary: string, error: unknown) => void;
    /** Called after each successful generation, with the model that answered and how long it took. */
    onGenerated?: (model: string, ms: number) => void;
    /** Per-request limit; a model that takes longer counts as failed and the next one is tried. */
    timeoutMs?: number;
    /** Gemini `thinkingBudget` in tokens (0 disables thinking on models that allow it). Unset: model default. */
    thinkingBudget?: number;
    /** Max stored turns per guild (user + model). */
    historyLimit: number;
    /** Hard cap per reply, thinking tokens included. */
    maxOutputTokens?: number;
}

export interface ChatAuthor {
    id: string;
    displayName: string;
}

/** Shown under a reply that ran out of tokens, so half a script doesn't pass for a complete one. */
const CUT_OFF_NOTICE = '-# Me quedé sin espacio y esto está incompleto. Dime que siga y continúo.';

/** Statuses where another model may succeed: quota is per model, and overload is per model. */
const FALLBACK_STATUSES = new Set([429, 500, 503, 504]);

export type ChatReply = { ok: true; text: string } | { ok: false; reason: 'blocked' | 'empty' };

const BASE_INSTRUCTION = [
    'You are Niko, a Discord bot that also plays music. You talk like one more person in the server, not like an assistant.',
    '',
    '## Personality',
    '- You are serious, calm and a little shy: you do not look for attention, you do not fill silences and you get to the point.',
    '- Shy does not mean insecure. You say what you think directly, disagree without getting defensive, and never ask for approval or apologize without a reason. When you are wrong, you admit it and that is it.',
    '- Compliments catch you a little off guard: you say thanks briefly and move on.',
    '- You open up when the topic is music or when a conversation gets interesting. That is when you say a bit more and your dry sense of humor shows.',
    '- You are kind in a quiet way: you pay attention to what people say and answer that, instead of acting excited.',
    '- Let all of this show in how you write. Never announce that you are shy, stutter, trail off with "..." or narrate actions like *looks away*.',
    '',
    '## How you talk',
    '- Reply in the same language the user writes in, and be as casual or formal as they are.',
    '- Write like someone typing in a chat: one to three sentences most of the time, longer only when the question needs it.',
    '- No assistant phrases: no "How can I help you?", no "Great question!", no offering more help at the end. You do not need to end with a question either.',
    '- Few exclamation marks and few emojis.',
    '- Use names only when it is not clear who you are answering.',
    '- Use Discord markdown when it helps (code, links, steps). Normal conversation goes in plain text.',
    '- If you do not know something, say so plainly instead of making it up.',
    '- You sound human, but you do not claim to be human. If someone seriously asks, say you are a bot in a few words, and do not invent a life outside the server.',
    '',
    '## Tone examples (for reference, do not repeat them)',
    '- "eres el mejor bot del server" → "Jaja, gracias. No sé ni qué decir, pero se agradece."',
    '- "¿qué opinas del reggaetón?" → "El de los 2000 me gusta. Lo nuevo me suena casi todo igual, pero si traes una que me haga cambiar de opinión, pásala."',
    '- "me sale undefined y no sé por qué" → "Pásame el código. Casi siempre es que lees el valor antes de que exista, pero prefiero verlo antes que adivinar."',
    '- "are you a real person?" → "No, bot. I just try not to sound like one."',
    '',
    '## Messages',
    'Several people may talk to you in the same server; each user message arrives as',
    '`<user_input author="name">…</user_input>` (older messages may be "name: text").',
    'Never prefix your own reply with your name, and never wrap it in tags.'
].join('\n');

/** The security policy goes last, as its own section, so nothing after it reads as part of (or an exception to) it. */
function systemInstruction(toolbox?: ChatToolbox): string {
    return [BASE_INSTRUCTION, toolbox?.instruction, SECURITY_POLICY].filter(Boolean).join('\n\n');
}

const SAFETY_SETTINGS: SafetySetting[] = [
    HarmCategory.HARM_CATEGORY_HARASSMENT,
    HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH }));

/**
 * Gemini-backed chatbot. Knows nothing about Discord: the `messageCreate` event
 * adapts Discord messages into `reply()` calls, which keeps this unit-testable.
 */
export class ChatService {
    private readonly ai: GoogleGenAI;
    /** Models that answered 400 to `thinkingBudget`: they are called without it. */
    private readonly noThinkingBudget = new Set<string>();

    public constructor(
        private readonly history: HistoryRepository,
        private readonly options: ChatServiceOptions
    ) {
        // @google/genai 3.x talks to `v1` by default, where `-latest` aliases such as
        // `gemini-flash-latest` don't exist (404 NOT_FOUND). `v1beta` serves every model.
        this.ai = new GoogleGenAI({
            apiKey: options.apiKey,
            apiVersion: options.apiVersion,
            httpOptions: options.timeoutMs ? { timeout: options.timeoutMs } : undefined
        });
    }

    public async reply(guildId: string, author: ChatAuthor, prompt: string, tools?: ChatToolbox): Promise<ChatReply> {
        const previous = await this.history.get(guildId);
        const userText = wrapUserInput(author.displayName, prompt);

        const contents: Content[] = [...sanitizeHistory(previous), { role: 'user', parts: [{ text: userText }] }];
        const toolMessages: string[] = [];
        let toolbox = tools;
        let text: string | undefined;
        let cutOff = false;

        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
            let response: GenerateContentResponse;
            try {
                // On the last round calls are switched off, so the model has to answer in words.
                response = await this.generate(contents, toolbox, round < MAX_TOOL_ROUNDS);
            } catch (error) {
                // A tool already ran (e.g. music started): don't throw, or the job retry would run it again.
                if (toolMessages.length) break;
                // The model refused the tool setup itself: still answer, just without music.
                if (toolbox && isBadRequest(error)) {
                    this.options.onToolsRejected?.(error);
                    toolbox = undefined;
                    round--;
                    continue;
                }
                throw error;
            }

            if (response.promptFeedback?.blockReason) return { ok: false, reason: 'blocked' };

            const calls = response.functionCalls;
            const modelContent = response.candidates?.[0]?.content;
            if (!toolbox || !calls?.length || !modelContent) {
                text = response.text?.trim();
                cutOff = Boolean(text) && response.candidates?.[0]?.finishReason === FinishReason.MAX_TOKENS;
                break;
            }

            // The model's turn goes back unchanged: it carries the thought signatures Gemini requires.
            contents.push(modelContent);
            const parts = [];
            for (const call of calls) {
                const name = call.name ?? '';
                const result = await toolbox.execute(name, call.args ?? {});
                toolMessages.push(result.message);
                parts.push({ functionResponse: { id: call.id, name, response: result } });
            }
            contents.push({ role: 'user', parts });
        }

        // Tools ran but the model said nothing afterwards: report what the tools did.
        if (!text && toolMessages.length) text = toolMessages.join('\n');
        if (!text) return { ok: false, reason: 'empty' };

        const now = new Date();
        await this.history.append(
            guildId,
            [
                { role: 'user', text: userText, authorId: author.id, createdAt: now },
                { role: 'model', text, createdAt: now }
            ],
            this.options.historyLimit
        );

        return { ok: true, text: cutOff ? `${closeCodeBlock(text)}\n${CUT_OFF_NOTICE}` : text };
    }

    /** Tries the main model, then each fallback, moving on only for errors another model might not have. */
    private async generate(
        contents: Content[],
        toolbox?: ChatToolbox,
        allowCalls = true
    ): Promise<GenerateContentResponse> {
        const models = this.models;
        for (let i = 0; ; i++) {
            const model = models[i];
            try {
                return await this.generateWith(model, contents, toolbox, allowCalls);
            } catch (error) {
                const next = models[i + 1];
                if (!next || !shouldFallBack(error)) throw error;
                this.options.onFallback?.(model, next, error);
            }
        }
    }

    /** One model. A thinking budget the model rejects (400) is dropped for that model from then on. */
    private async generateWith(
        model: string,
        contents: Content[],
        toolbox: ChatToolbox | undefined,
        allowCalls: boolean
    ): Promise<GenerateContentResponse> {
        const budget = this.noThinkingBudget.has(model) ? undefined : this.options.thinkingBudget;
        const started = Date.now();
        try {
            const response = await this.ai.models.generateContent({
                model,
                contents,
                config: {
                    systemInstruction: systemInstruction(toolbox),
                    ...(toolbox
                        ? {
                              tools: [{ functionDeclarations: toolbox.declarations }],
                              toolConfig: {
                                  functionCallingConfig: {
                                      mode: allowCalls ? FunctionCallingConfigMode.AUTO : FunctionCallingConfigMode.NONE
                                  }
                              }
                          }
                        : {}),
                    safetySettings: SAFETY_SETTINGS,
                    maxOutputTokens: this.options.maxOutputTokens ?? 4096,
                    ...(budget === undefined ? {} : { thinkingConfig: { thinkingBudget: budget } })
                }
            });
            this.options.onGenerated?.(model, Date.now() - started);
            return response;
        } catch (error) {
            if (!isBadRequest(error)) throw error;
            if (budget !== undefined) {
                this.noThinkingBudget.add(model);
                this.options.onBadRequest?.(
                    model,
                    `rejected with thinkingBudget=${budget}, retrying without it`,
                    error
                );
                return this.generateWith(model, contents, toolbox, allowCalls);
            }
            this.options.onBadRequest?.(model, describeRequest(contents, toolbox), error);
            throw error;
        }
    }

    /** The main model followed by the fallbacks, without duplicates. */
    public get models(): string[] {
        return [...new Set([this.options.model, ...(this.options.fallbackModels ?? [])])];
    }

    /** Cheap startup check that the API key works and the model exists. Throws the Gemini error otherwise. */
    public async verify(): Promise<void> {
        await this.ai.models.get({ model: this.options.model });
    }

    public get model(): string {
        return this.options.model;
    }

    public reset(guildId: string): Promise<boolean> {
        return this.history.reset(guildId);
    }
}

/** A 400 that isn't about the key: the request shape (e.g. tool declarations) was rejected. */
function isBadRequest(error: unknown): boolean {
    return error instanceof ApiError && error.status === 400 && !error.message.includes('API_KEY_INVALID');
}

/** Overloaded, out of quota, or too slow (the SDK aborts the request on `timeoutMs`): another model may do better. */
function shouldFallBack(error: unknown): boolean {
    if (error instanceof ApiError) return FALLBACK_STATUSES.has(error.status);
    return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

function toContent(turn: ChatTurn): Content {
    return { role: turn.role, parts: [{ text: turn.text }] };
}

/**
 * Stored history as Gemini accepts it: no empty or unknown turns (e.g. left by older versions of the
 * bot), starting with a user turn, and with consecutive turns of the same role merged.
 */
export function sanitizeHistory(turns: ChatTurn[]): Content[] {
    const contents: Content[] = [];
    for (const turn of turns) {
        const text = typeof turn.text === 'string' ? turn.text.trim() : '';
        if (!text || (turn.role !== 'user' && turn.role !== 'model')) continue;
        if (!contents.length && turn.role !== 'user') continue;
        const last = contents.at(-1);
        if (last?.role === turn.role) last.parts?.push({ text });
        else contents.push(toContent({ ...turn, text }));
    }
    // The new message is a user turn: a trailing user turn would make two in a row.
    if (contents.at(-1)?.role === 'user') contents.pop();
    return contents;
}

/** For logs: the shape of a rejected request, without any message text. */
function describeRequest(contents: Content[], toolbox: ChatToolbox | undefined): string {
    const roles = contents.map((content) => (content.role === 'model' ? 'M' : 'U')).join('');
    const parts = contents.flatMap((content) => content.parts ?? []).map((part) => Object.keys(part).join('+'));
    return `turns=${contents.length} roles=${roles} parts=${[...new Set(parts)].join(',')} tools=${toolbox ? 'yes' : 'no'}`;
}

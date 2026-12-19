import {
    ApiError,
    type Content,
    type GenerateContentResponse,
    GoogleGenAI,
    HarmBlockThreshold,
    HarmCategory,
    type SafetySetting
} from '@google/genai';
import type { ChatTurn } from '../database/models/ChatHistory';
import type { HistoryRepository } from './HistoryRepository';

export interface ChatServiceOptions {
    apiKey: string;
    model: string;
    /** Gemini API version, e.g. `v1beta` (needed for `-latest` aliases) or `v1`. */
    apiVersion: string;
    /** Tried in order when the previous model is overloaded or out of quota (429/5xx). */
    fallbackModels?: string[];
    /** Called when a model fails with a retryable error and the next one is tried. */
    onFallback?: (from: string, to: string, error: ApiError) => void;
    /** Max stored turns per guild (user + model). */
    historyLimit: number;
    maxOutputTokens?: number;
}

export interface ChatAuthor {
    id: string;
    displayName: string;
}

/** Statuses where another model may succeed: quota is per model, and overload is per model. */
const FALLBACK_STATUSES = new Set([429, 500, 503, 504]);

export type ChatReply = { ok: true; text: string } | { ok: false; reason: 'blocked' | 'empty' };

const SYSTEM_INSTRUCTION = [
    'You are Niko, a friendly Discord bot that also plays music.',
    'Several people may talk to you in the same server; each user message is prefixed with "<name>:".',
    'Reply in the same language the user writes in. Keep answers concise and use Discord markdown.',
    'Never prefix your own reply with your name.'
].join(' ');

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

    public constructor(
        private readonly history: HistoryRepository,
        private readonly options: ChatServiceOptions
    ) {
        // @google/genai 3.x talks to `v1` by default, where `-latest` aliases such as
        // `gemini-flash-latest` don't exist (404 NOT_FOUND). `v1beta` serves every model.
        this.ai = new GoogleGenAI({ apiKey: options.apiKey, apiVersion: options.apiVersion });
    }

    public async reply(guildId: string, author: ChatAuthor, prompt: string): Promise<ChatReply> {
        const previous = await this.history.get(guildId);
        const userText = `${author.displayName}: ${prompt}`;

        const contents = [...previous.map(toContent), { role: 'user', parts: [{ text: userText }] }];
        const response = await this.generate(contents);

        if (response.promptFeedback?.blockReason) return { ok: false, reason: 'blocked' };

        const text = response.text?.trim();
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

        return { ok: true, text };
    }

    /** Tries the main model, then each fallback, moving on only for errors another model might not have. */
    private async generate(contents: Content[]): Promise<GenerateContentResponse> {
        const models = this.models;
        for (let i = 0; ; i++) {
            const model = models[i];
            try {
                return await this.ai.models.generateContent({
                    model,
                    contents,
                    config: {
                        systemInstruction: SYSTEM_INSTRUCTION,
                        safetySettings: SAFETY_SETTINGS,
                        maxOutputTokens: this.options.maxOutputTokens ?? 1000
                    }
                });
            } catch (error) {
                const next = models[i + 1];
                if (!next || !(error instanceof ApiError) || !FALLBACK_STATUSES.has(error.status)) throw error;
                this.options.onFallback?.(model, next, error);
            }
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

function toContent(turn: ChatTurn): Content {
    return { role: turn.role, parts: [{ text: turn.text }] };
}

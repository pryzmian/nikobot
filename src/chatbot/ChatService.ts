import { type Content, GoogleGenAI, HarmBlockThreshold, HarmCategory, type SafetySetting } from '@google/genai';
import type { ChatTurn } from '../database/models/ChatHistory';
import type { HistoryRepository } from './HistoryRepository';

export interface ChatServiceOptions {
    apiKey: string;
    model: string;
    /** Gemini API version, e.g. `v1beta` (needed for `-latest` aliases) or `v1`. */
    apiVersion: string;
    /** Max stored turns per guild (user + model). */
    historyLimit: number;
    maxOutputTokens?: number;
}

export interface ChatAuthor {
    id: string;
    displayName: string;
}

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

        const response = await this.ai.models.generateContent({
            model: this.options.model,
            contents: [...previous.map(toContent), { role: 'user', parts: [{ text: userText }] }],
            config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                safetySettings: SAFETY_SETTINGS,
                maxOutputTokens: this.options.maxOutputTokens ?? 1000
            }
        });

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

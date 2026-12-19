import { ChatHistoryModel, type ChatTurn } from '../database/models/ChatHistory';

/**
 * Storage port for chatbot history. The chatbot only depends on this interface,
 * so swapping Mongo for Postgres/Redis/in-memory (tests) is a one-file change.
 */
export interface HistoryRepository {
    get(guildId: string): Promise<ChatTurn[]>;
    /** Appends turns and trims the history to the newest `limit` entries atomically. */
    append(guildId: string, turns: ChatTurn[], limit: number): Promise<void>;
    reset(guildId: string): Promise<boolean>;
}

export class MongoHistoryRepository implements HistoryRepository {
    public async get(guildId: string): Promise<ChatTurn[]> {
        const doc = await ChatHistoryModel.findOne({ guildId }, { turns: 1 }).lean();
        return doc?.turns ?? [];
    }

    public async append(guildId: string, turns: ChatTurn[], limit: number): Promise<void> {
        await ChatHistoryModel.updateOne(
            { guildId },
            { $push: { turns: { $each: turns, $slice: -limit } } },
            { upsert: true }
        );
    }

    public async reset(guildId: string): Promise<boolean> {
        const result = await ChatHistoryModel.updateOne({ guildId }, { $set: { turns: [] } });
        return result.matchedCount > 0;
    }
}

export class MemoryHistoryRepository implements HistoryRepository {
    private readonly store = new Map<string, ChatTurn[]>();

    public async get(guildId: string): Promise<ChatTurn[]> {
        return [...(this.store.get(guildId) ?? [])];
    }

    public async append(guildId: string, turns: ChatTurn[], limit: number): Promise<void> {
        this.store.set(guildId, [...(this.store.get(guildId) ?? []), ...turns].slice(-limit));
    }

    public async reset(guildId: string): Promise<boolean> {
        return this.store.delete(guildId);
    }
}

import { model, Schema } from 'mongoose';

export type ChatRole = 'user' | 'model';

export interface ChatTurn {
    role: ChatRole;
    text: string;
    /** Discord user id for `user` turns, so the model can tell speakers apart. */
    authorId?: string;
    createdAt: Date;
}

export interface ChatHistory {
    guildId: string;
    turns: ChatTurn[];
    updatedAt: Date;
}

const ChatTurnSchema = new Schema<ChatTurn>(
    {
        role: { type: String, enum: ['user', 'model'], required: true },
        text: { type: String, required: true },
        authorId: { type: String },
        createdAt: { type: Date, default: () => new Date() }
    },
    { _id: false }
);

const ChatHistorySchema = new Schema<ChatHistory>(
    {
        guildId: { type: String, required: true, unique: true, index: true },
        turns: { type: [ChatTurnSchema], default: [] }
    },
    { timestamps: { createdAt: false, updatedAt: true }, versionKey: false }
);

export const ChatHistoryModel = model<ChatHistory>('ChatHistory', ChatHistorySchema);

/** Discord opens and closes code blocks at every ```; a language only counts when it ends the line. */
const FENCE = /```(?:[\w+#.-]{1,20}(?=\n))?/g;

/** The code block still open at the end of `text`, if any: `index` is where it starts, `[0]` its opening marker. */
function openBlock(text: string) {
    const fences = [...text.matchAll(FENCE)];
    return fences.length % 2 ? fences.at(-1) : undefined;
}

/** Closes a code block left open, e.g. by a reply that ran out of tokens. */
export function closeCodeBlock(text: string): string {
    return openBlock(text) ? `${text}\n\`\`\`` : text;
}

/**
 * Splits text into Discord-sized chunks, preferring newline and space boundaries
 * so words and code lines are not cut in half. A code block that doesn't fit moves whole to the next chunk;
 * one longer than a chunk is closed and reopened, because Discord shows a block without both ends as plain text.
 */
export function splitMessage(text: string, max = 2000): string[] {
    const chunks: string[] = [];
    const limit = max - 4; // Room for the closing "\n```".
    let rest = closeCodeBlock(text.trim());

    while (rest.length > max) {
        let cut = rest.lastIndexOf('\n', limit);
        if (cut < limit / 2) cut = rest.lastIndexOf(' ', limit);
        if (cut < limit / 2) cut = limit;

        const block = openBlock(rest.slice(0, cut));
        if (block?.index) cut = block.index;

        const chunk = rest.slice(0, cut);
        rest = rest.slice(cut);
        if (block?.index === 0) {
            chunks.push(`${chunk}\n\`\`\``);
            const end = /^\s*```/.exec(rest);
            rest = end ? rest.slice(end[0].length).trimStart() : `${block[0]}\n${rest.replace(/^\n/, '')}`;
        } else {
            chunks.push(chunk.trimEnd());
            rest = rest.trimStart();
        }
    }

    if (rest) chunks.push(rest);
    return chunks;
}

export function truncate(text: string, max: number): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

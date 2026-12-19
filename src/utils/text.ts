/**
 * Splits text into Discord-sized chunks, preferring newline and space boundaries
 * so words and code lines are not cut in half.
 */
export function splitMessage(text: string, max = 2000): string[] {
    const chunks: string[] = [];
    let rest = text;

    while (rest.length > max) {
        let cut = rest.lastIndexOf('\n', max);
        if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
        if (cut < max / 2) cut = max;

        chunks.push(rest.slice(0, cut));
        rest = rest.slice(cut).replace(/^\s+/, '');
    }

    if (rest) chunks.push(rest);
    return chunks;
}

export function truncate(text: string, max: number): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

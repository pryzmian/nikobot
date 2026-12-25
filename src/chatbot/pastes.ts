const SITE = 'https://pastes.io';
const TIMEOUT_MS = 5_000;

/** Blocks up to this size stay in the message: they are easy to copy there, and the free plan allows few pastes. */
const INLINE_LINES = 5;
const INLINE_CHARS = 500;

/**
 * A fenced block as Markdown reads it: indentation, fence, language, code. It ends at a line holding only the same
 * fence, so backticks inside the code (common in Discord bots) don't cut it short.
 */
const CODE_BLOCK = /^([ \t]*)(`{3,})([\w+#.-]*)[^\n`]*\n([\s\S]*?)^[ \t]*\2[ \t]*$/gm;

/** Syntax names pastes.io knows, from its official client (`pastes` on npm). Anything else goes as plain text. */
const SYNTAXES = new Set(
    (
        'bash c cpp csharp css dart diff docker go html java javascript json jsx kotlin ' +
        'lua markdown php powershell python ruby rust sql swift typescript yaml'
    ).split(' ')
);

/** Other names Markdown uses for them. */
const ALIASES: Record<string, string> = {
    js: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    py: 'python',
    'c++': 'cpp',
    cs: 'csharp',
    'c#': 'csharp',
    sh: 'bash',
    shell: 'bash',
    ps1: 'powershell',
    rb: 'ruby',
    rs: 'rust',
    kt: 'kotlin',
    yml: 'yaml',
    md: 'markdown',
    dockerfile: 'docker'
};

/** Creates an unlisted paste: only people with the link can find it. Returns its slug; throws if refused. */
async function createPaste(apiKey: string, title: string, content: string, language: string): Promise<string> {
    const syntax = ALIASES[language] ?? language;
    const response = await fetch(`${SITE}/api/paste`, {
        method: 'POST',
        headers: { accept: 'application/json', authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        // One month is the only expiry the free plan accepts.
        body: JSON.stringify({ title, content, syntax: SYNTAXES.has(syntax) ? syntax : 'txt', expire: '1M' }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const body = await response.text();
    const slug = response.ok ? (JSON.parse(body) as { success?: { slug?: string } }).success?.slug : undefined;
    if (!slug || !/^[\w-]+$/.test(slug))
        throw new Error(`pastes.io answered ${response.status}: ${body.slice(0, 200)}`);
    return slug;
}

/**
 * Uploads the long code blocks of a reply to pastes.io and puts links in their place, so people can copy them whole.
 * Never throws: a block that can't be uploaded (plan limit, outage) stays in the message.
 */
export async function shareCode(text: string, apiKey: string, onError: (error: unknown) => void): Promise<string> {
    const replacements = await Promise.all(
        [...text.matchAll(CODE_BLOCK)].map(async ([block, indent, , language, body]) => {
            // Blocks inside lists are indented: uploaded as is, Python code would not even run.
            const code = body.replace(new RegExp(`^${indent}`, 'gm'), '').trimEnd();
            if (code.split('\n').length <= INLINE_LINES && code.length <= INLINE_CHARS) return block;
            try {
                const title = language ? `Código en ${language}` : 'Código';
                const slug = await createPaste(apiKey, title, code, language.toLowerCase());
                const raw = `[solo texto, para copiar](<${SITE}/raw/${slug}>)`;
                return `${indent}📄 [${title}](<${SITE}/${slug}>) · ${raw} · disponible 1 mes`;
            } catch (error) {
                onError(error);
                return block;
            }
        })
    );
    let next = 0;
    return text.replace(CODE_BLOCK, () => replacements[next++]);
}

const ENDPOINT = 'https://pastebin.com/api/api_post.php';
const TIMEOUT_MS = 5_000;

/** Blocks up to this size stay in the message: they are easy to copy there, and Pastebin allows few pastes a day. */
const INLINE_LINES = 5;
const INLINE_CHARS = 500;

/**
 * A fenced block as Markdown reads it: indentation, fence, language, code. It ends at a line holding only the same
 * fence, so backticks inside the code (common in Discord bots) don't cut it short.
 */
const CODE_BLOCK = /^([ \t]*)(`{3,})([\w+#.-]*)[^\n`]*\n([\s\S]*?)^[ \t]*\2[ \t]*$/gm;

/** Markdown language → Pastebin format. Others go without highlighting: Pastebin rejects formats it doesn't know. */
const FORMATS: Record<string, string> = {
    js: 'javascript',
    jsx: 'javascript',
    javascript: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    typescript: 'typescript',
    py: 'python',
    python: 'python',
    java: 'java',
    kotlin: 'kotlin',
    c: 'c',
    cpp: 'cpp',
    'c++': 'cpp',
    cs: 'csharp',
    csharp: 'csharp',
    'c#': 'csharp',
    go: 'go',
    rust: 'rust',
    php: 'php',
    ruby: 'ruby',
    lua: 'lua',
    sql: 'sql',
    html: 'html5',
    css: 'css',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    xml: 'xml',
    sh: 'bash',
    bash: 'bash',
    powershell: 'powershell'
};

/** Creates a paste only people with the link can see, deleted after a week. Returns its id; throws if refused. */
async function createPaste(apiKey: string, code: string, language: string): Promise<string> {
    const format = FORMATS[language.toLowerCase()];
    const response = await fetch(ENDPOINT, {
        method: 'POST',
        body: new URLSearchParams({
            api_dev_key: apiKey,
            api_option: 'paste',
            api_paste_code: code,
            api_paste_private: '1',
            api_paste_expire_date: '1W',
            ...(format ? { api_paste_format: format } : {})
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    // Pastebin answers with the paste's url, or with a plain-text reason ("Bad API request, ...", "Post limit, ...").
    const body = (await response.text()).trim();
    const id = /^https?:\/\/pastebin\.com\/(\w+)$/.exec(body)?.[1];
    if (!id) throw new Error(`Pastebin answered ${response.status}: ${body.slice(0, 200)}`);
    return id;
}

/**
 * Uploads the long code blocks of a reply to Pastebin and puts links in their place, so people can copy them whole.
 * Never throws: a block that can't be uploaded (daily limit, outage) stays in the message.
 */
export async function shareCode(text: string, apiKey: string, onError: (error: unknown) => void): Promise<string> {
    const replacements = await Promise.all(
        [...text.matchAll(CODE_BLOCK)].map(async ([block, indent, , language, body]) => {
            // Blocks inside lists are indented: uploaded as is, Python code would not even run.
            const code = body.replace(new RegExp(`^${indent}`, 'gm'), '').trimEnd();
            if (code.split('\n').length <= INLINE_LINES && code.length <= INLINE_CHARS) return block;
            try {
                const id = await createPaste(apiKey, code, language);
                const title = language ? `Código en ${language}` : 'Código';
                const raw = `[solo texto, para copiar](<https://pastebin.com/raw/${id}>)`;
                return `${indent}📄 [${title}](<https://pastebin.com/${id}>) · ${raw} · disponible 7 días`;
            } catch (error) {
                onError(error);
                return block;
            }
        })
    );
    let next = 0;
    return text.replace(CODE_BLOCK, () => replacements[next++]);
}

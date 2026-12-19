import { ApiError } from '@google/genai';

/** Pulls `{ error: { message, status, details[].reason } }` out of an ApiError's JSON message. */
function parseApiError(error: ApiError): { message: string; status?: string; reason?: string } {
    try {
        const body = JSON.parse(error.message) as {
            error?: {
                message?: string;
                status?: string;
                details?: { reason?: string; fieldViolations?: { field?: string; description?: string }[] }[];
            };
        };
        // A 400 often only says "invalid argument"; the field violations name the culprit.
        const violations = (body.error?.details ?? [])
            .flatMap((detail) => detail.fieldViolations ?? [])
            .map((violation) => [violation.field, violation.description].filter(Boolean).join(': '));
        const message = body.error?.message ?? error.message;
        return {
            message: violations.length ? `${message} [${violations.join('; ')}]` : message,
            status: body.error?.status,
            reason: body.error?.details?.find((detail) => detail.reason)?.reason
        };
    } catch {
        return { message: error.message };
    }
}

function hintFor(status: number, reason?: string): string | undefined {
    if (reason === 'API_KEY_INVALID' || status === 401 || status === 403) {
        return 'Check GEMINI_API_KEY (and that the key has the Gemini API enabled).';
    }
    if (status === 404) return 'Check GEMINI_MODEL (and GEMINI_API_VERSION: `-latest` aliases only exist on v1beta).';
    if (status === 400) return 'Check GEMINI_API_KEY and GEMINI_MODEL.';
    if (status === 429) return 'Gemini quota exceeded: lower CHAT_RATE_MAX or raise the quota.';
    return undefined;
}

/** One readable line for logs, e.g. `Gemini 400 INVALID_ARGUMENT (API_KEY_INVALID): API key not valid. → Check GEMINI_API_KEY`. */
export function describeGeminiError(error: unknown): string {
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
        return 'Gemini request timed out → raise GEMINI_TIMEOUT_MS, or set GEMINI_THINKING_BUDGET=0 for faster answers.';
    }
    if (!(error instanceof ApiError)) return error instanceof Error ? error.message : String(error);

    const { message, status, reason } = parseApiError(error);
    const hint = hintFor(error.status, reason);
    const code = [error.status, status].filter(Boolean).join(' ');
    return `Gemini ${code}${reason ? ` (${reason})` : ''}: ${message}${hint ? ` → ${hint}` : ''}`;
}

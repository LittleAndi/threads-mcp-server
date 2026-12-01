/**
 * Keeps tokens and the app secret out of logs, errors and tool output.
 */

const REDACTED = '[redacted]';

/** Shorter values are ignored so a stray setting cannot blank out ordinary text. */
const MIN_SECRET_LENGTH = 8;

const secrets = new Set<string>();

/** Registers a value that must never appear in output. */
export function registerSecret(value: string | undefined): void {
  if (!value || value.length < MIN_SECRET_LENGTH) return;
  secrets.add(value);
  secrets.add(encodeURIComponent(value));
}

/** Removes registered secrets only. Safe for tool output, where post text must not be changed. */
export function redactSecrets(text: string): string {
  let result = text;
  for (const secret of secrets) {
    result = result.split(secret).join(REDACTED);
  }
  return result;
}

/** Removes registered secrets and anything that looks like a credential. For errors and logs. */
export function redact(text: string): string {
  return redactSecrets(text)
    .replace(/\b(access_token|input_token|client_secret|fb_exchange_token)(["']?\s*[=:]\s*["']?)[^&\s"']+/gi, `$1$2${REDACTED}`)
    .replace(/\bBearer\s+[^\s"']+/gi, `Bearer ${REDACTED}`);
}

/** Error text that is safe to show or log. */
export function safeErrorMessage(error: unknown): string {
  return redact(error instanceof Error ? error.message : 'Unknown error');
}

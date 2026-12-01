import { redactSecrets, safeErrorMessage } from './redact.js';

/** Wraps a tool handler: compact JSON on success, `Error: <message>` in an isError result on failure. Secrets are removed from both. */
export function withErrorHandling<Input, Output>(handler: (input: Input) => Promise<Output>) {
  return async (input: Input) => {
    try {
      const result = await handler(input);
      return {
        content: [{ type: 'text' as const, text: redactSecrets(JSON.stringify(result)) }],
      };
    } catch (error) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${safeErrorMessage(error)}` }],
        isError: true,
      };
    }
  };
}

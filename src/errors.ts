export class ThreadsClientError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly code?: number,
    public readonly subcode?: number
  ) {
    super(message);
    this.name = 'ThreadsClientError';
  }
}

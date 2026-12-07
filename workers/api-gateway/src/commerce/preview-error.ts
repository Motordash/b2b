export class PreviewError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: 404 | 422 | 429 | 503 = 503
  ) {
    super(code);
  }
}

/**
 * Domain errors, free of HTTP. Services throw these; the HTTP layer maps them
 * to status codes and the MCP layer maps them to tool errors. The message is
 * safe to show to the caller.
 */
export class NotFoundError extends Error {
  override name = 'NotFoundError';
}

export class ConflictError extends Error {
  override name = 'ConflictError';
}

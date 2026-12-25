export class ToolError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export function first<T>(rows: T[], label: string): T {
  if (!Array.isArray(rows) || !rows[0])
    throw new ToolError("MISSING_DATA", "OKX returned no " + label + ".");
  return rows[0];
}

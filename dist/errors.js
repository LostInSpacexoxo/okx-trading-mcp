export class ToolError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
export function first(rows, label) {
    if (!Array.isArray(rows) || !rows[0])
        throw new ToolError("MISSING_DATA", "OKX returned no " + label + ".");
    return rows[0];
}

export declare class ToolError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare function first<T>(rows: T[], label: string): T;

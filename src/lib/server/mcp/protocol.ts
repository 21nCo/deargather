/** Tool definitions for the MCP server (served by @mcpfn/core, see ./server.ts). */
import { z } from 'zod';

export type Content =
	| { type: 'text'; text: string }
	| { type: 'image'; data: string; mimeType: string };

export interface ToolResult {
	content: Content[];
	structuredContent?: Record<string, unknown>;
	isError?: boolean;
}

/** An error the agent can act on (bad input, not found…): returned as a tool result with isError. */
export class ToolError extends Error {}

export interface ToolDef<Ctx> {
	name: string;
	title: string;
	description: string;
	input: z.ZodObject;
	annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
	run(args: never, ctx: Ctx): Promise<ToolResult>;
}

export const text = (value: string): ToolResult => ({ content: [{ type: 'text', text: value }] });

/** A JSON result: readable text for any client, plus structured content for clients that use it. */
export const data = (value: Record<string, unknown>, summary?: string): ToolResult => ({
	content: [{ type: 'text', text: (summary ? `${summary}\n\n` : '') + JSON.stringify(value, null, 2) }],
	structuredContent: value
});

export function issuesText(error: z.ZodError): string {
	return error.issues
		.slice(0, 10)
		.map((i) => `${i.path.join('.') || '(input)'}: ${i.message}`)
		.join('\n');
}

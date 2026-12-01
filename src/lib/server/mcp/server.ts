/**
 * The MCP server: DearGather's tools on @mcpfn/core (Streamable HTTP, stateless, JSON responses).
 * The route authenticates the request and passes the per-request context in `authInfo.extra`.
 */
import { createMcpFnServer, McpFnRegistry, type McpFnObjectSchema, type McpFnRequestExtra } from '@mcpfn/core';
import { z } from 'zod';
import { issuesText, ToolError, type ToolDef, type ToolResult } from './protocol.ts';
import { INSTRUCTIONS, TOOLS, type McpContext } from './tools.ts';

export const SERVER_INFO = { name: 'deargather', title: 'DearGather', version: '1.1.0', instructions: INSTRUCTIONS };

/** The key under `authInfo.extra` that carries the request's McpContext. */
export const CONTEXT_KEY = 'deargather';

type CallResult = Awaited<ReturnType<Parameters<McpFnRegistry<McpContext>['register']>[0]['handler']>>;

const asResult = (r: ToolResult) => r as unknown as CallResult;
const errorText = (text: string): CallResult => asResult({ content: [{ type: 'text', text }], isError: true });

/** JSON Schema (draft-07, as McpFn validates with) for a tool's zod input. */
export function inputSchema(input: z.ZodObject): McpFnObjectSchema {
	const { $schema: _drop, ...schema } = z.toJSONSchema(input, { target: 'draft-07', io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
	return schema as McpFnObjectSchema;
}

function invalidArguments(tool: ToolDef<McpContext>, args: Record<string, unknown>): CallResult {
	const parsed = tool.input.safeParse(args);
	return errorText(parsed.success ? 'Invalid arguments.' : `Invalid arguments:\n${issuesText(parsed.error)}`);
}

async function runTool(tool: ToolDef<McpContext>, args: Record<string, unknown>, ctx: McpContext): Promise<CallResult> {
	// McpFn has checked the JSON Schema; zod also applies refinements, defaults and transforms.
	const parsed = tool.input.safeParse(args);
	if (!parsed.success) return errorText(`Invalid arguments:\n${issuesText(parsed.error)}`);
	try {
		return asResult(await tool.run(parsed.data as never, ctx));
	} catch (e) {
		if (e instanceof ToolError) return errorText(e.message);
		console.error('mcp tool failed', tool.name, e);
		return errorText('Something went wrong on the server. Try again.');
	}
}

export function buildRegistry(tools: ToolDef<McpContext>[] = TOOLS): McpFnRegistry<McpContext> {
	const registry = new McpFnRegistry<McpContext>();
	for (const tool of tools) {
		registry.register({
			name: tool.name,
			title: tool.title,
			description: tool.description,
			inputSchema: inputSchema(tool.input),
			annotations: { title: tool.title, ...tool.annotations },
			handler: (args, ctx) => runTool(tool, args, ctx),
			handleInvalidArguments: (args) => invalidArguments(tool, args)
		});
	}
	return registry;
}

function contextOf(extra: McpFnRequestExtra): McpContext {
	const ctx = extra.authInfo?.extra?.[CONTEXT_KEY] as McpContext | undefined;
	if (!ctx) throw new Error('MCP request without a context');
	return ctx;
}

type Handler = (request: Request, options?: { authInfo?: McpFnRequestExtra['authInfo']; parsedBody?: unknown }) => Promise<Response>;

let handler: Promise<Handler> | undefined;

/** One handler per isolate; McpFn creates an isolated server for every request. */
export function mcpHandler(): Promise<Handler> {
	handler ??= createMcpFnServer<McpContext>({ info: SERVER_INFO, registry: buildRegistry(), context: contextOf })
		// /mcp checks Origin against the request origin before invoking the transport.
		.createWebStandardHandler({ enableJsonResponse: true, originPolicy: 'off' })
		.catch((e) => {
			handler = undefined;
			throw e;
		});
	return handler;
}

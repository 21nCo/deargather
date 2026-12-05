import { requireHost } from '#lib/server/guard.ts';
import { accountExport } from '#lib/server/host-export.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => accountExport(await requireHost(event), event.url.origin);

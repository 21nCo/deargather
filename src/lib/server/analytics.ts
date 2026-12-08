import { campaignFrom } from '#lib/attribution.ts';
import { eq } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { users } from './db/generated/authfn-schema.ts';

type AnalyticsEvent =
	| { event: 'signup_completed'; hostId: string; from?: string }
	| { event: 'invitation_published'; hostId: string; invitationId: string; from?: string };

export function eventPayload(input: AnalyticsEvent) {
	const from = campaignFrom(input.from);
	return {
		event: input.event,
		distinct_id: input.hostId,
		properties: {
			$geoip_disable: true,
			$process_person_profile: false,
			...(from ? { from } : {}),
			...(input.event === 'invitation_published' ? { invitation_id: input.invitationId } : {})
		}
	};
}

const PRODUCTION_ORIGIN = 'https://deargather.co';

export function projectKey(env: { PUBLIC_ORIGIN: string; POSTHOG_PROJECT_KEY?: string }, requestUrl: URL) {
	// A version preview of the production Worker must not write to the production project.
	if ((env.PUBLIC_ORIGIN === PRODUCTION_ORIGIN) !== (requestUrl.origin === PRODUCTION_ORIGIN)) return;
	return env.POSTHOG_PROJECT_KEY || undefined;
}

export async function captureEvent(key: string, input: AnalyticsEvent): Promise<void> {
	try {
		const response = await fetch('https://us.i.posthog.com/capture/', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ api_key: key, ...eventPayload(input) }),
			redirect: 'manual',
			signal: AbortSignal.timeout(3000)
		});
		await response.body?.cancel();
	} catch {
		// Analytics must never affect sign-in or publishing.
	}
}

export function signupAttribution(metadata: unknown): string | undefined {
	if (metadata && typeof metadata === 'object' && 'deargatherSignupFrom' in metadata) {
		return campaignFrom(metadata.deargatherSignupFrom);
	}
}

export async function capturePublish(key: string, db: Db, hostId: string, invitationId: string) {
	const user = await db.select({ metadata: users.metadata }).from(users).where(eq(users.id, hostId)).get();
	await captureEvent(key, { event: 'invitation_published', hostId, invitationId, from: signupAttribution(user?.metadata) });
}

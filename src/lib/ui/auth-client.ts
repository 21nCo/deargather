/** Minimal browser client for the authfn email-OTP routes. */
import { campaignQuery } from '#lib/attribution.ts';

export interface AuthError {
	code: string;
	message: string;
}

type Result = { ok: true } | { ok: false; error: AuthError };

const MESSAGES: Record<string, string> = {
	AUTHFN_OTP_INVALID: 'That code is not right. Check the latest email and try again.',
	AUTHFN_OTP_EXPIRED: 'That code has expired. Send a new one.',
	AUTHFN_OTP_REPLAYED: 'That code was already used. Send a new one.',
	AUTHFN_RATE_LIMITED: 'Too many attempts. Wait a few minutes and try again.',
	AUTHFN_DELIVERY_FAILED: 'We could not send the email right now. Try again in a minute.',
	AUTHFN_VALIDATION_ERROR: 'Enter a valid email address.'
};

export function friendly(error: AuthError): string {
	return MESSAGES[error.code] ?? 'Something went wrong. Please try again.';
}

async function post(path: string, body: unknown): Promise<Result> {
	try {
		const res = await fetch(path, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json' },
			body: JSON.stringify(body),
			credentials: 'same-origin'
		});
		if (res.ok) return { ok: true };
		const json = (await res.json().catch(() => null)) as { error?: Partial<AuthError> } | null;
		return {
			ok: false,
			error: { code: json?.error?.code ?? `HTTP_${res.status}`, message: json?.error?.message ?? res.statusText }
		};
	} catch {
		return { ok: false, error: { code: 'NETWORK', message: 'Network error' } };
	}
}

// 'sign-up' with otpSignUpExistingUser covers both new and returning hosts.
export const sendCode = (email: string, next: string, from?: string) => {
	const params = new URLSearchParams({ next });
	if (from) params.set('from', from);
	return post(`/auth/otp/send?${params}`, { email, purpose: 'sign-up' });
};

export const verifyCode = (email: string, code: string, from?: string) =>
	post(`/auth/otp/verify${campaignQuery(from)}`, { email, code, purpose: 'sign-up' });

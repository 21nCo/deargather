import { HOST_COLOURS } from '#lib/brand/colors.ts';

export interface SignInEmail {
	to: string;
	code: string;
	/** One-tap link; carries the code in the URL fragment so it never reaches server logs. */
	link: string;
}

export interface MailEnv {
	EMAIL?: SendEmail;
	EMAIL_DELIVERY: string;
	MAIL_FROM: string;
}

const escapeHtml = (s: string) =>
	s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function signInMessage({ code, link }: SignInEmail) {
	const subject = `${code} is your DearGather sign-in code`;
	const text = [
		'Your DearGather sign-in code:',
		'',
		`    ${code}`,
		'',
		`Or open this link on the same device: ${link}`,
		'',
		'The code expires in 10 minutes. If you did not ask to sign in, you can ignore this email.'
	].join('\n');
	const html = `<!doctype html><html><body style="margin:0;background:${HOST_COLOURS.paper};font-family:Georgia,serif;color:${HOST_COLOURS.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" style="max-width:440px;background:${HOST_COLOURS.card};border:1px solid ${HOST_COLOURS.line};border-radius:12px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${HOST_COLOURS.accent}">DearGather</p>
<h1 style="margin:0 0 20px;font-size:22px;font-weight:normal">Your sign-in code</h1>
<p style="margin:0 0 24px;font-size:34px;letter-spacing:8px;font-family:Menlo,Consolas,monospace">${escapeHtml(code)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:${HOST_COLOURS.accent};color:${HOST_COLOURS['accent-ink']};text-decoration:none">Sign in on this device</a></p>
<p style="margin:0;font-size:13px;color:${HOST_COLOURS.muted}">The code expires in 10 minutes. If you did not ask to sign in, ignore this email.</p>
</td></tr></table></td></tr></table></body></html>`;
	return { subject, text, html };
}

/**
 * Send one message through Cloudflare Email Service (the `EMAIL` send_email binding). With
 * EMAIL_DELIVERY=log (local development only, set solely in the top-level wrangler config) the
 * message is printed instead.
 */
async function deliver(env: MailEnv, to: string, message: { subject: string; text: string; html: string }, logLine: string) {
	if (env.EMAIL_DELIVERY === 'log' || !env.EMAIL) {
		if (env.EMAIL_DELIVERY !== 'log') throw new Error('Email binding is not configured');
		console.info(`[dev mail] to=${to} ${logLine}`);
		return;
	}
	await env.EMAIL.send({ to, from: parseAddress(env.MAIL_FROM), ...message });
}

/** "Name <addr>" → { name, email }; a bare address is returned as-is. */
function parseAddress(value: string): string | { name: string; email: string } {
	const m = /^\s*(.+?)\s*<([^>]+)>\s*$/.exec(value);
	return m ? { name: m[1], email: m[2] } : value.trim();
}

export async function sendSignInEmail(env: MailEnv, mail: SignInEmail): Promise<void> {
	await deliver(env, mail.to, signInMessage(mail), `code=${mail.code} link=${mail.link}`);
}

export interface PublishRequestEmail {
	to: string;
	agentName: string;
	invitationTitle: string;
	note: string | null;
	/** The invitation's dashboard page, where the host reviews and publishes. */
	link: string;
}

export function publishRequestMessage({ agentName, invitationTitle, note, link }: PublishRequestEmail) {
	const subject = `${agentName} asked you to publish “${invitationTitle}”`;
	const text = [
		`Your AI agent “${agentName}” finished changes to “${invitationTitle}” and asked you to publish them.`,
		...(note ? ['', `Their note: ${note}`] : []),
		'',
		`Review and publish: ${link}`,
		'',
		'Nothing goes live until you publish. You can also dismiss the request on that page.'
	].join('\n');
	const html = `<!doctype html><html><body style="margin:0;background:${HOST_COLOURS.paper};font-family:Georgia,serif;color:${HOST_COLOURS.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:${HOST_COLOURS.card};border:1px solid ${HOST_COLOURS.line};border-radius:12px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${HOST_COLOURS.accent}">DearGather</p>
<h1 style="margin:0 0 16px;font-size:22px;font-weight:normal">Ready to publish “${escapeHtml(invitationTitle)}”?</h1>
<p style="margin:0 0 16px">Your AI agent “${escapeHtml(agentName)}” finished changes and asked you to publish them.</p>
${note ? `<p style="margin:0 0 16px;padding:12px 16px;background:${HOST_COLOURS.paper};border-radius:8px;font-style:italic">${escapeHtml(note)}</p>` : ''}
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:${HOST_COLOURS.accent};color:${HOST_COLOURS['accent-ink']};text-decoration:none">Review and publish</a></p>
<p style="margin:0;font-size:13px;color:${HOST_COLOURS.muted}">Nothing goes live until you publish. You can also dismiss the request.</p>
</td></tr></table></td></tr></table></body></html>`;
	return { subject, text, html };
}

export async function sendPublishRequestEmail(env: MailEnv, mail: PublishRequestEmail): Promise<void> {
	const message = publishRequestMessage(mail);
	await deliver(env, mail.to, message, `subject=${message.subject} link=${mail.link}`);
}

export interface ClosedAccountEmail {
	to: string;
	/** Retrieval link; carries its secret in the URL fragment so it never reaches server logs. */
	link: string;
	/** When the link stops working. */
	linkExpiresAt: Date;
	/** When the export is removed (90 days after closure). */
	exportExpiresAt: Date;
	/** True for the message sent when the account is closed; false for a requested link. */
	closing: boolean;
}

const longDate = (d: Date) =>
	new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);

export function closedAccountMessage({ link, linkExpiresAt, exportExpiresAt, closing }: ClosedAccountEmail) {
	const subject = closing ? 'Your DearGather account is closed' : 'Your DearGather export link';
	const intro = closing
		? 'Your DearGather account is closed. Your invitations, replies, photos and agent connections have been removed.'
		: 'Here is the link you asked for to download the export of your closed DearGather account.';
	const until = `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(linkExpiresAt)} UTC`;
	const renew = linkExpiresAt.getTime() < exportExpiresAt.getTime()
		? 'After that, ask for a new one at the same address while your data is still available.'
		: 'Your data is no longer available after that.';
	const text = [
		intro,
		'',
		`A private copy of your data stays available to you until ${longDate(exportExpiresAt)} (UTC). Download it here:`,
		link,
		'',
		`The link works until ${until}. ${renew}`,
		'If you did not close a DearGather account, reply to let us know.'
	].join('\n');
	const html = `<!doctype html><html><body style="margin:0;background:${HOST_COLOURS.paper};font-family:Georgia,serif;color:${HOST_COLOURS.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:${HOST_COLOURS.card};border:1px solid ${HOST_COLOURS.line};border-radius:12px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${HOST_COLOURS.accent}">DearGather</p>
<h1 style="margin:0 0 16px;font-size:22px;font-weight:normal">${escapeHtml(subject)}</h1>
<p style="margin:0 0 16px">${escapeHtml(intro)}</p>
<p style="margin:0 0 24px">A private copy of your data stays available to you until ${escapeHtml(longDate(exportExpiresAt))} (UTC).</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:${HOST_COLOURS.accent};color:${HOST_COLOURS['accent-ink']};text-decoration:none">Download your data</a></p>
<p style="margin:0;font-size:13px;color:${HOST_COLOURS.muted}">The link works until ${escapeHtml(until)}. ${escapeHtml(renew)} If you did not close a DearGather account, reply to let us know.</p>
</td></tr></table></td></tr></table></body></html>`;
	return { subject, text, html };
}

export async function sendClosedAccountEmail(env: MailEnv, mail: ClosedAccountEmail): Promise<void> {
	const message = closedAccountMessage(mail);
	await deliver(env, mail.to, message, `subject=${message.subject} link=${mail.link}`);
}

export interface RetentionWarningEmail {
	to: string;
	invitationTitle: string;
	/** When the invitation, its replies and photos are removed. */
	removeAt: Date;
	/** The invitation's dashboard page, where the host can download its data. */
	link: string;
}

export function retentionWarningMessage({ invitationTitle, removeAt, link }: RetentionWarningEmail) {
	const when = longDate(removeAt);
	const subject = `“${invitationTitle}” will be removed on ${when}`;
	const text = [
		`Your DearGather invitation “${invitationTitle}” will be removed on ${when} (UTC), one year after its last event.`,
		'Its page, RSVPs and photos will be deleted then.',
		'',
		`To keep a copy, download its RSVPs and your account data before then: ${link}`,
		'',
		'You do not need to do anything else.'
	].join('\n');
	const html = `<!doctype html><html><body style="margin:0;background:${HOST_COLOURS.paper};font-family:Georgia,serif;color:${HOST_COLOURS.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:${HOST_COLOURS.card};border:1px solid ${HOST_COLOURS.line};border-radius:12px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${HOST_COLOURS.accent}">DearGather</p>
<h1 style="margin:0 0 16px;font-size:22px;font-weight:normal">${escapeHtml(subject)}</h1>
<p style="margin:0 0 16px">Your invitation “${escapeHtml(invitationTitle)}” will be removed on ${escapeHtml(when)} (UTC), one year after its last event. Its page, RSVPs and photos will be deleted then.</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:${HOST_COLOURS.accent};color:${HOST_COLOURS['accent-ink']};text-decoration:none">Download a copy</a></p>
<p style="margin:0;font-size:13px;color:${HOST_COLOURS.muted}">You do not need to do anything else.</p>
</td></tr></table></td></tr></table></body></html>`;
	return { subject, text, html };
}

export async function sendRetentionWarningEmail(env: MailEnv, mail: RetentionWarningEmail): Promise<void> {
	const message = retentionWarningMessage(mail);
	await deliver(env, mail.to, message, `subject=${message.subject} link=${mail.link}`);
}

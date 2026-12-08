import type { Design, InvitationContent, Lang } from '#lib/invitation/schema.ts';
import type { Snippet } from 'svelte';

export interface TemplateProps {
	content: InvitationContent;
	design: Design;
	lang: Lang;
	/** Used for calendar UIDs and file names. */
	slug: string;
	/** Skip the opening gate (editor preview, thumbnails). */
	skipGate?: boolean;
	/** Hide the guest language switch (the editor preview picks the language itself). */
	hideLanguageSwitch?: boolean;
	/** RSVP form: Turnstile site key, and whether this is a preview where replies can't be sent. */
	rsvp?: { siteKey?: string; preview?: boolean };
	/** Guest management link inside the invitation's opening gate. */
	manageRsvp?: Snippet;
}

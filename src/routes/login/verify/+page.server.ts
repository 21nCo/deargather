import type { PageServerLoad } from './$types';

// The code travels in the URL fragment, which never reaches the server; the page verifies it.
export const load: PageServerLoad = () => ({});

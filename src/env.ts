import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	PUBLIC_LEGAL_PUBLISHED: {
		public: true,
		schema: (value) => value === '1'
	}
});

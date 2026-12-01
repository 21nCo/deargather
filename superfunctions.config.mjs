export default {
	adapter: { type: 'drizzle', drizzle: { dialect: 'sqlite' } },
	libraries: ['./src/lib/server/auth-app.ts']
};

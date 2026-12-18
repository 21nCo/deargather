import { describe, expect, it, vi } from 'vitest';
import { ownFileReader, ownHosts } from './own-files.ts';

const MINE = '00000000-0000-4000-8000-000000000001';
const THEIRS = '00000000-0000-4000-8000-000000000002';
const key = (invitation: string) => `inv/${invitation}/0123456789abcdef0123456789abcdef.png`;

function reader(assets?: (r: Request) => Response) {
	const media = { get: vi.fn(async (k: string) => (k.endsWith('.png') ? { body: new Blob(['png']).stream(), size: 3 } : null)) };
	const assetFetch = vi.fn(async (r: Request) => (assets ? assets(r) : new Response('file')));
	const read = ownFileReader({
		hosts: ownHosts('https://deargather.co', 'https://deargather.co', ' www.deargather.co ,'),
		media: media as unknown as R2Bucket,
		assets: { fetch: assetFetch } as unknown as Fetcher,
		mediaAllowed: async (id) => id === MINE
	});
	return { read, media, assetFetch };
}

describe('reading files on the app’s own site', () => {
	it('leaves other hosts and other ports to a normal fetch', async () => {
		const { read, assetFetch } = reader();
		expect(await read(new URL('https://example.com/seed/a.jpg'))).toBeUndefined();
		expect(await read(new URL('https://deargather.co.evil.example/seed/a.jpg'))).toBeUndefined();
		expect(await read(new URL('https://deargather.co:8444/seed/a.jpg'))).toBeUndefined();
		expect(assetFetch).not.toHaveBeenCalled();
	});

	it('reads the account’s own uploads from the media bucket and checks the key', async () => {
		const { read, media, assetFetch } = reader();
		const ok = await read(new URL(`https://deargather.co/media/${key(MINE)}`));
		expect(ok?.status).toBe(200);
		expect(await ok?.text()).toBe('png');
		expect(ok?.headers.get('content-length')).toBe('3');
		expect((await read(new URL(`https://deargather.co:443//media/${key(MINE)}`)))?.status).toBe(200);
		expect((await read(new URL(`https://deargather.co/%6dedia/${key(MINE)}`)))?.status).toBe(200);
		expect((await read(new URL('https://www.deargather.co/media/inv/../secret.png')))?.status).toBe(404);
		expect((await read(new URL('https://deargather.co/media/%E0%A4%A')))?.status).toBe(404);
		expect((await read(new URL(`https://deargather.co/media/${key(MINE).replace('.png', '.gif')}`)))?.status).toBe(404);
		expect(media.get).toHaveBeenCalledTimes(3);
		expect(assetFetch).not.toHaveBeenCalled();
	});

	it("doesn't read another account's uploads", async () => {
		const { read, media } = reader();
		expect((await read(new URL(`https://deargather.co/media/${key(THEIRS)}`)))?.status).toBe(404);
		expect(media.get).not.toHaveBeenCalled();
	});

	it('reads other paths from the static assets only, without following redirects', async () => {
		const { read, assetFetch } = reader((r) =>
			new URL(r.url).pathname === '/seed/a.jpg' ? new Response('jpg') : new Response(null, { status: 307, headers: { location: '/elsewhere' } })
		);
		const ok = await read(new URL('https://DearGather.co/seed/a.jpg?size=big#x'));
		expect(await ok?.text()).toBe('jpg');
		expect(assetFetch.mock.calls[0][0].url).toBe('https://deargather.co/seed/a.jpg');
		// Repeated slashes are folded, as Cloudflare does, instead of turning "seed" into a host name.
		expect(await (await read(new URL('https://deargather.co//seed//a.jpg')))?.text()).toBe('jpg');
		expect((await read(new URL('https://deargather.co/privacy.html')))?.status).toBe(404);
	});

	it('takes the public origin, the request host and the alias hosts as its own, with their ports', () => {
		expect(ownHosts('https://deargather.co', 'http://localhost:5173', 'www.deargather.co, old.example')).toEqual([
			'deargather.co',
			'localhost:5173',
			'www.deargather.co',
			'old.example'
		]);
	});
});

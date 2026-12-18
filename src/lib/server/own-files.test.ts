import { describe, expect, it, vi } from 'vitest';
import { ownFileReader, ownHosts } from './own-files.ts';

const KEY = 'inv/00000000-0000-4000-8000-000000000001/0123456789abcdef0123456789abcdef.png';

function reader(assets?: (r: Request) => Response) {
	const media = { get: vi.fn(async (key: string) => (key === KEY ? { body: new Blob(['png']).stream(), size: 3 } : null)) };
	const assetFetch = vi.fn(async (r: Request) => (assets ? assets(r) : new Response('file')));
	const read = ownFileReader({
		hosts: ownHosts('https://deargather.co', 'https://deargather.co', ' www.deargather.co ,'),
		media: media as unknown as R2Bucket,
		assets: { fetch: assetFetch } as unknown as Fetcher
	});
	return { read, media, assetFetch };
}

describe('reading files on the app’s own site', () => {
	it('leaves other hosts to a normal fetch', async () => {
		const { read, assetFetch } = reader();
		expect(await read(new URL('https://example.com/seed/a.jpg'))).toBeUndefined();
		expect(await read(new URL('https://deargather.co.evil.example/seed/a.jpg'))).toBeUndefined();
		expect(assetFetch).not.toHaveBeenCalled();
	});

	it('reads uploads from the media bucket and checks the key', async () => {
		const { read, media, assetFetch } = reader();
		const ok = await read(new URL(`https://deargather.co/media/${KEY}`));
		expect(ok?.status).toBe(200);
		expect(await ok?.text()).toBe('png');
		expect(ok?.headers.get('content-length')).toBe('3');
		expect((await read(new URL('https://www.deargather.co/media/inv/../secret.png')))?.status).toBe(404);
		expect((await read(new URL('https://deargather.co/media/%E0%A4%A')))?.status).toBe(404);
		expect((await read(new URL(`https://deargather.co/media/${KEY.replace('.png', '.jpg')}`)))?.status).toBe(404);
		expect(media.get).toHaveBeenCalledTimes(2);
		expect(assetFetch).not.toHaveBeenCalled();
	});

	it('reads other paths from the static assets only, without following redirects', async () => {
		const { read, assetFetch } = reader((r) =>
			new URL(r.url).pathname === '/seed/a.jpg' ? new Response('jpg') : new Response(null, { status: 307, headers: { location: '/elsewhere' } })
		);
		const ok = await read(new URL('https://DearGather.co/seed/a.jpg?size=big#x'));
		expect(await ok?.text()).toBe('jpg');
		expect(assetFetch.mock.calls[0][0].url).toBe('https://deargather.co/seed/a.jpg');
		expect((await read(new URL('https://deargather.co/privacy.html')))?.status).toBe(404);
	});

	it('takes the public origin, the request host and the alias hosts as its own', () => {
		expect(ownHosts('https://deargather.co', 'https://deargather-dev.workers.example:8443', 'www.deargather.co, old.example')).toEqual([
			'deargather.co',
			'deargather-dev.workers.example',
			'www.deargather.co',
			' old.example'
		]);
	});
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from '../../config.ts';

vi.mock('../../src/rate.ts', () => ({
    hashIpAddress: vi.fn(async () => 'unit-test-ip'),
    checkBurstRateLimit: vi.fn(async () => true)
}));

import worker from '../../main.ts';

const env = { IP_HASH_SALT: 'unit-test-salt' };

describe('Worker request handler', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.doUnmock('../../config.ts');
        vi.doUnmock('../../src/cache.ts');
    });

    it('rejects missing credentials', async () => {
        const response = await worker.fetch(new Request('https://example.com/'), { IP_HASH_SALT: '' });
        expect(response.status).toBe(500);
        const undefinedSalt = await worker.fetch(new Request('https://example.com/'), {
            IP_HASH_SALT: undefined
        } as never);
        expect(undefinedSalt.status).toBe(500);
    });

    it('handles favicon and CORS preflight', async () => {
        expect((await worker.fetch(new Request('https://example.com/favicon.ico'), env)).status).toBe(204);
        const options = await worker.fetch(new Request('https://example.com/', { method: 'OPTIONS' }), env);
        expect(options.status).toBe(204);
        expect(options.headers.get('Access-Control-Allow-Origin')).toBe('*');
        expect(options.headers.get('Access-Control-Allow-Methods')).toContain('GET');
    });

    it('handles root, invalid routes, and POST methods', async () => {
        const root = await worker.fetch(new Request('https://example.com/'), env);
        expect(root.status).toBe(200);
        expect(await root.json()).toHaveProperty('success');
        expect((await worker.fetch(new Request('https://example.com/unknown'), env)).status).toBe(404);
        expect((await worker.fetch(new Request('https://example.com/search', { method: 'POST' }), env)).status).toBe(
            404
        );
    });

    it('handles health and stats endpoints', async () => {
        expect((await worker.fetch(new Request('https://example.com/health'), env)).status).toBe(200);
        const stats = await worker.fetch(new Request('https://example.com/stats'), env);
        expect(stats.status).toBe(200);
        expect(await stats.json()).toHaveProperty('success.meteorites_count');
    });

    it('handles random endpoint validation and success', async () => {
        expect((await worker.fetch(new Request('https://example.com/random'), env)).status).toBe(200);
        expect((await worker.fetch(new Request('https://example.com/random?count=-1'), env)).status).toBe(400);
        expect(
            (
                await worker.fetch(
                    new Request(`https://example.com/random?count=${config.MAX_RANDOM_METEORITES + 1}`),
                    env
                )
            ).status
        ).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/random?count=abc'), env)).status).toBe(200);
        expect((await worker.fetch(new Request('https://example.com/random?count=3'), env)).status).toBe(200);
    });

    it('handles get endpoint validation and lookups', async () => {
        expect((await worker.fetch(new Request('https://example.com/get'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/get?id=1&name=Abee'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/get?id=0'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/get?id=abc'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/get?id=1.5'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/get?id=999999999'), env)).status).toBe(404);
        expect((await worker.fetch(new Request('https://example.com/get?id=57167'), env)).status).toBe(200);
        expect((await worker.fetch(new Request('https://example.com/get?name=%20Abee%20'), env)).status).toBe(200);
        expect((await worker.fetch(new Request('https://example.com/get?id=' + '1'.repeat(357)), env)).status).toBe(
            400
        );
    });

    it('handles search validation branches', async () => {
        expect((await worker.fetch(new Request('https://example.com/search'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/search?fall=unknown'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/search?year=2000&minYear=1999'), env)).status).toBe(
            400
        );
        expect((await worker.fetch(new Request('https://example.com/search?mass=100&minMass=10'), env)).status).toBe(
            400
        );
        expect((await worker.fetch(new Request('https://example.com/search?radius=0'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/search?centerLatitude=10'), env)).status).toBe(400);
        expect((await worker.fetch(new Request('https://example.com/search?recclass=L6&limit=0'), env)).status).toBe(
            400
        );
        expect((await worker.fetch(new Request('https://example.com/search?recclass=&limit=2'), env)).status).toBe(400);
    });

    it('handles geographic and filter search branches', async () => {
        expect((await worker.fetch(new Request('https://example.com/search?recclass=L6&limit=2'), env)).status).toBe(
            200
        );
        expect((await worker.fetch(new Request('https://example.com/search?fall=fELL'), env)).status).toBe(200);
        expect((await worker.fetch(new Request('https://example.com/search?year=0'), env)).status).toBe(200);
        expect((await worker.fetch(new Request('https://example.com/search?mass=0'), env)).status).toBe(200);
        expect(
            (await worker.fetch(new Request('https://example.com/search?minYear=1900&maxYear=1950'), env)).status
        ).toBe(200);
        expect(
            (await worker.fetch(new Request('https://example.com/search?minMass=100&maxMass=500'), env)).status
        ).toBe(200);
        expect(
            (
                await worker.fetch(
                    new Request(
                        'https://example.com/search?centerLatitude=17.174930&centerLongitude=-11.341330&radius=1'
                    ),
                    env
                )
            ).status
        ).toBe(200);
        expect(
            (
                await worker.fetch(
                    new Request('https://example.com/search?centerLatitude=91&centerLongitude=0&radius=1'),
                    env
                )
            ).status
        ).toBe(400);
        expect(
            (
                await worker.fetch(
                    new Request('https://example.com/search?centerLatitude=0&centerLongitude=181&radius=1'),
                    env
                )
            ).status
        ).toBe(400);
    });

    it('handles cache unavailable and invalid configuration branches', async () => {
        vi.resetModules();
        vi.doMock('../../src/cache.ts', () => ({
            cachedMeteorites: [],
            cachedShuffledMeteorites: [],
            cachedStats: null,
            meteoritesById: new Map(),
            meteoritesByName: new Map(),
            isCacheReady: false
        }));
        const unavailable = (await import('../../main.ts')).default;
        expect((await unavailable.fetch(new Request('https://example.com/'), env)).status).toBe(503);

        vi.doMock('../../config.ts', () => ({
            config: {
                RATE_LIMIT_INTERVAL_S: 0,
                MAX_RANDOM_METEORITES: 100,
                MAX_RETURNED_SEARCH_RESULTS: 100,
                MIN_RADIUS: 1,
                MAX_RADIUS: 1000,
                DEFAULT_RANDOM_NUMBER_OF_METEORITES: 100
            }
        }));
        vi.resetModules();
        const invalid = (await import('../../main.ts')).default;
        expect((await invalid.fetch(new Request('https://example.com/'), env)).status).toBe(500);

        vi.doMock('../../config.ts', () => ({
            config: {
                RATE_LIMIT_INTERVAL_S: 1,
                MAX_RANDOM_METEORITES: 100,
                MAX_RETURNED_SEARCH_RESULTS: 100,
                MIN_RADIUS: 1,
                MAX_RADIUS: 1000,
                DEFAULT_RANDOM_NUMBER_OF_METEORITES: 101
            }
        }));
        vi.resetModules();
        const invalidDefault = (await import('../../main.ts')).default;
        expect((await invalidDefault.fetch(new Request('https://example.com/'), env)).status).toBe(500);
    });

    it('returns 500 through the top-level unexpected-error handler', async () => {
        vi.resetModules();
        vi.doMock('../../src/utils.ts', () => ({
            createJsonResponse: vi.fn((body: object) => {
                if ('success' in body) throw new Error('forced');
                return new Response(JSON.stringify(body), { status: body && 'error' in body ? 500 : 200 });
            }),
            getTrimmedQueryParameter: (value: string | null) => value,
            hasValidConfigMinimums: () => true,
            isPositiveInteger: (value: number) => Number.isInteger(value) && value > 0,
            normalizeSearchText: (value: string) => value,
            sortDistribution: (counts: Record<string, number>) => counts,
            logMessage: vi.fn(),
            parseOptionalNumber: (value: string | null) => (value === null ? null : Number(value)),
            applyRateLimit: vi.fn(async () => null)
        }));
        vi.doMock('../../src/rate.ts', () => ({
            hashIpAddress: vi.fn(async () => 'unit-test-ip'),
            checkBurstRateLimit: vi.fn(async () => true)
        }));
        const errorWorker = (await import('../../main.ts')).default;
        const response = await errorWorker.fetch(new Request('https://example.com/'), env);
        expect(response.status).toBe(500);
    });

    it('returns 429 for every rate-limited route', async () => {
        vi.resetModules();
        vi.doMock('../../src/utils.ts', async (importOriginal) => {
            const actual = await importOriginal<typeof import('../../src/utils.ts')>();
            return {
                ...actual,
                applyRateLimit: vi.fn(async () => actual.createJsonResponse({ warning: 'limited' }, 429))
            };
        });
        const limited = (await import('../../main.ts')).default;
        for (const path of ['/health', '/stats', '/random', '/get?id=57167', '/search?recclass=L6']) {
            expect((await limited.fetch(new Request(`https://example.com${path}`), env)).status).toBe(429);
        }
        vi.doUnmock('../../src/utils.ts');
    });

    it('covers geographic wrap-around, null coordinates, and limit break branches', async () => {
        vi.doUnmock('../../src/utils.ts');
        vi.doUnmock('../../src/rate.ts');
        vi.resetModules();
        vi.doMock('../../src/rate.ts', () => ({
            hashIpAddress: vi.fn(async () => 'unit-test-ip'),
            checkBurstRateLimit: vi.fn(async () => true)
        }));
        const actualWorker = (await import('../../main.ts')).default;
        expect(
            (
                await actualWorker.fetch(
                    new Request('https://example.com/search?centerLatitude=-38.25&centerLongitude=179.9&radius=200'),
                    env
                )
            ).status
        ).toBe(200);
        expect(
            (
                await actualWorker.fetch(
                    new Request('https://example.com/search?centerLatitude=0&centerLongitude=-179.9&radius=200'),
                    env
                )
            ).status
        ).toBe(200);
        expect(
            (
                await worker.fetch(
                    new Request('https://example.com/search?centerLatitude=0&centerLongitude=0&radius=1&limit=1'),
                    env
                )
            ).status
        ).toBe(200);
        expect((await actualWorker.fetch(new Request('https://example.com/get?id=57167'), env)).status).toBe(200);
        expect((await actualWorker.fetch(new Request('https://example.com/get?name=Abee'), env)).status).toBe(200);
    });

    it('covers lookup success and geographic longitude wrap with a controlled cache', async () => {
        vi.resetModules();
        vi.doMock('../../src/cache.ts', () => {
            const found = {
                id: '57167',
                name: 'Abee',
                recclass: 'L6',
                mass: 100,
                year: 2000,
                latitude: 0,
                longitude: 179.9,
                fall: 'fell'
            };
            return {
                cachedMeteorites: [found],
                cachedShuffledMeteorites: [found],
                cachedStats: { meteorites_count: 1 },
                meteoritesById: new Map([['57167', found]]),
                meteoritesByName: new Map([['abee', found]]),
                isCacheReady: true
            };
        });
        vi.doMock('../../src/rate.ts', () => ({
            hashIpAddress: vi.fn(async () => 'unit-test-ip'),
            checkBurstRateLimit: vi.fn(async () => true)
        }));
        vi.doUnmock('../../src/utils.ts');
        const controlled = (await import('../../main.ts')).default;
        expect((await controlled.fetch(new Request('https://example.com/get?id=57167'), env)).status).toBe(200);

        const yearResponse = await controlled.fetch(new Request('https://example.com/search?year=2000'), env);

        expect(yearResponse.status).toBe(200);

        expect(await yearResponse.json()).toMatchObject({
            success: {
                count: 1,
                meteorites: [
                    {
                        id: '57167',
                        year: 2000
                    }
                ]
            }
        });

        expect((await controlled.fetch(new Request('https://example.com/get?id=999'), env)).status).toBe(404);
        expect(
            (
                await controlled.fetch(
                    new Request('https://example.com/search?centerLatitude=0&centerLongitude=-179.9&radius=200'),
                    env
                )
            ).status
        ).toBe(200);
        vi.doUnmock('../../src/cache.ts');
        vi.doUnmock('../../src/rate.ts');
    });
});

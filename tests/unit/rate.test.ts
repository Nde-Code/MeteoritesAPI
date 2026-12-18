import { afterEach, describe, expect, it, vi } from 'vitest';

import { checkBurstRateLimit, hashIpAddress } from '../../src/rate.ts';

describe('rate limiting', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('hashes an IP address deterministically', async () => {
        const first = await hashIpAddress('127.0.0.1', 'test-salt');
        const second = await hashIpAddress('127.0.0.1', 'test-salt');
        expect(first).toMatch(/^[a-f0-9]{64}$/);
        expect(first).toBe(second);
    });

    it('allows the first request and rejects a cached request', async () => {
        const cache = {
            match: vi.fn(async (): Promise<Response | null> => null),
            put: vi.fn(async () => undefined)
        };
        vi.stubGlobal('caches', { default: cache });
        expect(await checkBurstRateLimit('ip', 2)).toBe(true);
        expect(cache.put).toHaveBeenCalledOnce();

        cache.match.mockResolvedValueOnce(new Response('1'));
        expect(await checkBurstRateLimit('ip', 2)).toBe(false);
    });

    it('fails closed when the Cache API is unavailable', async () => {
        vi.stubGlobal('caches', {});
        expect(await checkBurstRateLimit('ip', 1)).toBe(false);
    });

    it('fails closed and logs Cache API exceptions', async () => {
        vi.stubGlobal('caches', {
            default: {
                match: vi.fn(async () => {
                    throw new Error('cache failure');
                })
            }
        });
        const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        expect(await checkBurstRateLimit('ip', 1)).toBe(false);
        expect(spy).toHaveBeenCalledWith('[ERROR] Cloudflare Cache API failure.');
    });
});

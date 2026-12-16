import { describe, expect, it, vi } from 'vitest';

describe('health check', () => {
    it('returns a healthy response for initialized caches', async () => {
        const { handleHealthCheck } = await import('../../src/health.ts');
        const response = await handleHealthCheck();
        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.status).toBe('healthy');
        expect(body.checks.cache_ready).toBe(true);
    });

    it('returns an unhealthy response when cache data is unavailable', async () => {
        vi.resetModules();
        vi.doMock('../../src/cache.ts', () => ({
            cachedMeteorites: [],
            cachedShuffledMeteorites: [],
            cachedStats: null,
            meteoritesById: new Map(),
            meteoritesByName: new Map(),
            isCacheReady: false
        }));
        const { handleHealthCheck } = await import('../../src/health.ts');
        const response = await handleHealthCheck();
        expect(response.status).toBe(503);
        const body = await response.json();
        expect(body.status).toBe('unhealthy');
        expect(body.message).toBe('One or more endpoints may be unavailable.');
        vi.doUnmock('../../src/cache.ts');
    });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/rate.ts', () => ({
    hashIpAddress: vi.fn(async () => 'hashed-ip'),
    checkBurstRateLimit: vi.fn(async () => true)
}));

import {
    applyRateLimit,
    createJsonResponse,
    getTrimmedQueryParameter,
    hasValidConfigMinimums,
    isPositiveInteger,
    logMessage,
    normalizeSearchText,
    parseOptionalNumber,
    sortDistribution
} from '../../src/utils.ts';
import { checkBurstRateLimit } from '../../src/rate.ts';

describe('utility functions', () => {
    afterEach(() => {
        vi.clearAllMocks();
        vi.mocked(checkBurstRateLimit).mockResolvedValue(true);
    });

    it('creates JSON responses with CORS and custom headers', async () => {
        const response = createJsonResponse({ ok: true }, 201, { 'X-Test': 'yes' });
        expect(response.status).toBe(201);
        expect(response.headers.get('Content-Type')).toBe('application/json');
        expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
        expect(response.headers.get('X-Test')).toBe('yes');
        expect(await response.json()).toEqual({ ok: true });
    });

    it('normalizes accented and uppercase search text', () => {
        expect(normalizeSearchText('  ÀBEE  ').trim()).toBe('abee');
        expect(normalizeSearchText('Été')).toBe('ete');
    });

    it('validates configured minimum values and handles undefined values', () => {
        expect(hasValidConfigMinimums({ RATE_LIMIT_INTERVAL_S: 2 } as never, { RATE_LIMIT_INTERVAL_S: 1 })).toBe(true);
        expect(hasValidConfigMinimums({} as never, { RATE_LIMIT_INTERVAL_S: 1 })).toBe(false);
        expect(hasValidConfigMinimums({ RATE_LIMIT_INTERVAL_S: 0 } as never, { RATE_LIMIT_INTERVAL_S: 1 })).toBe(false);
    });

    it('applies rate limits and returns the configured 429 response', async () => {
        vi.mocked(checkBurstRateLimit).mockResolvedValueOnce(false);
        const response = await applyRateLimit(
            new Request('https://example.com/', { headers: { 'cf-connecting-ip': '1.2.3.4' } }),
            {
                IP_HASH_SALT: 'salt',
                RATE_LIMIT_INTERVAL_S: 3
            } as never
        );
        expect(response?.status).toBe(429);
        expect(await response?.json()).toEqual({ warning: 'Rate limit exceeded: only 1 request per 3s allowed.' });
    });

    it('allows requests without an IP header and on successful cache checks', async () => {
        expect(
            await applyRateLimit(new Request('https://example.com/'), {
                IP_HASH_SALT: 'salt',
                RATE_LIMIT_INTERVAL_S: 1
            } as never)
        ).toBeNull();
    });

    it('logs short and truncated messages', () => {
        const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        logMessage('INFO', 'short');
        logMessage('WARN', 'x'.repeat(2100));
        expect(spy).toHaveBeenCalledWith('[INFO] short');
        expect(spy.mock.calls[1][0]).toContain('[...]');
        spy.mockRestore();
    });

    it('recognizes positive integers', () => {
        expect(isPositiveInteger(1)).toBe(true);
        expect(isPositiveInteger(0)).toBe(false);
        expect(isPositiveInteger(-1)).toBe(false);
        expect(isPositiveInteger(1.5)).toBe(false);
        expect(isPositiveInteger(Number.NaN)).toBe(false);
    });

    it('sorts year distributions numerically and recclass distributions by count', () => {
        expect(sortDistribution({ '1900': 2, '1800': 1 }, 'year')).toEqual({ '1800': 1, '1900': 2 });
        expect(sortDistribution({ L6: 2, H5: 4 }, 'recclass')).toEqual({ H5: 4, L6: 2 });
    });

    it('trims, rejects empty, and rejects overlong query parameters', () => {
        expect(getTrimmedQueryParameter(null)).toBeNull();
        expect(getTrimmedQueryParameter(undefined)).toBeNull();
        expect(getTrimmedQueryParameter('')).toBeNull();
        expect(getTrimmedQueryParameter('   ')).toBeNull();
        expect(getTrimmedQueryParameter('  L6  ')).toBe('L6');
        expect(getTrimmedQueryParameter('x'.repeat(257))).toBeNull();
        expect(getTrimmedQueryParameter('x'.repeat(357))).toBeNull();
    });

    it('parses optional numbers and rejects invalid values', () => {
        expect(parseOptionalNumber(null)).toBeNull();
        expect(parseOptionalNumber(undefined)).toBeNull();
        expect(parseOptionalNumber('')).toBeNull();
        expect(parseOptionalNumber(' 123.5 ')).toBe(123.5);
        expect(parseOptionalNumber('abc')).toBeNull();
    });
});

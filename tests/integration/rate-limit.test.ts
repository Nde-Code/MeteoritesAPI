import { describe, expect, it } from 'vitest';
import { config } from '../../config.ts';
import { jsonResponse } from './helpers';

describe('rate limiting', () => {
    it.each([
        ['/stats', '/stats'],
        ['/health', '/health'],
        ['/random?count=5', '/random?count=5'],
        ['/get?id=57167', '/get?id=57167'],
        ['/search?recclass=L6&limit=5', '/search?recclass=L6&limit=5']
    ])(
        'triggers 429 and recovers for %s',
        async (_name, path) => {
            const statuses: number[] = [];
            for (let i = 0; i < 5; i++) {
                const { response, body } = await jsonResponse(path, {
                    headers: { 'cf-connecting-ip': `rate-test-${_name}` }
                });
                statuses.push(response.status);
                if (response.status === 429) {
                    expect(body).toHaveProperty('warning');
                    expect(body).not.toHaveProperty('success');
                }
            }
            expect(statuses).toContain(429);

            const recoveryWaitMs = config.RATE_LIMIT_INTERVAL_S * 1000 + 100;
            await new Promise((resolve) => setTimeout(resolve, recoveryWaitMs));
            const recovered = await jsonResponse(path, { headers: { 'cf-connecting-ip': `rate-test-${_name}` } });
            expect(recovered.response.status).toBe(200);
        },
        config.RATE_LIMIT_INTERVAL_S * 1000 + 5000
    );
});

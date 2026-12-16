import { describe, expect, it } from 'vitest';
import { jsonResponse } from './helpers';

describe('/health and /stats', () => {
    it('returns a healthy health response', async () => {
        const { response, body } = await jsonResponse('/health');
        expect(response.status).toBe(200);
        expect(body.status).toBe('healthy');
        expect(body.checks.cache_ready).toBe(true);
    });

    it('returns complete statistics', async () => {
        const { response, body } = await jsonResponse('/stats');
        expect(response.status).toBe(200);
        expect(body.success).toHaveProperty('meteorites_count');
        expect(body.success).toHaveProperty('min_year');
        expect(body.success).toHaveProperty('max_year');
        expect(body.success).toHaveProperty('fall_counts');
    });
});

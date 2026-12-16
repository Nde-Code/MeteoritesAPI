import { describe, expect, it } from 'vitest';
import { config } from '../../config.ts';
import { jsonResponse } from './helpers';

describe('/random', () => {
    it('returns the configured default number of meteorites', async () => {
        const { response, body } = await jsonResponse('/random');
        expect(response.status).toBe(200);
        expect(body.success.count).toBe(config.DEFAULT_RANDOM_NUMBER_OF_METEORITES);
        expect(body.success.meteorites).toHaveLength(config.DEFAULT_RANDOM_NUMBER_OF_METEORITES);
    });

    it.each([
        ['-5', 400],
        ['0', 400],
        ['-1', 400],
        [String(config.MAX_RANDOM_METEORITES + 1), 400],
        ['1000000000', 400],
        ['0.5', 400]
    ])('rejects count=%s with status %i', async (count, status) => {
        const { response } = await jsonResponse(`/random?count=${count}`);
        expect(response.status).toBe(status);
    });

    it('returns count 1 at the minimum boundary', async () => {
        const { response, body } = await jsonResponse('/random?count=1');
        expect(response.status).toBe(200);
        expect(body.success.count).toBe(1);
        expect(body.success.meteorites).toHaveLength(1);
    });

    it('returns the configured maximum count at the boundary', async () => {
        const { response, body } = await jsonResponse(`/random?count=${config.MAX_RANDOM_METEORITES}`);
        expect(response.status).toBe(200);
        expect(body.success.count).toBe(config.MAX_RANDOM_METEORITES);
        expect(body.success.meteorites).toHaveLength(config.MAX_RANDOM_METEORITES);
    });

    it('returns a valid structure for count 3', async () => {
        const { response, body } = await jsonResponse('/random?count=3');
        expect(response.status).toBe(200);
        expect(Number.isInteger(body.success.count)).toBe(true);
        expect(body.success.count).toBe(body.success.meteorites.length);
    });
});

import { describe, expect, it } from 'vitest';
import { config } from '../../config.ts';
import { jsonResponse } from './helpers';

describe('/search filters and results', () => {
    it('filters years inclusively', async () => {
        const { response, body } = await jsonResponse('/search?minYear=1900&maxYear=1950&limit=100');
        expect(response.status).toBe(200);
        for (const meteorite of body.success.meteorites) {
            if (meteorite.year !== null) {
                expect(meteorite.year).toBeGreaterThanOrEqual(1900);
                expect(meteorite.year).toBeLessThanOrEqual(1950);
            }
        }
    });

    it('filters masses inclusively', async () => {
        const { response, body } = await jsonResponse('/search?minMass=100&maxMass=500&limit=200');
        expect(response.status).toBe(200);
        for (const meteorite of body.success.meteorites) {
            if (meteorite.mass !== null) {
                expect(meteorite.mass).toBeGreaterThanOrEqual(100);
                expect(meteorite.mass).toBeLessThanOrEqual(500);
            }
        }
    });

    it('supports minMass alone and maxMass alone', async () => {
        const min = await jsonResponse('/search?minMass=100&limit=50');
        const max = await jsonResponse('/search?maxMass=500&limit=50');
        expect(min.response.status).toBe(200);
        expect(max.response.status).toBe(200);
        for (const meteorite of min.body.success.meteorites) {
            if (meteorite.mass !== null) expect(meteorite.mass).toBeGreaterThanOrEqual(100);
        }
        for (const meteorite of max.body.success.meteorites) {
            if (meteorite.mass !== null) expect(meteorite.mass).toBeLessThanOrEqual(500);
        }
    });

    it('supports minYear and maxYear alone', async () => {
        const min = await jsonResponse('/search?minYear=2010&limit=50');
        const max = await jsonResponse('/search?maxYear=1800&limit=50');
        expect(min.response.status).toBe(200);
        expect(max.response.status).toBe(200);
        for (const meteorite of min.body.success.meteorites) {
            if (meteorite.year !== null) expect(meteorite.year).toBeGreaterThanOrEqual(2010);
        }
        for (const meteorite of max.body.success.meteorites) {
            if (meteorite.year !== null) expect(meteorite.year).toBeLessThanOrEqual(1800);
        }
    });

    it('returns no results for an inverted year range', async () => {
        const { response, body } = await jsonResponse('/search?minYear=2024&maxYear=1900');
        expect(response.status).toBe(200);
        expect(body.success.count).toBe(0);
    });

    it('maintains recclass and fall integrity', async () => {
        const { response, body } = await jsonResponse('/search?recclass=L6&fall=found&limit=50');
        expect(response.status).toBe(200);
        for (const meteorite of body.success.meteorites) {
            expect(meteorite.recclass).toBe('L6');
            expect(meteorite.fall.toLowerCase()).toBe('found');
        }
    });

    it('trims recclass values and is case-insensitive for fall', async () => {
        const trimmed = await jsonResponse('/search?recclass=%20%20L6%20%20');
        expect(trimmed.response.status).toBe(200);
        expect(trimmed.body.success.count).toBeGreaterThan(0);
        const upper = await jsonResponse('/search?fall=FELL&limit=5');
        const lower = await jsonResponse('/search?fall=fell&limit=5');
        expect(upper.response.status).toBe(200);
        expect(lower.response.status).toBe(200);
        expect(upper.body.success.count).toBe(lower.body.success.count);
    });

    it('returns 200 with zero results for an unknown class', async () => {
        const { response, body } = await jsonResponse('/search?recclass=NonExistentClass123');
        expect(response.status).toBe(200);
        expect(body.success.count).toBe(0);
        expect(body.success.meteorites).toEqual([]);
    });

    it('respects limits and clamps values above the configured maximum', async () => {
        const limited = await jsonResponse('/search?recclass=L6&limit=2');
        expect(limited.response.status).toBe(200);
        expect(limited.body.success.meteorites.length).toBeLessThanOrEqual(2);
        for (const limit of [
            String(config.MAX_RETURNED_SEARCH_RESULTS * 10),
            String(Math.max(10000, config.MAX_RETURNED_SEARCH_RESULTS + 1))
        ]) {
            const clamped = await jsonResponse(`/search?recclass=L6&limit=${limit}`);
            expect(clamped.response.status).toBe(200);
            expect(clamped.body.success.meteorites.length).toBeLessThanOrEqual(config.MAX_RETURNED_SEARCH_RESULTS);
        }
    });

    it('keeps count consistent with the meteorite list', async () => {
        const { response, body } = await jsonResponse('/search?recclass=L6&limit=5');
        expect(response.status).toBe(200);
        expect(body.success.count).toBe(body.success.meteorites.length);
    });
});

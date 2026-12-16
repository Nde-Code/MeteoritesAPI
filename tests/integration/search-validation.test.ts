import { describe, expect, it } from 'vitest';
import { config } from '../../config.ts';
import { jsonResponse } from './helpers';

describe('/search parameter validation', () => {
    it('rejects an empty search', async () => {
        const { response, body } = await jsonResponse('/search');
        expect(response.status).toBe(400);
        expect(body).toHaveProperty('error');
    });

    it.each([
        'fall=unknown',
        'year=1991&minYear=1990',
        'mass=100&minMass=10',
        'radius=0',
        `radius=${config.MAX_RADIUS + 1}`,
        'year=abc',
        'centerLatitude=10',
        'recclass=',
        'recclass=L6&limit=0',
        'recclass=L6&limit=-1',
        'recclass=L6&limit=1.5',
        'centerLatitude=91&centerLongitude=0&radius=1',
        'centerLatitude=0&centerLongitude=181&radius=1',
        'centerLatitude=0&centerLongitude=0&radius=0'
    ])('rejects invalid query %s', async (query) => {
        const { response } = await jsonResponse(`/search?${query}`);
        expect(response.status).toBe(400);
    });

    it('accepts or rejects the latitude boundary matrix', async () => {
        for (const [lat, status] of [
            ['90', 200],
            ['90.0', 200],
            ['-90', 200],
            ['-90.0', 200],
            ['89.9999', 200],
            ['-89.9999', 200],
            ['0', 200],
            ['45.5', 200],
            ['-45.5', 200],
            ['90.00001', 400],
            ['90.1', 400],
            ['-90.00001', 400],
            ['-90.1', 400]
        ] as const) {
            const { response } = await jsonResponse(`/search?centerLatitude=${lat}&centerLongitude=0&radius=10`);
            expect(response.status).toBe(status);
        }
    });

    it('accepts or rejects the longitude boundary matrix', async () => {
        for (const [lon, status] of [
            ['180', 200],
            ['180.0', 200],
            ['-180', 200],
            ['-180.0', 200],
            ['179.9999', 200],
            ['-179.9999', 200],
            ['0', 200],
            ['90', 200],
            ['-90', 200],
            ['170', 200],
            ['-170', 200],
            ['180.00001', 400],
            ['180.1', 400],
            ['-180.00001', 400],
            ['-180.1', 400]
        ] as const) {
            const { response } = await jsonResponse(`/search?centerLatitude=0&centerLongitude=${lon}&radius=10`);
            expect(response.status).toBe(status);
        }
    });

    it('accepts exact radius boundaries and rejects adjacent values', async () => {
        for (const [radius, status] of [
            [String(config.MIN_RADIUS), 200],
            [String(config.MAX_RADIUS), 200],
            [String(config.MIN_RADIUS - 1), 400],
            ['-5', 400],
            [String(config.MAX_RADIUS + 1), 400],
            ['0.5', 400]
        ] as const) {
            const { response } = await jsonResponse(
                `/search?centerLatitude=17.174930&centerLongitude=-11.341330&radius=${radius}`
            );
            expect(response.status).toBe(status);
        }
    });

    it('treats zero and extreme numeric values as valid filters', async () => {
        for (const query of ['mass=0', 'year=0', 'year=5000', 'mass=1000000000']) {
            const { response, body } = await jsonResponse(`/search?${query}`);
            expect(response.status).toBe(200);
            expect(body).toHaveProperty('success');
        }
    });

    it('preserves the year and mass boundary behavior', async () => {
        for (const query of [
            'minYear=1800&maxYear=1800&recclass=L6&limit=5',
            'year=1800&recclass=L6&limit=5',
            'minYear=-2024&recclass=L6&limit=5',
            'maxYear=9999&recclass=L6&limit=5',
            'minYear=abc&recclass=L6&limit=5',
            'minMass=0.1&maxMass=0.1&recclass=L6&limit=5',
            'mass=999999&recclass=L6&limit=5',
            'minMass=0&recclass=L6&limit=5',
            'maxMass=999999999&recclass=L6&limit=5',
            'minMass=abc&recclass=L6&limit=5'
        ]) {
            expect((await jsonResponse(`/search?${query}`)).response.status).toBe(200);
        }
    });

    it('handles special characters and whitespace', async () => {
        for (const query of ['recclass=L6', 'recclass=L6%20', 'recclass=%20L6', 'recclass=L(6)', 'recclass=L6%0A']) {
            expect((await jsonResponse(`/search?${query}`)).response.status).toBe(200);
        }
        expect((await jsonResponse('/search?recclass=%20%20%20')).response.status).toBe(400);
        expect((await jsonResponse('/search?recclass=%09')).response.status).toBe(400);
        expect((await jsonResponse('/search?fall=%20%20fell%20%20')).response.status).toBe(200);
        expect((await jsonResponse('/search?recclass=L6&fall=%20%20FELL%20%20')).response.status).toBe(200);
    });
});

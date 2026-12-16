import { describe, expect, it } from 'vitest';
import { jsonResponse } from './helpers';

describe('/search geographic filters', () => {
    it('finds Boumdeid within 1 km', async () => {
        const { response, body } = await jsonResponse(
            '/search?centerLatitude=17.174930&centerLongitude=-11.341330&radius=1'
        );
        expect(response.status).toBe(200);
        expect(body.success.meteorites.some((meteorite: any) => meteorite.name.includes('Boumdeid'))).toBe(true);
    });

    it('wraps around the 180 degree meridian', async () => {
        const { response, body } = await jsonResponse('/search?centerLatitude=-38.25&centerLongitude=179.9&radius=200');
        expect(response.status).toBe(200);
        expect(body.success.meteorites.some((meteorite: any) => meteorite.name.includes('Waingaromia'))).toBe(true);
    });

    it('handles North and South poles safely', async () => {
        for (const query of [
            'centerLatitude=90&centerLongitude=0&radius=10',
            'centerLatitude=-90&centerLongitude=180&radius=1'
        ]) {
            const { response, body } = await jsonResponse(`/search?${query}`);
            expect(response.status).toBe(200);
            expect(body).toHaveProperty('success');
        }
    });

    it('supports Null Island and a Pacific Northwest search', async () => {
        for (const query of [
            'centerLatitude=0&centerLongitude=0&radius=1',
            'centerLatitude=45&centerLongitude=-120&radius=100'
        ]) {
            expect((await jsonResponse(`/search?${query}&recclass=L6`)).response.status).toBe(200);
        }
    });

    it('combines all filters and returns Boumdeid', async () => {
        const { response, body } = await jsonResponse(
            '/search?recclass=L6&fall=fell&minYear=2000&maxMass=4000&centerLatitude=17.174930&centerLongitude=-11.341330&radius=5&limit=10'
        );
        expect(response.status).toBe(200);
        expect(body.success.meteorites.some((meteorite: any) => meteorite.name.includes('Boumdeid'))).toBe(true);
    });
});

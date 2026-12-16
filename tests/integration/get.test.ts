import { describe, expect, it } from 'vitest';
import { jsonResponse } from './helpers';

describe('/get', () => {
    it('rejects missing parameters', async () => {
        const { response, body } = await jsonResponse('/get');
        expect(response.status).toBe(400);
        expect(body).toHaveProperty('error');
    });

    it('rejects id and name together', async () => {
        const { response } = await jsonResponse('/get?id=1&name=Abee');
        expect(response.status).toBe(400);
    });

    it.each(['0', '-1', '1.5', 'abc14'])('rejects invalid id %s', async (id) => {
        const { response, body } = await jsonResponse(`/get?id=${id}`);
        expect(response.status).toBe(400);
        expect(body).toHaveProperty('error');
    });

    it('rejects id and name longer than 256 characters', async () => {
        const long = 'x'.repeat(257);
        expect((await jsonResponse(`/get?id=${long}`)).response.status).toBe(400);
        expect((await jsonResponse(`/get?name=${long}`)).response.status).toBe(400);
        expect((await jsonResponse(`/get?id=${long}&name=${long}`)).response.status).toBe(400);
    });

    it('returns 404 for unknown identifiers', async () => {
        expect((await jsonResponse('/get?id=999999999')).response.status).toBe(404);
        expect((await jsonResponse('/get?name=nonexistent_meteorite_xyz')).response.status).toBe(404);
        expect((await jsonResponse('/get?name=')).response.status).toBe(400);
        expect((await jsonResponse('/get?id=')).response.status).toBe(400);
    });

    it('returns meteorite 57167 by id', async () => {
        const { response, body } = await jsonResponse('/get?id=57167');
        expect(response.status).toBe(200);
        expect(body.success.meteorite.id).toBe('57167');
    });

    it('finds Boumdeid by name', async () => {
        const { response, body } = await jsonResponse('/get?name=Boumdeid%20(2011)');
        expect(response.status).toBe(200);
        expect(body.success.meteorite.name).toContain('Boumdeid');
    });

    it('normalizes accents and surrounding whitespace', async () => {
        const accent = await jsonResponse('/get?name=%C3%80bee');
        expect(accent.response.status).toBe(200);
        const trimmed = await jsonResponse('/get?name=%20%20Abee%20%20');
        expect(trimmed.response.status).toBe(200);
        expect(trimmed.body.success.meteorite.name).toContain('Abee');
    });

    it('returns 404 for a very large valid id', async () => {
        const { response } = await jsonResponse('/get?id=999999999999999999');
        expect(response.status).toBe(404);
    });
});

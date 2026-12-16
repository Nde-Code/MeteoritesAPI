import { describe, expect, it } from 'vitest';
import { jsonResponse, workerRequest } from './helpers';

describe('general endpoints', () => {
    it('returns the API welcome payload from /', async () => {
        const { response, body } = await jsonResponse('/');
        expect(response.status).toBe(200);
        expect(response.headers.get('Content-Type')).toContain('application/json');
        expect(body).toHaveProperty('success');
    });

    it('returns an empty favicon response', async () => {
        const response = await workerRequest('/favicon.ico');
        expect(response.status).toBe(204);
        expect(await response.text()).toBe('');
    });

    it('supports CORS preflight', async () => {
        const response = await workerRequest('/', { method: 'OPTIONS' });
        expect(response.status).toBe(204);
        expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
        expect(response.headers.get('Access-Control-Allow-Methods')).toContain('GET');
        expect(response.headers.get('Access-Control-Max-Age')).toBe('86400');
    });

    it('rejects unknown endpoints', async () => {
        const { response, body } = await jsonResponse('/this-does-not-exist');
        expect(response.status).toBe(404);
        expect(body).toHaveProperty('error');
    });

    it('rejects unsupported HTTP methods', async () => {
        const response = await workerRequest('/search', { method: 'POST' });
        expect(response.status).toBe(404);
    });
});

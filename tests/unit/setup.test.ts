import { describe, expect, it } from 'vitest';

describe('Unit test setup', () => {
    it('runs correctly in Node.js', () => {
        expect(1 + 1).toBe(2);
    });

    it('has access to Node.js environment', () => {
        expect(process.version).toBeDefined();
    });
});

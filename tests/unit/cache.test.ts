import { describe, expect, it, vi } from 'vitest';

import {
    cachedMeteorites,
    cachedShuffledMeteorites,
    cachedStats,
    meteoritesById,
    meteoritesByName,
    isCacheReady
} from '../../src/cache.ts';

describe('dataset cache initialization', () => {
    it('loads the meteorite dataset and indexes', () => {
        expect(cachedMeteorites.length).toBeGreaterThan(0);
        expect(cachedShuffledMeteorites.length).toBe(cachedMeteorites.length);
        expect(cachedStats).not.toBeNull();
        expect(meteoritesById.size).toBeGreaterThan(0);
        expect(meteoritesByName.size).toBeGreaterThan(0);
        expect(isCacheReady).toBe(true);
    });

    it('contains valid known meteorites and normalized name lookups', () => {
        expect(meteoritesById.has('57167')).toBe(true);
        expect(meteoritesByName.has('boumdeid (2011)')).toBe(true);
        expect(meteoritesByName.get('abee')?.name).toBe('Abee');
        expect(cachedMeteorites.every((meteorite) => typeof meteorite.id === 'string')).toBe(true);
    });

    it('initializes edge-case records and empty statistics branches', async () => {
        vi.resetModules();
        vi.doMock('../../data/meteorites_small.json', () => ({
            default: {
                meteorites: {
                    empty: {
                        id: '1',
                        name: '',
                        recclass: '',
                        mass: '',
                        fall: '',
                        year: '',
                        latitude: '',
                        longitude: ''
                    },
                    fell: {
                        id: '2',
                        name: 'FellOne',
                        recclass: 'L6',
                        mass: '12.5',
                        fall: 'Fell',
                        year: '1900',
                        latitude: '10',
                        longitude: '20'
                    },
                    found: {
                        id: '3',
                        name: 'FoundOne',
                        recclass: 'H5',
                        mass: '0',
                        fall: 'Found',
                        year: '2000',
                        latitude: '-10',
                        longitude: '-20'
                    },
                    unknown: {
                        id: '4',
                        name: 'UnknownOne',
                        recclass: 'C1',
                        mass: '100',
                        fall: 'Unknown',
                        year: '1800',
                        latitude: '',
                        longitude: ''
                    }
                }
            }
        }));
        const cache = await import('../../src/cache.ts');
        expect(cache.cachedMeteorites).toHaveLength(4);
        expect(cache.cachedStats).not.toBeNull();
        expect(cache.isCacheReady).toBe(true);
        vi.doUnmock('../../data/meteorites_small.json');
    });

    it('handles a completely empty valid dataset for null statistics', async () => {
        vi.resetModules();
        vi.doMock('../../data/meteorites_small.json', () => ({
            default: {
                meteorites: {
                    empty: {
                        id: '',
                        name: '',
                        recclass: '',
                        mass: '',
                        fall: '',
                        year: '',
                        latitude: '',
                        longitude: ''
                    }
                }
            }
        }));
        const cache = await import('../../src/cache.ts');
        const stats = cache.cachedStats as any;
        expect(stats.min_year).toBeNull();
        expect(stats.max_year).toBeNull();
        expect(stats.min_mass_g).toBeNull();
        expect(stats.max_mass_g).toBeNull();
        expect(stats.avg_mass_g).toBeNull();
        vi.doUnmock('../../data/meteorites_small.json');
    });
});

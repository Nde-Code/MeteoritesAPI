import rawData from '../data/meteorites_small.json';

import { normalizeSearchText, sortDistribution } from './utils.ts';

import type { Meteorite, MeteoriteList, MeteoriteRawList, MeteoriteRecordMap } from '../src/types/meteorites.types.ts';

type MeteoritesDataset = { meteorites: MeteoriteRecordMap };

export let cachedMeteorites: MeteoriteList = [];

export let cachedShuffledMeteorites: MeteoriteList = [];

export let cachedStats: unknown = null;

export const meteoritesById: Map<string, Meteorite> = new Map<string, Meteorite>();

export const meteoritesByName: Map<string, Meteorite> = new Map<string, Meteorite>();

const parseOptionalNumber = (value: string | undefined, parser: typeof parseInt | typeof parseFloat) => {
    if (!value || value.trim() === '') return null;

    const parsedNumber = parser(value);

    return isNaN(parsedNumber) ? null : parsedNumber;
};

function initializeData() {
    const rawDataset: MeteoritesDataset = rawData as MeteoritesDataset;

    const rawMeteorites: MeteoriteRawList = Object.values(rawDataset.meteorites);

    const cleanedMeteorites: MeteoriteList = [];

    const yearDistribution: Record<string, number> = {};

    const recclassDistribution: Record<string, number> = {};

    let minYear = Infinity,
        maxYear = -Infinity;

    let minMass = Infinity,
        maxMass = -Infinity;

    let totalMass = 0,
        validMassCount = 0,
        geolocatedCount = 0;

    let fellCount = 0,
        foundCount = 0;

    for (const meteorite of rawMeteorites) {
        const year = parseOptionalNumber(meteorite.year, parseInt);

        const mass = parseOptionalNumber(meteorite.mass, parseFloat);

        const latitude = parseOptionalNumber(meteorite.latitude, parseFloat);

        const longitude = parseOptionalNumber(meteorite.longitude, parseFloat);

        const cleanedMeteorite: Meteorite = { ...meteorite, year, mass, latitude, longitude };

        cleanedMeteorites.push(cleanedMeteorite);

        if (meteorite.id) meteoritesById.set(meteorite.id, cleanedMeteorite);

        if (meteorite.name) meteoritesByName.set(normalizeSearchText(meteorite.name), cleanedMeteorite);

        if (year !== null) {
            if (year < minYear) minYear = year;

            if (year > maxYear) maxYear = year;

            yearDistribution[year] = (yearDistribution[year] || 0) + 1;
        }

        if (mass !== null && mass > 0) {
            if (mass < minMass) minMass = mass;

            if (mass > maxMass) maxMass = mass;

            totalMass += mass;

            validMassCount++;
        }

        if (meteorite.recclass) {
            const recclass = meteorite.recclass.trim();

            recclassDistribution[recclass] = (recclassDistribution[recclass] || 0) + 1;
        }

        const fall = meteorite.fall?.toLowerCase();

        if (fall === 'fell') fellCount++;
        else if (fall === 'found') foundCount++;

        if (latitude !== null && longitude !== null) geolocatedCount++;
    }

    cachedMeteorites = cleanedMeteorites;

    const shuffledMeteorites = [...cleanedMeteorites];

    for (let i = shuffledMeteorites.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [shuffledMeteorites[i], shuffledMeteorites[j]] = [shuffledMeteorites[j], shuffledMeteorites[i]];
    }

    cachedShuffledMeteorites = shuffledMeteorites;

    cachedStats = {
        meteorites_count: cleanedMeteorites.length,

        min_year: minYear === Infinity ? null : minYear.toString(),

        max_year: maxYear === -Infinity ? null : maxYear.toString(),

        min_mass_g: minMass === Infinity ? null : minMass,

        max_mass_g: maxMass === -Infinity ? null : maxMass,

        avg_mass_g: validMassCount > 0 ? parseFloat((totalMass / validMassCount).toFixed(2)) : null,

        years: Object.keys(yearDistribution).sort((a, b) => Number(a) - Number(b)),

        years_distribution: sortDistribution(yearDistribution, 'year'),

        recclasses: Object.keys(recclassDistribution).sort(),

        recclasses_distribution: sortDistribution(recclassDistribution, 'recclass'),

        geolocated_count: geolocatedCount,

        fall_counts: { fell: fellCount, found: foundCount }
    };
}

initializeData();

export const isCacheReady: boolean = cachedMeteorites.length > 0 && meteoritesById.size > 0 && cachedStats !== null;

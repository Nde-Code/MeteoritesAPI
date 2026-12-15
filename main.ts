import {
    cachedMeteorites,
    cachedShuffledMeteorites,
    cachedStats,
    meteoritesById,
    meteoritesByName,
    isCacheReady
} from './src/cache.ts';

import type { Env, StaticConfig, RuntimeConfig, SearchFilters } from './src/types/types.ts';

import type { Meteorite, MeteoriteList } from './src/types/meteorites.types.ts';

import { config } from './config.ts';

import {
    createJsonResponse,
    getTrimmedQueryParameter,
    hasValidConfigMinimums,
    isPositiveInteger,
    normalizeSearchText,
    logMessage,
    parseOptionalNumber,
    applyRateLimit
} from './src/utils.ts';

import { handleHealthCheck } from './src/health.ts';

const minimumConfigValues: Partial<Record<keyof StaticConfig, number>> = {
    RATE_LIMIT_INTERVAL_S: 1,

    MAX_RANDOM_METEORITES: 100,

    MAX_RETURNED_SEARCH_RESULTS: 100,

    MIN_RADIUS: 1,

    MAX_RADIUS: 1000,

    DEFAULT_RANDOM_NUMBER_OF_METEORITES: 100
};

async function handleRequest(req: Request, env: Env): Promise<Response> {
    const runtimeConfig: RuntimeConfig = {
        ...config,

        IP_HASH_SALT: env.IP_HASH_SALT ?? ''
    };

    const isConfigurationValid =
        hasValidConfigMinimums(runtimeConfig, minimumConfigValues) &&
        runtimeConfig.DEFAULT_RANDOM_NUMBER_OF_METEORITES <= runtimeConfig.MAX_RANDOM_METEORITES;

    const url: URL = new URL(req.url);

    const pathname: string = url.pathname;

    if (pathname === '/favicon.ico') return new Response(null, { status: 204 });

    if (!runtimeConfig.IP_HASH_SALT) return createJsonResponse({ error: 'Your credentials are missing.' }, 500);

    if (!isConfigurationValid)
        return createJsonResponse({ error: 'Invalid configuration detected. Please refer to the documentation.' }, 500);

    if (!isCacheReady) {
        logMessage('ERROR', 'Data cache is not ready or unavailable.');

        return createJsonResponse({ error: 'Service is warming up or data source is unavailable.' }, 503);
    }

    if (req.method === 'OPTIONS') {
        return new Response(null, {
            status: 204,

            headers: {
                'Access-Control-Allow-Origin': '*',

                'Access-Control-Allow-Methods': 'GET, OPTIONS',

                'Access-Control-Allow-Headers': 'Content-Type',

                'Access-Control-Max-Age': '86400'
            }
        });
    }

    if (req.method === 'GET' && pathname === '/')
        return createJsonResponse(
            {
                success:
                    'Welcome to the API root. See the project repository https://github.com/Nde-Code/MeteoritesAPI for further information.'
            },
            200
        );

    if (req.method === 'GET' && pathname === '/health') {
        const rateLimitResponse: Response | null = await applyRateLimit(req, runtimeConfig);

        if (rateLimitResponse) return rateLimitResponse;

        return await handleHealthCheck();
    }

    if (req.method === 'GET' && pathname === '/stats') {
        const rateLimitResponse: Response | null = await applyRateLimit(req, runtimeConfig);

        if (rateLimitResponse) return rateLimitResponse;

        const statsResponse: Response = createJsonResponse({ success: cachedStats }, 200);

        logMessage('INFO', 'Successfully returned /stats data.');

        return statsResponse;
    }

    if (req.method === 'GET' && pathname === '/random') {
        const rateLimitResponse: Response | null = await applyRateLimit(req, runtimeConfig);

        if (rateLimitResponse) return rateLimitResponse;

        const countParameter: string | null = url.searchParams.get('count');

        let requestedCount: number = countParameter
            ? parseInt(countParameter)
            : runtimeConfig.DEFAULT_RANDOM_NUMBER_OF_METEORITES;

        if (isNaN(requestedCount)) requestedCount = runtimeConfig.DEFAULT_RANDOM_NUMBER_OF_METEORITES;

        const effectiveCount: number = Math.min(requestedCount, cachedShuffledMeteorites.length);

        if (effectiveCount > runtimeConfig.MAX_RANDOM_METEORITES || effectiveCount <= 0)
            return createJsonResponse(
                { error: `The number of meteorites must be between 1 and ${runtimeConfig.MAX_RANDOM_METEORITES}.` },
                400
            );

        const latestStartIndex: number = cachedShuffledMeteorites.length - effectiveCount;

        const startIndex: number = Math.floor(Math.random() * (latestStartIndex + 1));

        const randomMeteorites: MeteoriteList = cachedShuffledMeteorites.slice(startIndex, startIndex + effectiveCount);

        const randomResponse: Response = createJsonResponse(
            {
                success: {
                    count: randomMeteorites.length,

                    meteorites: randomMeteorites
                }
            },
            200
        );

        logMessage(
            'INFO',
            `Returned ${randomMeteorites.length} meteorites from ${pathname + url.search} (start index: ${startIndex}).`
        );

        return randomResponse;
    }

    if (req.method === 'GET' && pathname === '/get') {
        const rateLimitResponse: Response | null = await applyRateLimit(req, runtimeConfig);

        if (rateLimitResponse) return rateLimitResponse;

        const searchParams: URLSearchParams = url.searchParams;

        const idParameter: string | null = getTrimmedQueryParameter(searchParams.get('id'));

        const nameParameter: string | null = getTrimmedQueryParameter(searchParams.get('name'));

        if (!idParameter && !nameParameter)
            return createJsonResponse({ error: 'Invalid or missing query parameter.' }, 400);

        if (idParameter && nameParameter)
            return createJsonResponse({ error: "Please provide either 'id' or 'name', not both." }, 400);

        if (idParameter && !/^[1-9]\d*$/.test(idParameter))
            return createJsonResponse({ error: 'The ID must be a positive integer.' }, 400);

        let meteorite: Meteorite | undefined;

        if (idParameter) meteorite = meteoritesById.get(idParameter);
        else if (nameParameter) meteorite = meteoritesByName.get(normalizeSearchText(nameParameter));

        if (!meteorite) {
            logMessage('WARN', `No meteorite found using ${pathname + url.search}.`);

            return createJsonResponse({ error: 'No meteorite found for the given identifier.' }, 404);
        }

        logMessage('INFO', `Returned meteorite from ${pathname + url.search}.`);

        return createJsonResponse({ success: { meteorite } }, 200);
    }

    if (req.method === 'GET' && pathname === '/search') {
        const rateLimitResponse: Response | null = await applyRateLimit(req, runtimeConfig);

        if (rateLimitResponse) return rateLimitResponse;

        const searchParams: URLSearchParams = url.searchParams;

        const filters: SearchFilters = {
            recclass: getTrimmedQueryParameter(searchParams.get('recclass')),

            fall: getTrimmedQueryParameter(searchParams.get('fall')),

            year: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('year'))),

            minYear: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('minYear'))),

            maxYear: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('maxYear'))),

            mass: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('mass'))),

            minMass: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('minMass'))),

            maxMass: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('maxMass'))),

            centerLatitude: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('centerLatitude'))),

            centerLongitude: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('centerLongitude'))),

            radius: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('radius'))),

            limit: parseOptionalNumber(getTrimmedQueryParameter(searchParams.get('limit')))
        };

        if (
            !filters.recclass &&
            !filters.fall &&
            filters.year === null &&
            filters.minYear === null &&
            filters.maxYear === null &&
            filters.mass === null &&
            filters.minMass === null &&
            filters.maxMass === null &&
            filters.centerLatitude === null &&
            filters.centerLongitude === null &&
            filters.radius === null
        )
            return createJsonResponse(
                { error: 'At least one valid filter parameter is required in the search query.' },
                400
            );

        if (filters.fall && filters.fall.toLowerCase() !== 'fell' && filters.fall.toLowerCase() !== 'found')
            return createJsonResponse({ error: "The fall filter must be set to either 'fell' or 'found'." }, 400);

        if (filters.year !== null && (filters.minYear !== null || filters.maxYear !== null))
            return createJsonResponse({ error: "Cannot combine 'year' with 'minYear' or 'maxYear'." }, 400);

        if (filters.mass !== null && (filters.minMass !== null || filters.maxMass !== null))
            return createJsonResponse({ error: "Cannot combine 'mass' with 'minMass' or 'maxMass'." }, 400);

        if (
            filters.radius !== null &&
            (filters.radius < runtimeConfig.MIN_RADIUS || filters.radius > runtimeConfig.MAX_RADIUS)
        )
            return createJsonResponse(
                {
                    error: `The radius must be between ${runtimeConfig.MIN_RADIUS} km and ${runtimeConfig.MAX_RADIUS} km.`
                },
                400
            );

        if (
            (filters.centerLatitude !== null || filters.centerLongitude !== null || filters.radius !== null) &&
            !(filters.centerLatitude !== null && filters.centerLongitude !== null && filters.radius !== null)
        )
            return createJsonResponse(
                {
                    error: 'Incomplete geographic parameters: centerLatitude, centerLongitude, and radius must all be provided together.'
                },
                400
            );

        if (filters.limit !== null && !isPositiveInteger(filters.limit))
            return createJsonResponse({ error: 'The limit parameter must be a positive integer.' }, 400);

        const effectiveLimit: number =
            filters.limit !== null && isPositiveInteger(filters.limit)
                ? Math.min(filters.limit, runtimeConfig.MAX_RETURNED_SEARCH_RESULTS)
                : runtimeConfig.MAX_RETURNED_SEARCH_RESULTS;

        const useGeographicFilter: boolean =
            filters.centerLatitude !== null && filters.centerLongitude !== null && filters.radius !== null;

        let minLatitude: number = 0,
            maxLatitude: number = 0;

        const EARTH_RADIUS_KM: number = 6371;

        let maxDistanceSquared: number = 0;

        if (useGeographicFilter) {
            if (filters.centerLatitude! < -90 || filters.centerLatitude! > 90)
                return createJsonResponse({ error: 'Latitude must be between -90 and 90.' }, 400);

            if (filters.centerLongitude! < -180 || filters.centerLongitude! > 180)
                return createJsonResponse({ error: 'Longitude must be between -180 and 180.' }, 400);

            const latitudeDelta: number = (filters.radius! / EARTH_RADIUS_KM) * (180 / Math.PI);

            minLatitude = filters.centerLatitude! - latitudeDelta;

            maxLatitude = filters.centerLatitude! + latitudeDelta;

            maxDistanceSquared = (filters.radius! / EARTH_RADIUS_KM) ** 2;
        }

        const matchingMeteorites: MeteoriteList = [];

        const meteorites: MeteoriteList = cachedMeteorites;

        const recclassFilter = filters.recclass?.toLowerCase() ?? null;

        const fallFilter = filters.fall?.toLowerCase() ?? null;

        const centerLatitude: number | null = filters.centerLatitude;

        const centerLongitude: number | null = filters.centerLongitude;

        const DEGREES_TO_RADIANS = Math.PI / 180;

        for (let i = 0; i < meteorites.length; i++) {
            const meteorite = meteorites[i];

            if (recclassFilter && meteorite.recclass?.toLowerCase() !== recclassFilter) continue;

            if (fallFilter && meteorite.fall?.toLowerCase() !== fallFilter) continue;

            if (filters.year !== null) {
                if (meteorite.year !== filters.year) continue;
            } else {
                if (filters.minYear !== null && (meteorite.year === null || meteorite.year < filters.minYear)) continue;

                if (filters.maxYear !== null && (meteorite.year === null || meteorite.year > filters.maxYear)) continue;
            }

            if (filters.mass !== null) {
                if (meteorite.mass !== filters.mass) continue;
            } else {
                if (filters.minMass !== null && (meteorite.mass === null || meteorite.mass < filters.minMass)) continue;

                if (filters.maxMass !== null && (meteorite.mass === null || meteorite.mass > filters.maxMass)) continue;
            }

            if (useGeographicFilter) {
                const latitude: number | null = meteorite.latitude as number | null;

                const longitude: number | null = meteorite.longitude as number | null;

                if (latitude === null || longitude === null || latitude < minLatitude || latitude > maxLatitude)
                    continue;

                let longitudeDifference: number = Math.abs(longitude - centerLongitude!);

                if (longitudeDifference > 180) longitudeDifference = 360 - longitudeDifference;

                const deltaLatitudeRadians: number = (latitude - centerLatitude!) * DEGREES_TO_RADIANS;

                const deltaLongitudeRadians: number = longitudeDifference * DEGREES_TO_RADIANS;

                const horizontalDistance: number =
                    deltaLongitudeRadians * Math.cos((latitude + centerLatitude!) * DEGREES_TO_RADIANS * 0.5);

                if (
                    horizontalDistance * horizontalDistance + deltaLatitudeRadians * deltaLatitudeRadians >
                    maxDistanceSquared
                )
                    continue;
            }

            matchingMeteorites.push(meteorite);

            if (matchingMeteorites.length >= effectiveLimit) break;
        }

        logMessage(
            'INFO',
            `Returned ${matchingMeteorites.length} meteorite${matchingMeteorites.length !== 1 ? 's' : ''} from ${pathname + url.search}.`
        );

        return createJsonResponse(
            { success: { count: matchingMeteorites.length, meteorites: matchingMeteorites } },
            200
        );
    }

    return createJsonResponse({ error: 'The requested endpoint is invalid.' }, 404);
}

export default {
    async fetch(req: Request, env: Env): Promise<Response> {
        try {
            return await handleRequest(req, env);
        } catch (error) {
            logMessage('ERROR', 'An unexpected error occurred while handling the request.');

            return createJsonResponse({ error: 'Internal server error.' }, 500);
        }
    }
};

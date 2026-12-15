import type { StaticConfig, RuntimeConfig } from '../src/types/types.ts';

import { checkBurstRateLimit, hashIpAddress } from '../src/rate.ts';

export function createJsonResponse(body: object, status = 200, headers: HeadersInit = {}): Response {
    return new Response(JSON.stringify(body), {
        status: status,

        headers: {
            'Content-Type': 'application/json',

            'Access-Control-Allow-Origin': '*',

            ...headers
        }
    });
}

export function normalizeSearchText(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

export function hasValidConfigMinimums(
    config: StaticConfig,
    minimumValues: Partial<Record<keyof StaticConfig, number>>
): boolean {
    for (const key in minimumValues) {
        const typedKey = key as keyof StaticConfig;

        const minimumValue = minimumValues[typedKey];

        const actualValue = config[typedKey];

        if (minimumValue !== undefined && (actualValue === undefined || actualValue < minimumValue)) return false;
    }

    return true;
}

export async function applyRateLimit(req: Request, runtimeConfig: RuntimeConfig): Promise<Response | null> {
    const ip: string = req.headers.get('cf-connecting-ip') ?? 'unknown';

    const hashedIpAddress: string = await hashIpAddress(ip, runtimeConfig.IP_HASH_SALT);

    if (!(await checkBurstRateLimit(hashedIpAddress, runtimeConfig.RATE_LIMIT_INTERVAL_S)))
        return createJsonResponse(
            { warning: `Rate limit exceeded: only 1 request per ${runtimeConfig.RATE_LIMIT_INTERVAL_S}s allowed.` },
            429
        );

    return null;
}

export function logMessage(level: 'INFO' | 'WARN' | 'ERROR', text: string): void {
    const MAX_LOG_LENGTH: number = 2000;

    const output: string = text.length <= MAX_LOG_LENGTH ? text : `${text.substring(0, MAX_LOG_LENGTH)} [...]`;

    console.log(`[${level}] ${output}`);
}

export function isPositiveInteger(value: number): boolean {
    return Number.isInteger(value) && value > 0;
}

export function sortDistribution(counts: Record<string, number>, field: 'year' | 'recclass'): Record<string, number> {
    const entries = Object.entries(counts);

    if (field === 'year') entries.sort((a, b) => Number(a[0]) - Number(b[0]));
    else entries.sort((a, b) => b[1] - a[1]);

    return Object.fromEntries(entries);
}

export function getTrimmedQueryParameter(parameter: string | null | undefined): string | null {
    const MAX_PARAMETER_LENGTH: number = 256;

    if (typeof parameter !== 'string') return null;

    if (parameter.length > MAX_PARAMETER_LENGTH + 100) return null;

    const trimmedValue: string = parameter.trim();

    if (trimmedValue.length === 0 || trimmedValue.length > MAX_PARAMETER_LENGTH) return null;

    return trimmedValue;
}

export function parseOptionalNumber(value: string | null | undefined): number | null {
    if (typeof value !== 'string') return null;

    const trimmedValue: string = value.trim();

    if (trimmedValue.length === 0) return null;

    const parsedNumber: number = Number(trimmedValue);

    return isNaN(parsedNumber) ? null : parsedNumber;
}

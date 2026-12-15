import { logMessage } from './utils.ts';

export async function checkBurstRateLimit(hashedIpAddress: string, intervalSeconds: number): Promise<boolean> {
    try {
        const rateLimitCache = (caches as any)?.default;

        if (!rateLimitCache) return false;

        const cacheKey = `https://ratelimit.local/${hashedIpAddress}`;

        const cachedResponse = await rateLimitCache.match(cacheKey);

        if (cachedResponse) return false;

        await rateLimitCache.put(
            cacheKey,
            new Response('1', {
                headers: { 'Cache-Control': `max-age=${intervalSeconds}` }
            })
        );

        return true;
    } catch (error) {
        logMessage('ERROR', 'Cloudflare Cache API failure.');

        return false;
    }
}

export async function hashIpAddress(ip: string, secret: string): Promise<string> {
    const encoder: TextEncoder = new TextEncoder();

    const cryptoKey = await crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );

    const signatureBytes = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(ip));

    return Array.from(new Uint8Array(signatureBytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

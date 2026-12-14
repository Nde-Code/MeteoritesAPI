import { printLogLine } from './utils.ts';

export async function checkTimeRateLimit(hashedIp: string, limitSeconds: number): Promise<boolean> {
    try {
        const cache = (caches as any)?.default;

        if (!cache) return false;

        const cacheKey = `https://ratelimit.local/${hashedIp}`;

        const hit = await cache.match(cacheKey);

        if (hit) return false;

        await cache.put(
            cacheKey,
            new Response('1', {
                headers: { 'Cache-Control': `max-age=${limitSeconds}` }
            })
        );

        return true;
    } catch (_err) {
        printLogLine('ERROR', 'Cloudflare Cache API failure.');

        return false;
    }
}

export async function hashIP(ip: string, secret: string): Promise<string> {
    const encoder: TextEncoder = new TextEncoder();

    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
        'sign'
    ]);

    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));

    return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

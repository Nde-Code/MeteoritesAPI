import { exports } from 'cloudflare:workers';

let requestCounter = 0;

export async function workerRequest(path: string, init?: RequestInit): Promise<Response> {
    requestCounter++;
    const headers = new Headers(init?.headers);
    if (!headers.has('cf-connecting-ip')) headers.set('cf-connecting-ip', `test-ip-${requestCounter}`);
    return exports.default.fetch(new Request(`http://worker.test${path}`, { ...init, headers }));
}

export async function jsonResponse(path: string, init?: RequestInit): Promise<{ response: Response; body: any }> {
    const response = await workerRequest(path, init);
    const body = await response.json();
    return { response, body };
}

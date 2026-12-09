import { vi } from 'vitest';
import { OpenRouterModuleClient } from '../openrouter-client';

describe('OpenRouterModuleClient customParameters (judge provider pinning)', () => {
    const originalFetch = global.fetch;
    const originalKey = process.env.OPENROUTER_API_KEY;

    beforeEach(() => {
        process.env.OPENROUTER_API_KEY = 'test-key';
    });

    afterEach(() => {
        global.fetch = originalFetch;
        process.env.OPENROUTER_API_KEY = originalKey;
    });

    function mockFetch(body: any) {
        const fn = vi.fn().mockResolvedValue({
            ok: true,
            text: async () => JSON.stringify(body),
        });
        global.fetch = fn as any;
        return fn;
    }

    it('merges provider and reasoning into the request body and reports servedBy', async () => {
        const fetchMock = mockFetch({ provider: 'Crusoe', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] });
        const client = new OpenRouterModuleClient();
        const res = await client.makeApiCall({
            modelId: 'openrouter:nvidia/some-judge',
            messages: [{ role: 'user', content: 'hi' }],
            temperature: 0,
            maxTokens: 500,
            customParameters: {
                provider: { order: ['crusoe'], allow_fallbacks: false, quantizations: ['bf16'] },
                reasoning: { enabled: false },
            },
        });
        const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(sent.model).toBe('nvidia/some-judge');
        expect(sent.provider).toEqual({ order: ['crusoe'], allow_fallbacks: false, quantizations: ['bf16'] });
        expect(sent.reasoning).toEqual({ enabled: false });
        expect(sent.temperature).toBe(0);
        expect(sent.max_tokens).toBe(500);
        expect(res.responseText).toBe('ok');
        expect(res.servedBy).toBe('Crusoe');
    });

    it('sends no provider field when customParameters is absent', async () => {
        const fetchMock = mockFetch({ choices: [{ message: { content: 'ok' } }] });
        const client = new OpenRouterModuleClient();
        const res = await client.makeApiCall({ modelId: 'openrouter:x/y', messages: [{ role: 'user', content: 'hi' }] });
        const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(sent.provider).toBeUndefined();
        expect(sent.reasoning).toBeUndefined();
        expect(res.servedBy).toBeUndefined();
    });

    it('ignores customParameters keys outside the allowlist', async () => {
        const fetchMock = mockFetch({ choices: [{ message: { content: 'ok' } }] });
        const client = new OpenRouterModuleClient();
        await client.makeApiCall({
            modelId: 'openrouter:x/y',
            messages: [{ role: 'user', content: 'hi' }],
            temperature: 0,
            maxTokens: 500,
            customParameters: {
                model: 'other/model',
                messages: [{ role: 'user', content: 'replaced' }],
                temperature: 1,
                max_tokens: 9999,
                provider: { order: ['crusoe'] },
            },
        });
        const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(sent.model).toBe('x/y');
        expect(JSON.stringify(sent.messages)).not.toContain('replaced');
        expect(sent.temperature).toBe(0);
        expect(sent.max_tokens).toBe(500);
        expect(sent.provider).toEqual({ order: ['crusoe'] });
    });
});

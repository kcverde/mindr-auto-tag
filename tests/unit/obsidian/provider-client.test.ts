import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderInput, SafeEventCode } from '../../../src/application/ports';
import { MAX_PROVIDER_RESPONSE_BYTES, PROVIDER_TIMEOUT_MS } from '../../../src/constants';
import { OpenAiTagProvider, OPENAI_INSTRUCTIONS, buildOpenAiRequest } from '../../../src/obsidian/provider-client';

const input: ProviderInput = {
  title: 'PRIVATE_TITLE',
  body: 'PRIVATE_BODY',
  existingTags: ['assigned'],
  starterTags: ['home'],
  vaultTags: ['work'],
};

function envelope(payload: unknown, change: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'resp_test',
    status: 'completed',
    error: null,
    incomplete_details: null,
    output: [
      { type: 'reasoning', id: 'reasoning_test', summary: [] },
      {
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', annotations: [], text: JSON.stringify(payload) }],
      },
    ],
    ...change,
  });
}

function setup(response: { status: number; text: string } | Error) {
  const request = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return { ...response, headers: {}, arrayBuffer: new ArrayBuffer(0), json: {} };
  });
  const events: Array<{ code: SafeEventCode; metadata?: unknown }> = [];
  const logger = { record: (code: SafeEventCode, metadata?: unknown) => events.push({ code, metadata }) };
  return { provider: new OpenAiTagProvider(logger, { request }), request, events };
}

function assistantMessage(content: unknown[]): Record<string, unknown> {
  return { type: 'message', role: 'assistant', status: 'completed', content };
}

describe('OpenAI provider contract', () => {
  beforeEach(() => {
    vi.stubGlobal('window', global);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('constructs the exact fixed privacy-bounded contract', () => {
    const request = buildOpenAiRequest(input, 'PRIVATE_KEY');
    expect(request.url).toBe('https://api.openai.com/v1/responses');
    expect(request.headers).toEqual({ Authorization: 'Bearer PRIVATE_KEY', 'Content-Type': 'application/json' });
    expect(typeof request.body).toBe('string');
    const parsed: unknown = JSON.parse(typeof request.body === 'string' ? request.body : '{}');
    expect(parsed).toMatchObject({ model: 'gpt-5.6-luna', reasoning: { effort: 'low' }, store: false, max_output_tokens: 1024 });
    const body = parsed as { input: string; text: { format: { type: string; name: string; strict: boolean; schema: { additionalProperties: boolean } } } };
    expect(JSON.parse(body.input) as unknown).toEqual({ title: input.title, body: input.body, existing_tags: ['assigned'], starter_tags: ['home'], vault_tags: ['work'] });
    expect(body.input).not.toContain('/');
    expect(body.text.format).toMatchObject({ type: 'json_schema', name: 'mindr_tags', strict: true });
    expect(body.text.format.schema.additionalProperties).toBe(false);
  });

  it('instructions encode every approved AI rule', () => {
    for (const phrase of ['one to three', 'Prefer tags from current vault tags', 'starter tags', 'only when neither vocabulary', 'lowercase singular', 'differ only by capitalization', 'note, document, misc, or other', 'never formatting or writing style']) {
      expect(OPENAI_INSTRUCTIONS).toContain(phrase);
    }
  });

  it('makes one call and extracts one completed assistant output payload', async () => {
    const context = setup({ status: 200, text: envelope({ tags: ['home'] }) });
    await expect(context.provider.generate(input, 'key')).resolves.toEqual({ type: 'success', payload: { tags: ['home'] } });
    expect(context.request).toHaveBeenCalledTimes(1);
    expect(context.events).toEqual([]);
  });

  it.each([
    ['missing status', JSON.stringify({ output: [assistantMessage([{ type: 'output_text', text: '{"tags":["home"]}' }])] })],
    ['incomplete', envelope({ tags: ['home'] }, { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })],
    ['failed', envelope({ tags: ['home'] }, { status: 'failed' })],
    ['error', envelope({ tags: ['home'] }, { error: { code: 'bad' } })],
    ['refusal plus text', envelope({ tags: ['home'] }, { output: [assistantMessage([{ type: 'refusal', refusal: 'no' }, { type: 'output_text', text: '{"tags":["home"]}' }])] })],
    ['multiple text parts', envelope({ tags: ['home'] }, { output: [assistantMessage([{ type: 'output_text', text: '{"tags":["home"]}' }, { type: 'output_text', text: '{"tags":["work"]}' }])] })],
    ['unknown output item', envelope({ tags: ['home'] }, { output: [{ type: 'tool_call' }, assistantMessage([{ type: 'output_text', text: '{"tags":["home"]}' }])] })],
    ['unknown message content', envelope({ tags: ['home'] }, { output: [assistantMessage([{ type: 'image', url: 'private' }, { type: 'output_text', text: '{"tags":["home"]}' }])] })],
    ['extra assistant message', envelope({ tags: ['home'] }, { output: [assistantMessage([{ type: 'output_text', text: '{"tags":["home"]}' }]), assistantMessage([{ type: 'output_text', text: '{"tags":["work"]}' }])] })],
  ])('rejects %s envelopes', async (_name, text) => {
    const context = setup({ status: 200, text });
    await expect(context.provider.generate(input, 'key')).resolves.toEqual({ type: 'failure', code: 'invalid-output' });
  });

  it.each([
    [401, 'invalid-credential'], [403, 'invalid-credential'], [429, 'rate-limit'], [500, 'provider-failure'],
  ] as const)('maps HTTP %i to %s with safe status metadata', async (status, code) => {
    const context = setup({ status, text: 'RAW_RESPONSE_CANARY' });
    await expect(context.provider.generate(input, 'PRIVATE_KEY')).resolves.toEqual({ type: 'failure', code });
    expect(context.request).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(context.events)).not.toContain('RAW_RESPONSE_CANARY');
    expect(JSON.stringify(context.events)).not.toContain('PRIVATE_KEY');
    expect(context.events).toEqual([{ code, metadata: { status } }]);
  });

  it('maps transport rejection and never exposes a raw exception', async () => {
    const context = setup(new Error('RAW_EXCEPTION_PRIVATE_BODY'));
    await expect(context.provider.generate(input, 'key')).resolves.toEqual({ type: 'failure', code: 'network-failure' });
    expect(JSON.stringify(context.events)).not.toContain('RAW_EXCEPTION_PRIVATE_BODY');
    expect(context.events[0]?.code).toBe('network-failure');
  });

  it('maps a synchronous transport throw, clears its timer, and never exposes the canary', async () => {
    vi.useFakeTimers();
    const events: Array<{ code: SafeEventCode; metadata?: unknown }> = [];
    const transport = { request: vi.fn((): Promise<never> => { throw new Error('SYNC_RAW_EXCEPTION_PRIVATE_BODY'); }) };
    const provider = new OpenAiTagProvider({ record: (code, metadata) => events.push({ code, metadata }) }, transport);
    await expect(provider.generate(input, 'key')).resolves.toEqual({ type: 'failure', code: 'network-failure' });
    expect(vi.getTimerCount()).toBe(0);
    expect(JSON.stringify(events)).not.toContain('SYNC_RAW_EXCEPTION_PRIVATE_BODY');
    expect(events).toEqual([{ code: 'network-failure', metadata: {} }]);
  });

  it.each(['not json', JSON.stringify({ refusal: 'RAW' })])('rejects malformed/refused response without raw logging', async (text) => {
    const context = setup({ status: 200, text });
    await expect(context.provider.generate(input, 'key')).resolves.toEqual({ type: 'failure', code: 'invalid-output' });
    expect(JSON.stringify(context.events)).not.toContain(text.slice(0, 100));
  });

  it('enforces the response limit in UTF-8 bytes, not JavaScript character count', async () => {
    const text = envelope({ tags: ['home'] }, { padding: 'é'.repeat(Math.floor(MAX_PROVIDER_RESPONSE_BYTES / 2)) });
    expect(text.length).toBeLessThan(MAX_PROVIDER_RESPONSE_BYTES);
    const context = setup({ status: 200, text });
    await expect(context.provider.generate(input, 'key')).resolves.toEqual({ type: 'failure', code: 'invalid-output' });
  });

  it('logically times out once and discards a late transport settlement', async () => {
    vi.useFakeTimers();
    let resolve!: (value: { status: number; text: string }) => void;
    const transport = { request: vi.fn(() => new Promise<{ status: number; text: string }>((done) => { resolve = done; })) };
    const events: SafeEventCode[] = [];
    const provider = new OpenAiTagProvider({ record: (code) => events.push(code) }, transport as never);
    const pending = provider.generate(input, 'key');
    await vi.advanceTimersByTimeAsync(PROVIDER_TIMEOUT_MS);
    await expect(pending).resolves.toEqual({ type: 'failure', code: 'timeout' });
    resolve({ status: 200, text: envelope({ tags: ['home'] }) });
    await Promise.resolve();
    expect(transport.request).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['timeout']);
  });

  it('dispose resolves pending work as unloaded and clears timers without logging', async () => {
    vi.useFakeTimers();
    let resolve!: (value: { status: number; text: string }) => void;
    const transport = { request: vi.fn(() => new Promise<{ status: number; text: string }>((done) => { resolve = done; })) };
    const events: SafeEventCode[] = [];
    const provider = new OpenAiTagProvider({ record: (code) => events.push(code) }, transport as never);
    const pending = provider.generate(input, 'key');
    provider.dispose();
    await expect(pending).resolves.toEqual({ type: 'failure', code: 'unloaded' });
    expect(vi.getTimerCount()).toBe(0);
    resolve({ status: 200, text: envelope({ tags: ['home'] }) });
    await vi.runAllTimersAsync();
    expect(events).toEqual([]);
  });

  it('returns missing credential before transport', async () => {
    const context = setup({ status: 200, text: envelope({ tags: ['home'] }) });
    await expect(context.provider.generate(input, '')).resolves.toEqual({ type: 'failure', code: 'missing-credential' });
    expect(context.request).not.toHaveBeenCalled();
  });
});

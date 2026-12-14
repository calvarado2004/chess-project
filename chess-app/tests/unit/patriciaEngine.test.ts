import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PatriciaMainThreadEngine } from '../../src/lib/patriciaEngine';

interface FakeModule {
  _ua_init: ReturnType<typeof vi.fn>;
  ccall: ReturnType<typeof vi.fn>;
}

let module: FakeModule;
let factory: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  module = { _ua_init: vi.fn(), ccall: vi.fn() };
  factory = vi.fn(async (options: Record<string, unknown>) => {
    const print = options.print as (line: string) => void;
    print('id name Patricia 5.1');
    print('uciok');
    return module;
  });
  (window as unknown as { EngineFactory?: unknown }).EngineFactory = factory;
});

afterEach(() => {
  vi.useRealTimers();
  delete (window as unknown as { EngineFactory?: unknown }).EngineFactory;
  document.querySelectorAll('script[data-patricia-engine]').forEach((script) => script.remove());
});

describe('PatriciaMainThreadEngine', () => {
  it('initializes the factory and forwards engine output', async () => {
    const engine = new PatriciaMainThreadEngine();
    const messages: string[] = [];
    engine.onmessage = (event) => messages.push(event.data);
    engine.postMessage('uci');

    expect(messages).toEqual([]);
    await vi.runAllTimersAsync();

    expect(factory).toHaveBeenCalledWith(expect.objectContaining({
      mainScriptUrlOrBlob: '/engines/patricia/5.1-single-3/worker.js',
    }));
    expect(module._ua_init).toHaveBeenCalledTimes(1);
    expect(module.ccall).toHaveBeenCalledWith('ua_command', 'void', ['string'], ['uci']);
    expect(messages).toContain('uciok');
  });

  it('queues commands until the module is ready and preserves order', async () => {
    const engine = new PatriciaMainThreadEngine();
    engine.postMessage('uci');
    engine.postMessage('isready');

    await vi.runAllTimersAsync();

    expect(module.ccall.mock.calls.map((call) => (call[3] as string[])[0])).toEqual(['uci', 'isready']);
  });

  it('defers commands sent from inside a print callback', async () => {
    const engine = new PatriciaMainThreadEngine();
    engine.onmessage = (event) => {
      if (event.data === 'uciok') engine.postMessage('isready');
    };
    engine.postMessage('uci');
    await vi.runAllTimersAsync();

    expect(module.ccall.mock.calls.map((call) => (call[3] as string[])[0])).toEqual(['uci', 'isready']);
  });

  it('reports factory failures through the onerror callback', async () => {
    factory.mockRejectedValueOnce(new Error('wasm failed'));
    const engine = new PatriciaMainThreadEngine();
    const messages: string[] = [];
    const onerror = vi.fn();
    engine.onmessage = (event) => messages.push(event.data);
    engine.onerror = onerror;

    await vi.runAllTimersAsync();

    expect(onerror).toHaveBeenCalledTimes(1);
    expect(messages.some((message) => message.includes('wasm failed'))).toBe(true);
  });

  it('ignores commands after terminate', async () => {
    const engine = new PatriciaMainThreadEngine();
    await vi.runAllTimersAsync();
    const before = module.ccall.mock.calls.length;
    engine.terminate();
    engine.postMessage('isready');
    await vi.runAllTimersAsync();
    expect(module.ccall).toHaveBeenCalledTimes(before);
  });

  it('reports a missing factory', async () => {
    delete (window as unknown as { EngineFactory?: unknown }).EngineFactory;
    const engine = new PatriciaMainThreadEngine();
    const messages: string[] = [];
    const onerror = vi.fn();
    engine.onmessage = (event) => messages.push(event.data);
    engine.onerror = onerror;

    await vi.runAllTimersAsync();
    const script = document.querySelector<HTMLScriptElement>('script[data-patricia-engine]');
    expect(script).not.toBeNull();
    script?.dispatchEvent(new Event('error'));
    await vi.runAllTimersAsync();

    expect(onerror).toHaveBeenCalledTimes(1);
    expect(messages).toContain('ERR Patricia engine script failed');
  });
});

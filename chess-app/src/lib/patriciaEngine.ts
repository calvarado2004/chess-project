// Patricia on the main thread.
//
// The release WASM build spawns an Emscripten pthread worker. WKWebView
// refuses to run that nested worker when the engine itself is inside a Worker,
// so the search never reports bestmove. Running the factory on the document
// thread lets Safari create the pthread worker at the top level, where it is
// supported. Commands are synchronous but Patricia's search is short at the
// ladder's movetimes; the bridge keeps the same postMessage/onmessage shape as
// the Stockfish worker.

import { ENGINE_URLS } from '../engine';

type EngineMessageEvent = { data: string };
type EngineListener = (event: EngineMessageEvent) => void;
type ErrorListener = () => void;

interface EmscriptenModule {
  _ua_init: () => void;
  ccall: (name: string, type: string, argTypes: string[], args: string[]) => void;
}

const PATRICIA_ENGINE_URL = ENGINE_URLS.patricia.replace(/worker\.js$/, 'engine.js');
const PATRICIA_BASE = PATRICIA_ENGINE_URL.slice(0, PATRICIA_ENGINE_URL.lastIndexOf('/') + 1);

export class PatriciaMainThreadEngine {
  onmessage: EngineListener | null = null;
  onerror: ErrorListener | null = null;

  private module: EmscriptenModule | null = null;
  private queue: string[] = [];
  private disposed = false;

  constructor() {
    // Let callers attach onmessage/onerror before the factory starts emitting.
    window.setTimeout(() => this.load(), 0);
  }

  postMessage(command: string): void {
    if (this.disposed) return;
    if (!this.module) {
      this.queue.push(command);
      return;
    }
    // print/printErr callbacks run inside ua_command. Sending the next command
    // from that callback re-enters the engine and can deadlock its search
    // barrier, so each command gets its own task.
    window.setTimeout(() => this.send(command), 0);
  }

  terminate(): void {
    this.disposed = true;
    this.queue = [];
    this.module = null;
  }

  private emit(line: string): void {
    if (!this.disposed) this.onmessage?.({ data: String(line) });
  }

  private fail(line: string): void {
    if (this.disposed) return;
    this.emit(`ERR ${line}`);
    this.onerror?.();
  }

  private send(command: string): void {
    try {
      this.module?.ccall('ua_command', 'void', ['string'], [command]);
    } catch (err) {
      this.fail(err instanceof Error ? err.message : String(err));
    }
  }

  private startFactory(): void {
    const factory = (window as unknown as {
      EngineFactory?: (options: Record<string, unknown>) => Promise<EmscriptenModule>;
    }).EngineFactory;
    if (!factory) {
      this.fail('Patricia EngineFactory missing');
      return;
    }
    factory({
      locateFile: (file: string) => `${PATRICIA_BASE}${file}`,
      mainScriptUrlOrBlob: ENGINE_URLS.patricia,
      print: (line: string) => this.emit(line),
      printErr: (line: string) => this.emit(`ERR ${line}`),
    }).then((module) => {
      if (this.disposed) return;
      this.module = module;
      module._ua_init();
      for (const command of this.queue.splice(0)) {
        window.setTimeout(() => this.send(command), 0);
      }
    }).catch((err: unknown) => {
      this.fail(err instanceof Error ? err.message : String(err));
    });
  }

  private load(): void {
    const globalFactory = (window as unknown as { EngineFactory?: unknown }).EngineFactory;
    if (globalFactory) {
      this.startFactory();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>('script[data-patricia-engine]');
    if (existing) {
      existing.addEventListener('load', () => this.startFactory(), { once: true });
      existing.addEventListener('error', () => this.fail('Patricia engine script failed'), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = PATRICIA_ENGINE_URL;
    script.async = true;
    script.dataset.patriciaEngine = 'true';
    script.onload = () => this.startFactory();
    script.onerror = () => this.fail('Patricia engine script failed');
    document.head.appendChild(script);
  }
}

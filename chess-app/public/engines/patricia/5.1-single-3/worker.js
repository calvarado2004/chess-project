// Patricia 5.1 worker bridge.
//
// engine.js is an Emscripten factory that creates nested pthread workers with
// new Worker(sameScript, { name: "em-pthread" }). Safari/WKWebView can ignore
// the worker name, which leaves the nested worker in the normal (non-pthread)
// path and the search never reports bestmove. Tag the nested URL explicitly and
// let engine.js see a pthread-marked location before it initializes.

const patriciaPthread = globalThis.name === 'em-pthread' || self.location.search.includes('pthread=1');
if (patriciaPthread && globalThis.name !== 'em-pthread') {
  try { globalThis.name = 'em-pthread'; } catch { /* read-only in some engines */ }
}
if (patriciaPthread) globalThis.__patriciaPthread = true;

importScripts('./engine.js');

if (!globalThis.__patriciaPthread) {
  const NativeWorker = globalThis.Worker;
  globalThis.Worker = class PatriciaPthreadWorker extends NativeWorker {
    constructor(url, options) {
      let nextUrl = url;
      if (options && options.name === 'em-pthread') {
        const parsed = new URL(url, self.location.href);
        parsed.searchParams.set('pthread', '1');
        nextUrl = parsed.href;
      }
      super(nextUrl, options);
    }
  };

  let engine = null;
  const queue = [];

  function send(cmd) {
    try {
      engine.ccall('ua_command', 'void', ['string'], [cmd]);
    } catch (err) {
      postMessage('ERR ' + (err && err.message ? err.message : String(err)));
    }
  }

  onmessage = (event) => {
    const cmd = String(event.data);
    if (!engine) { queue.push(cmd); return; }
    send(cmd);
  };

  EngineFactory({
    locateFile: (file) => new URL(file, self.location.href).href,
    print: (line) => postMessage(String(line)),
    printErr: (line) => postMessage('ERR ' + String(line)),
  }).then((module) => {
    engine = module;
    postMessage('__module_ready__');
    try {
      module._ua_init();
      postMessage('__init_done__');
    } catch (err) {
      postMessage('ERR init ' + err);
    }
    for (const cmd of queue.splice(0)) send(cmd);
  }).catch((err) => postMessage('ERR factory ' + (err && err.message ? err.message : String(err))));
}

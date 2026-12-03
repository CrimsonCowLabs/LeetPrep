import { SANDBOX_CHANNEL } from './protocol'

// The document loaded (via srcdoc) into the sandboxed iframe. The iframe has an opaque origin, so
// the code can't reach the app's DOM, storage, cookies or IndexedDB. The code itself runs in a
// dedicated worker started by the iframe, so even a busy loop leaves the iframe's main thread (and
// so the page, if the browser keeps the iframe in the page's process) free to deliver messages and
// be torn down. If a worker can't be started it falls back to running on the iframe's own thread.
//
// The scripts below are plain ES5 strings rather than compiled functions so the bundler can't
// rewrite them into something that depends on the app's scope.

export const MAX_OUTPUT_LINES = 1000

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:"

// Runs `code` with a console that reports each call through `post`, then posts done or error.
const RUN_USER_CODE = `
function runUserCode(code, post) {
  function show(a) {
    if (typeof a === 'object') {
      try { return JSON.stringify(a, null, 2); } catch (e) { return String(a); }
    }
    return String(a);
  }
  // Stops posting one line past the cap (the relay turns that line into a truncation notice).
  var lines = 0;
  function line(level, text) {
    if (lines++ <= ${MAX_OUTPUT_LINES}) post({ type: 'console', level: level, text: text });
  }
  var join = Array.prototype.join;
  var sandboxConsole = {
    log: function () { line('log', Array.prototype.map.call(arguments, show).join(' ')); },
    info: function () { line('info', join.call(arguments, ' ')); },
    warn: function () { line('warn', join.call(arguments, ' ')); },
    error: function () { line('error', join.call(arguments, ' ')); }
  };
  try {
    new Function('console', code)(sandboxConsole);
    post({ type: 'done' });
  } catch (err) {
    var message;
    try { message = String((err && err.message) || err); } catch (e) { message = 'Unknown error'; }
    post({ type: 'error', message: message });
  }
}
`

const WORKER_SOURCE = `${RUN_USER_CODE}
var post = self.postMessage.bind(self);
self.onmessage = function (e) {
  self.onmessage = null;
  runUserCode(String(e.data), post);
};
post({ type: 'ready' });
`

// Embeds a value as a JS literal inside a <script> element: escaping "<" keeps "</script>" and
// "<!--" in user code from ending the element early.
function scriptLiteral(value: string) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

function frameScript(id: string, code: string) {
  return `(function () {
var ID = ${scriptLiteral(id)};
var CODE = ${scriptLiteral(code)};
var MAX = ${MAX_OUTPUT_LINES};
var lines = 0;
var finished = false;
function send(m) {
  m.channel = ${scriptLiteral(SANDBOX_CHANNEL)};
  m.id = ID;
  parent.postMessage(m, '*');
}
// Forwards a message from the user's code to the page, re-building it so only the protocol's
// string fields get through, and capping the output so a logging loop can't flood the page.
function relay(m) {
  if (finished || typeof m !== 'object' || m === null) return;
  if (m.type === 'console') {
    if (lines < MAX) send({ type: 'console', level: String(m.level), text: String(m.text) });
    else if (lines === MAX) send({ type: 'console', level: 'info', text: '\\u2026 output truncated after ' + MAX + ' lines' });
    lines++;
  } else if (m.type === 'done') {
    finished = true;
    send({ type: 'done' });
  } else if (m.type === 'error') {
    finished = true;
    send({ type: 'error', message: String(m.message) });
  }
}
${RUN_USER_CODE}
var started = false;
function runInline() {
  if (started) return;
  started = true;
  runUserCode(CODE, relay);
}
var worker;
try {
  worker = new Worker(URL.createObjectURL(new Blob([${scriptLiteral(WORKER_SOURCE)}], { type: 'text/javascript' })));
} catch (e) {
  runInline();
  return;
}
worker.onmessage = function (e) {
  if (!started && e.data && e.data.type === 'ready') {
    started = true;
    worker.postMessage(CODE);
  } else if (started) {
    relay(e.data);
  }
};
worker.onerror = function (e) {
  e.preventDefault();
  if (!started) runInline();
  else relay({ type: 'error', message: e.message || 'Script error' });
};
})();`
}

/** The HTML for a sandbox iframe that runs `code` once and reports back to its parent tagged with `id`. */
export function buildSandboxDocument(id: string, code: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"></head><body><script>${frameScript(id, code)}</script></body></html>`
}

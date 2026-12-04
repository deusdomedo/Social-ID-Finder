// Background (service worker no Chrome/Brave, event page no Firefox).
// Só serve para fazer requisições cross-origin que o content script não pode fazer por CORS.

const api = globalThis.browser ?? globalThis.chrome;

const ALLOWED = [
  /^https:\/\/api\.github\.com\/users\/[^/?#]+$/,
  /^https:\/\/www\.reddit\.com\/user\/[^/?#]+\/about\.json(\?.*)?$/,
  /^https:\/\/public\.api\.bsky\.app\/xrpc\/com\.atproto\.identity\.resolveHandle\?/
];

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'fetchJson') return;

  if (typeof msg.url !== 'string' || !ALLOWED.some((re) => re.test(msg.url))) {
    sendResponse({ ok: false, error: 'url não permitida' });
    return;
  }

  fetch(msg.url, { credentials: 'omit', headers: { Accept: 'application/json' } })
    .then(async (res) => {
      let data = null;
      try {
        data = await res.json();
      } catch (_) {}
      sendResponse({ ok: res.ok, status: res.status, data });
    })
    .catch((err) => sendResponse({ ok: false, error: String(err) }));

  return true; // resposta assíncrona
});

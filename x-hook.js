// Roda no mundo "MAIN" da página do X (document_start).
//
// O X entrega o ID numérico de 3 formas, e este hook captura todas:
//  1) HTML inicial: <script> inline com  restId:"..." + screenName:"..."  — esses scripts se
//     autoremovem (document.currentScript.remove()), então observamos o DOM desde o início.
//  2) Estado do roteador em window.$R.tsr (mesmos dados, em objeto).
//  3) Respostas GraphQL via fetch/XMLHttpRequest ao navegar entre perfis (rest_id + screen_name).
//
// Tudo é gravado num atributo do <html>, que o content.js lê quando quiser.

(() => {
  if (window.__osintIdHooked) return;
  window.__osintIdHooked = true;

  const URL_RE = /UserBy|UserResultBy|user_result_by|UserTweets|UserMedia|Followers|Following|users\/show|users\/lookup/i;
  const ATTR = 'data-osint-x-ids';
  const MAX_ENTRIES = 800;

  const found = Object.create(null);
  let count = 0;

  const mark = () => {
    if (document.documentElement) document.documentElement.setAttribute('data-osint-x-hook', '1');
  };
  mark();
  document.addEventListener('readystatechange', mark);

  function publish(screenName, restId) {
    if (typeof screenName !== 'string' || !/^\d{1,20}$/.test(String(restId))) return;
    const key = screenName.toLowerCase();
    if (found[key] === restId) return;
    if (!(key in found)) {
      if (count >= MAX_ENTRIES) return;
      count++;
    }
    found[key] = String(restId);

    const root = document.documentElement;
    if (root) root.setAttribute(ATTR, JSON.stringify(found));

    window.postMessage(
      { __osintIdFinder: true, screenName: key, restId: String(restId) },
      window.location.origin
    );
  }

  /* ---------- objetos JSON / estado do roteador ---------- */
  function scan(node, depth, counter) {
    if (!node || typeof node !== 'object' || depth > 16 || counter.n++ > 30000) return;

    // GraphQL: { rest_id, core: { screen_name } }  ou  { rest_id, legacy: { screen_name } }
    if (typeof node.rest_id === 'string') {
      const name =
        (node.core && node.core.screen_name) ||
        (node.legacy && node.legacy.screen_name);
      if (typeof name === 'string' && name) publish(name, node.rest_id);
    }

    // estado do roteador do X: { restId, screenName }
    if (typeof node.restId === 'string' && typeof node.screenName === 'string') {
      publish(node.screenName, node.restId);
    }

    // REST v1.1: { id_str, screen_name }
    if (typeof node.id_str === 'string' && typeof node.screen_name === 'string') {
      publish(node.screen_name, node.id_str);
    }

    for (const value of Object.values(node)) scan(value, depth + 1, counter);
  }

  const handleJson = (json) => {
    try {
      scan(json, 0, { n: 0 });
    } catch (_) {}
  };

  /* ---------- texto de <script> inline ---------- */
  function extractFromText(text) {
    let m;
    const A = /restId:"(\d{1,20})"[^{}]{0,300}?screenName:"([A-Za-z0-9_]{1,30})"/g;
    while ((m = A.exec(text))) publish(m[2], m[1]);

    const B = /screenName:"([A-Za-z0-9_]{1,30})"[^{}]{0,300}?restId:"(\d{1,20})"/g;
    while ((m = B.exec(text))) publish(m[1], m[2]);

    // JSON escapado dentro do stream: "screen_name":"x"},"id":"<base64 de User:ID>"
    const C = /screen_name\\*"\s*:\s*\\*"([A-Za-z0-9_]{1,30})\\*"\s*\}\s*,\s*\\*"id\\*"\s*:\s*\\*"(VXNlcjo[A-Za-z0-9+\/=]{8,40})/g;
    while ((m = C.exec(text))) {
      try {
        const d = atob(m[2]).match(/^User:(\d{1,20})$/);
        if (d) publish(m[1], d[1]);
      } catch (_) {}
    }
  }

  function inspectScript(el) {
    try {
      const t = el.textContent;
      if (!t || t.length < 40) return;
      if (t.indexOf('restId') === -1 && t.indexOf('VXNlcjo') === -1) return;
      extractFromText(t);
    } catch (_) {}
  }

  // O texto do <script> continua acessível pelo nó mesmo depois de ele se remover do DOM.
  try {
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.target && r.target.nodeName === 'SCRIPT') inspectScript(r.target);
        for (const n of r.addedNodes) {
          if (n.nodeName === 'SCRIPT') inspectScript(n);
        }
      }
    });
    observer.observe(document, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 60000);
  } catch (_) {}

  // Leitura direta do estado do roteador (caso ainda exista).
  let probes = 0;
  const probe = setInterval(() => {
    try {
      const router = window.$R && window.$R.tsr && window.$R.tsr[0];
      if (router && router.matches) scan(router.matches, 0, { n: 0 });
    } catch (_) {}
    if (++probes > 60) clearInterval(probe);
  }, 100);

  /* ---------- fetch ---------- */
  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = function (...args) {
      const promise = originalFetch.apply(this, args);
      try {
        const req = args[0];
        const url = typeof req === 'string' ? req : (req && req.url) || String(req);
        if (URL_RE.test(url)) {
          promise
            .then((res) => res.clone().json())
            .then(handleJson)
            .catch(() => {});
        }
      } catch (_) {}
      return promise;
    };
  }

  /* ---------- XMLHttpRequest ---------- */
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      if (URL_RE.test(String(url))) {
        this.addEventListener('load', () => {
          try {
            let data = null;
            if (this.responseType === '' || this.responseType === 'text') {
              data = JSON.parse(this.responseText);
            } else if (this.responseType === 'json') {
              data = this.response;
            }
            if (data) handleJson(data);
          } catch (_) {}
        });
      }
    } catch (_) {}
    return originalOpen.apply(this, arguments);
  };
})();

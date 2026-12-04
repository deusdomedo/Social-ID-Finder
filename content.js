(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const BADGE_ID = 'osint-id-badge';
  const FLOAT_AFTER_MS = 3500; // se não achar o ponto de encaixe, mostra o card flutuante

  /* ------------------------------------------------------------------ *
   * Utilidades
   * ------------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const lc = (s) => String(s ?? '').toLowerCase();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const segments = () => location.pathname.split('/').filter(Boolean);
  const safeDecode = (s) => {
    try {
      return decodeURIComponent(s);
    } catch (_) {
      return s;
    }
  };

  // Procura o primeiro elemento (curto) cujo texto contém o username.
  function findByText(selector, username, maxLen = 120) {
    const needle = lc(username);
    for (const el of document.querySelectorAll(selector)) {
      const t = lc(el.textContent);
      if (t.length <= maxLen && t.includes(needle)) return el;
    }
    return null;
  }

  // fetch cross-origin via background (com fallback para fetch direto)
  async function fetchJson(url) {
    try {
      const res = await api.runtime.sendMessage({ type: 'fetchJson', url });
      if (res && res.ok && res.data) return res.data;
    } catch (_) {}
    try {
      const r = await fetch(url, { credentials: 'omit' });
      if (r.ok) return await r.json();
    } catch (_) {}
    return null;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  /* ------------------------------------------------------------------ *
   * Instagram
   * ------------------------------------------------------------------ */
  const IG_RESERVED = new Set([
    'explore', 'reels', 'reel', 'direct', 'accounts', 'p', 'stories', 'tv', 'about',
    'legal', 'developer', 'privacy', 'web', 'challenge', 'emails', 'nametag',
    'session', 'oauth', 'directory', 'topics', 'locations'
  ]);

  function igFromPage() {
    const meta = $('meta[property="al:ios:url"]');
    const m1 = meta && (meta.getAttribute('content') || '').match(/user\?id=(\d+)/);
    if (m1) return m1[1];

    for (const s of document.scripts) {
      const t = s.textContent;
      if (!t || !t.includes('profilePage_')) continue;
      const m2 = t.match(/profilePage_(\d+)/);
      if (m2) return m2[1];
      const m3 = t.match(/"id":"(\d+)"/);
      if (m3) return m3[1];
    }
    return null;
  }

  async function igFromApi(username) {
    try {
      const r = await fetch(
        `/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
        { credentials: 'include', headers: { 'x-ig-app-id': '936619743392459' } }
      );
      if (!r.ok) return null;
      const j = await r.json();
      return (j && j.data && j.data.user && j.data.user.id) || null;
    } catch (_) {
      return null;
    }
  }

  /* ------------------------------------------------------------------ *
   * X / Twitter  (IDs chegam do x-hook.js via postMessage)
   * ------------------------------------------------------------------ */
  const X_RESERVED = new Set([
    'home', 'explore', 'notifications', 'messages', 'i', 'settings', 'search', 'compose',
    'login', 'logout', 'signup', 'tos', 'privacy', 'about', 'jobs', 'hashtag', 'intent',
    'share', 'account', 'lists', 'bookmarks', 'communities', 'premium', 'following',
    'followers', 'topics', 'download', 'who_to_follow', 'flow'
  ]);
  const X_TABS = new Set(['with_replies', 'highlights', 'media', 'likes', 'articles', 'subscriptions', 'reposts', 'about']);
  const xIds = new Map();

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__osintIdFinder !== true) return;
    const { screenName, restId } = e.data;
    if (typeof screenName === 'string' && /^\d{1,20}$/.test(restId)) {
      xIds.set(lc(screenName), restId);
    }
  });

  // O x-hook.js (mundo MAIN) grava os IDs num atributo do <html>; ler daqui evita
  // perder respostas que chegaram antes deste script carregar.
  function xFromAttr(key) {
    try {
      const raw = document.documentElement.getAttribute('data-osint-x-ids');
      if (!raw) return null;
      const id = JSON.parse(raw)[key];
      return /^\d{1,20}$/.test(String(id || '')) ? String(id) : null;
    } catch (_) {
      return null;
    }
  }

  // Extrai pares (@handle -> ID) do código-fonte do X (mesma lógica do x-hook.js).
  function xExtractFromText(text) {
    const out = new Map();
    let m;
    const A = /restId:"(\d{1,20})"[^{}]{0,300}?screenName:"([A-Za-z0-9_]{1,30})"/g;
    while ((m = A.exec(text))) out.set(lc(m[2]), m[1]);

    const B = /screenName:"([A-Za-z0-9_]{1,30})"[^{}]{0,300}?restId:"(\d{1,20})"/g;
    while ((m = B.exec(text))) out.set(lc(m[1]), m[2]);

    const C = /screen_name\\*"\s*:\s*\\*"([A-Za-z0-9_]{1,30})\\*"\s*\}\s*,\s*\\*"id\\*"\s*:\s*\\*"(VXNlcjo[A-Za-z0-9+\/=]{8,40})/g;
    while ((m = C.exec(text))) {
      try {
        const d = atob(m[2]).match(/^User:(\d{1,20})$/);
        if (d) out.set(lc(m[1]), d[1]);
      } catch (_) {}
    }
    return out;
  }

  // Equivale a "Ctrl+U" no perfil: baixa o HTML do próprio perfil e lê o restId embutido.
  // Funciona mesmo quando o hook perdeu o momento em que o dado chegou.
  let xHtmlState = 'não tentado';
  async function xFromHtml(user) {
    try {
      const r = await fetch(`${location.origin}/${encodeURIComponent(user)}`, {
        credentials: 'include',
        headers: { Accept: 'text/html' }
      });
      if (!r.ok) {
        xHtmlState = `HTTP ${r.status}`;
        return null;
      }
      const id = xExtractFromText(await r.text()).get(lc(user)) || null;
      xHtmlState = id ? 'ok' : 'baixou, mas sem ID';
      return id;
    } catch (e) {
      xHtmlState = 'erro de rede';
      return null;
    }
  }

  // Raiz onde fica o perfil (coluna principal), sem pegar menu lateral nem "quem seguir".
  function xRoot() {
    return $('[data-testid="primaryColumn"]') || $('main') || $('[role="main"]') || document.body;
  }

  const X_SKIP = 'article, [role="dialog"], [data-testid="UserCell"], [data-testid="sidebarColumn"], header, nav';

  // 1) Botão Seguir do cabeçalho: data-testid="<ID>-follow" / "<ID>-unfollow"
  function xFromFollowButton() {
    const root = xRoot();
    if (!root) return null;
    for (const el of root.querySelectorAll('[data-testid$="-follow"], [data-testid$="-unfollow"]')) {
      const m = (el.getAttribute('data-testid') || '').match(/^(\d{1,20})-(?:un)?follow$/);
      if (m && !el.closest(X_SKIP)) return m[1];
    }
    return null;
  }

  // 2) URL do banner: pbs.twimg.com/profile_banners/<ID>/... (só perfis com banner)
  function xFromBanner() {
    const root = xRoot();
    if (!root) return null;
    for (const img of root.querySelectorAll('img[src*="profile_banners/"]')) {
      const m1 = img.src.match(/profile_banners\/(\d+)\//);
      if (m1 && !img.closest(X_SKIP)) return m1[1];
    }
    for (const el of root.querySelectorAll('[style*="profile_banners"]')) {
      const m2 = (el.getAttribute('style') || '').match(/profile_banners\/(\d+)\//);
      if (m2 && !el.closest(X_SKIP)) return m2[1];
    }
    return null;
  }

  // 3) JSON-LD do perfil (data-testid="UserProfileSchema-test"): mainEntity.identifier
  function xNormHandle(s) {
    return lc(s)
      .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '')
      .replace(/^@/, '')
      .split(/[/?#]/)[0];
  }

  function xFromLdJson(key, allowWeak) {
    let weak = null;
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const j = JSON.parse(s.textContent);
        const ent = j && (j.mainEntity || j.author);
        const id = ent && String(ent.identifier || '');
        if (!/^\d{1,20}$/.test(id)) continue;
        const names = [ent.additionalName, ent.url, ent.name, ent.alternateName].map(xNormHandle);
        if (names.includes(key)) return id;
        weak = weak || id;
      } catch (_) {}
    }
    return allowWeak ? weak : null;
  }

  // Diagnóstico mostrado no tooltip quando falha (ajuda a achar o que mudou no X).
  function xDiag(key) {
    let entries = 0;
    try {
      entries = Object.keys(JSON.parse(document.documentElement.getAttribute('data-osint-x-ids') || '{}')).length;
    } catch (_) {}
    return [
      `hook: ${document.documentElement.getAttribute('data-osint-x-hook') ? 'ativo' : 'AUSENTE'}`,
      `respostas capturadas: ${entries}`,
      `neste perfil: ${xFromAttr(key) ? 'sim' : 'não'}`,
      `HTML do perfil: ${xHtmlState}`,
      `ld+json: ${xFromLdJson(key, true) ? 'sim' : 'não'}`,
      `botão seguir: ${xFromFollowButton() ? 'sim' : 'não'}`,
      `banner: ${xFromBanner() ? 'sim' : 'não'}`
    ].join('\n');
  }

  // Localiza o cabeçalho do perfil e devolve onde encaixar o card.
  function xHeaderAnchor(user) {
    const needle = '@' + lc(user);
    const root = xRoot();
    if (!root) return null;

    // caminho conhecido
    for (const el of root.querySelectorAll('[data-testid="UserName"]')) {
      if (lc(el.textContent).includes(needle) && !el.closest(X_SKIP)) return { el, mode: 'after' };
    }

    // genérico: elemento-folha cujo texto é exatamente "@handle", fora de tweets/popups
    let leaf = null;
    for (const el of root.querySelectorAll('span, div')) {
      if (el.childElementCount) continue;
      if (lc(el.textContent).trim() !== needle) continue;
      if (el.closest(X_SKIP)) continue;
      leaf = el;
      break;
    }
    if (!leaf) return null;

    // sobe até o maior bloco que ainda é só "nome + @handle" (antes de bio/contadores)
    const STOP = '[data-testid="UserDescription"], [data-testid="UserProfileHeader_Items"], ' +
      '[data-testid="UserJoinDate"], a[href$="/following"], a[href$="/followers"], a[href$="/verified_followers"]';
    let el = leaf;
    for (let i = 0; i < 8 && el.parentElement && el.parentElement !== root; i++) {
      if (el.parentElement.querySelector(STOP)) break;
      el = el.parentElement;
    }
    return { el, mode: 'after' };
  }

  /* ------------------------------------------------------------------ *
   * TikTok
   * ------------------------------------------------------------------ */
  function tiktokExtract(jsonText, key) {
    try {
      const j = JSON.parse(jsonText);
      const u = j && j.__DEFAULT_SCOPE__ && j.__DEFAULT_SCOPE__['webapp.user-detail']
        && j.__DEFAULT_SCOPE__['webapp.user-detail'].userInfo
        && j.__DEFAULT_SCOPE__['webapp.user-detail'].userInfo.user;
      if (u && u.id && lc(u.uniqueId) === key) return String(u.id);

      const users = j && j.UserModule && j.UserModule.users;
      if (users) {
        for (const v of Object.values(users)) {
          if (v && v.id && lc(v.uniqueId) === key) return String(v.id);
        }
      }
    } catch (_) {}
    return null;
  }

  /* ------------------------------------------------------------------ *
   * GitHub
   * ------------------------------------------------------------------ */
  const GH_RESERVED = new Set([
    'settings', 'orgs', 'organizations', 'marketplace', 'explore', 'topics', 'trending',
    'collections', 'events', 'sponsors', 'notifications', 'pulls', 'issues', 'codespaces',
    'new', 'login', 'logout', 'join', 'signup', 'features', 'pricing', 'about', 'contact',
    'security', 'site', 'apps', 'search', 'stars', 'watching', 'discussions', 'readme',
    'account', 'enterprise', 'customer-stories', 'solutions', 'resources', 'copilot',
    'models', 'users', 'dashboard', 'session', 'sessions', 'password_reset', 'import',
    'team', 'teams'
  ]);

  /* ------------------------------------------------------------------ *
   * Steam
   * ------------------------------------------------------------------ */
  const STEAM_BASE = 76561197960265728n;

  function steamResult(id64) {
    const acct = BigInt(id64) - STEAM_BASE;
    return {
      id: id64,
      tip: `SteamID3: [U:1:${acct}]\nSteamID2: STEAM_0:${acct % 2n}:${acct / 2n}`
    };
  }

  /* ------------------------------------------------------------------ *
   * Registro de plataformas
   *   getUsername() -> string | null   (null = não é página de perfil)
   *   anchor(user)  -> { el, mode: 'append' | 'after' } | null
   *   resolve(user) -> Promise<{ id, tip? } | null>
   * ------------------------------------------------------------------ */
  const PLATFORMS = [
    {
      key: 'instagram',
      hosts: /(^|\.)instagram\.com$/,
      layout: 'inline',
      getUsername() {
        const [first, second] = segments();
        if (!first || IG_RESERVED.has(lc(first))) return null;
        if (second && !['reels', 'tagged', 'saved', 'guides', 'channel'].includes(lc(second))) return null;
        return safeDecode(first);
      },
      anchor() {
        const el = $('header h2, header section h2, header h1');
        return el ? { el, mode: 'append' } : null;
      },
      async resolve(user, ctx) {
        // Dados embutidos só valem se a página foi carregada direto neste perfil
        // (em navegação SPA eles ainda são do perfil anterior).
        if (ctx.isInitial(user)) {
          const id = igFromPage();
          if (id) return { id };
        }
        const id = await igFromApi(user);
        return id ? { id: String(id) } : null;
      }
    },

    {
      key: 'x',
      hosts: /^(x|twitter)\.com$|^www\.(x|twitter)\.com$/,
      layout: 'block',
      getUsername() {
        const [first, second] = segments();
        if (!first || X_RESERVED.has(lc(first))) return null;
        if (second && !X_TABS.has(lc(second))) return null;
        if (!/^\w{1,15}$/.test(first)) return null;
        return first;
      },
      anchor(user) {
        return xHeaderAnchor(user);
      },
      async resolve(user, ctx) {
        const key = lc(user);
        const quick = () => xIds.get(key) || xFromAttr(key) || xFromLdJson(key, false);

        // 1) dados já capturados pelo hook (instantâneo quando funciona)
        for (let i = 0; i < 12; i++) {
          const id = quick();
          if (id) return { id };
          await sleep(125);
        }

        // 2) código-fonte do perfil (não depende do hook)
        const fromHtml = await xFromHtml(user);
        if (fromHtml) return { id: fromHtml, tip: 'obtido pelo código-fonte do perfil' };

        // 3) espera mais o hook + fontes do DOM (botão Seguir, JSON-LD fraco, banner)
        for (let i = 0; i < 80; i++) {
          const id = quick();
          if (id) return { id };

          if (i % 8 === 4 && (ctx.isInitial(user) || xHeaderAnchor(user))) {
            const fromBtn = xFromFollowButton();
            if (fromBtn) return { id: fromBtn, tip: 'obtido pelo botão Seguir do perfil' };

            const weak = ctx.isInitial(user) ? xFromLdJson(key, true) : null;
            if (weak) return { id: weak, tip: 'obtido pelo JSON-LD da página' };

            const fromBanner = xFromBanner();
            if (fromBanner) return { id: fromBanner, tip: 'obtido pela URL do banner do perfil' };
          }
          await sleep(125);
        }

        const diag = xDiag(key);
        console.warn('[Social ID Finder] X: ID não encontrado para @' + user + '\n' + diag);
        return { diag };
      }
    },

    {
      key: 'tiktok',
      hosts: /(^|\.)tiktok\.com$/,
      layout: 'block',
      getUsername() {
        const [first, second] = segments();
        if (!first || !first.startsWith('@') || second) return null;
        const u = safeDecode(first.slice(1));
        return u || null;
      },
      anchor() {
        const el = $('[data-e2e="user-subtitle"]') || $('[data-e2e="user-title"]');
        return el ? { el, mode: 'after' } : null;
      },
      async resolve(user) {
        const key = lc(user);
        for (const id of ['__UNIVERSAL_DATA_FOR_REHYDRATION__', 'SIGI_STATE']) {
          const el = document.getElementById(id);
          if (el) {
            const found = tiktokExtract(el.textContent, key);
            if (found) return { id: found };
          }
        }
        try {
          const r = await fetch(`${location.origin}/@${encodeURIComponent(user)}`, { credentials: 'omit' });
          const html = await r.text();
          const m = html.match(/<script id="(?:__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE)"[^>]*>([\s\S]*?)<\/script>/);
          if (m) {
            const found = tiktokExtract(m[1], key);
            if (found) return { id: found };
          }
        } catch (_) {}
        return null;
      }
    },

    {
      key: 'bluesky',
      hosts: /^bsky\.app$/,
      layout: 'block',
      getUsername() {
        const [first, handle, extra] = segments();
        if (first !== 'profile' || !handle || extra) return null;
        return safeDecode(handle);
      },
      anchor(user) {
        const name = $('[data-testid="profileHeaderDisplayName"]');
        if (!name) return null;
        const needle = '@' + lc(user);
        let el = name;
        for (let i = 0; i < 3 && el.parentElement; i++) {
          el = el.parentElement;
          const t = lc(el.textContent);
          if (t.length < 250 && t.includes(needle)) return { el, mode: 'append' };
        }
        return { el: name, mode: 'after' };
      },
      async resolve(user) {
        if (lc(user).startsWith('did:')) return { id: user };
        const j = await fetchJson(
          `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(user)}`
        );
        return j && j.did ? { id: j.did } : null;
      }
    },

    {
      key: 'reddit',
      hosts: /(^|\.)reddit\.com$/,
      layout: 'block',
      getUsername() {
        const m = location.pathname.match(/^\/(?:user|u)\/([^/]+)/i);
        return m ? safeDecode(m[1]) : null;
      },
      anchor(user) {
        const el = findByText('.titlebox h1, h1, h2', user, 80);
        return el ? { el, mode: 'after' } : null;
      },
      async resolve(user) {
        const j = await fetchJson(
          `https://www.reddit.com/user/${encodeURIComponent(user)}/about.json?raw_json=1`
        );
        const id = j && j.data && j.data.id;
        if (!id) return null;
        return {
          id: `t2_${id}`,
          tip: `base36: ${id}\ndecimal: ${parseInt(id, 36)}`
        };
      }
    },

    {
      key: 'github',
      hosts: /^github\.com$/,
      layout: 'block',
      getUsername() {
        const [first, second] = segments();
        if (!first || second || GH_RESERVED.has(lc(first))) return null;
        return first;
      },
      anchor() {
        const el = $('.vcard-names-container') || $('.vcard-names');
        return el ? { el, mode: 'append' } : null;
      },
      async resolve(user) {
        const key = lc(user);
        for (const img of document.querySelectorAll('img.avatar-user, img.avatar')) {
          if (lc(img.alt) === '@' + key) {
            const m = (img.src || '').match(/avatars\.githubusercontent\.com\/u\/(\d+)/);
            if (m) return { id: m[1] };
          }
        }
        const j = await fetchJson(`https://api.github.com/users/${encodeURIComponent(user)}`);
        return j && j.id ? { id: String(j.id) } : null;
      }
    },

    {
      key: 'steam',
      hosts: /^steamcommunity\.com$/,
      layout: 'block',
      getUsername() {
        const [type, value] = segments();
        if ((type === 'id' || type === 'profiles') && value) return safeDecode(value);
        return null;
      },
      anchor() {
        const el = $('.actual_persona_name');
        return el ? { el, mode: 'after' } : null;
      },
      async resolve(user) {
        if (/^\d{17}$/.test(user)) return steamResult(user);

        for (const s of document.scripts) {
          const t = s.textContent;
          if (!t || !t.includes('g_rgProfileData')) continue;
          const m = t.match(/g_rgProfileData\s*=\s*\{[^}]*?"steamid"\s*:\s*"(\d{17})"/);
          if (m) return steamResult(m[1]);
        }

        try {
          const r = await fetch(`/id/${encodeURIComponent(user)}/?xml=1`, { credentials: 'omit' });
          const m = (await r.text()).match(/<steamID64>(\d{17})<\/steamID64>/);
          if (m) return steamResult(m[1]);
        } catch (_) {}
        return null;
      }
    }
  ];

  const platform = PLATFORMS.find((p) => p.hosts.test(location.hostname));
  if (!platform) return;

  /* ------------------------------------------------------------------ *
   * Resolução com cache
   * ------------------------------------------------------------------ */
  const ctx = {
    initialUser: lc(platform.getUsername() || ''),
    isInitial(u) {
      return !!this.initialUser && this.initialUser === lc(u);
    }
  };

  const cache = new Map();

  function lookup(user) {
    const key = lc(user);
    if (!cache.has(key)) {
      const p = Promise.resolve()
        .then(() => platform.resolve(user, ctx))
        .catch(() => null);
      cache.set(key, p);
      p.then((res) => {
        if (!res || !res.id) setTimeout(() => cache.delete(key), 15000);
      });
    }
    return cache.get(key);
  }

  /* ------------------------------------------------------------------ *
   * Card (badge)
   * ------------------------------------------------------------------ */
  function setLoading(badge) {
    badge.dataset.state = 'loading';
    badge.textContent = 'ID: buscando...';
    badge.title = '';
  }

  function applyResult(badge, res) {
    if (res && res.id) {
      badge.dataset.state = 'ok';
      badge.dataset.copy = res.id;
      badge.textContent = `ID: ${res.id}`;
      badge.title = ['Clique para copiar', res.tip].filter(Boolean).join('\n');
    } else {
      badge.dataset.state = 'error';
      badge.textContent = 'ID: não encontrado';
      badge.title = ['Clique para tentar novamente', res && res.diag].filter(Boolean).join('\n\n');
    }
  }

  function fill(badge, user) {
    setLoading(badge);
    lookup(user).then((res) => applyResult(badge, res));
  }

  function createBadge(user, floating) {
    const badge = document.createElement('span');
    badge.id = BADGE_ID;
    badge.className = 'osint-id-badge osint-id-badge--' + platform.layout;
    if (floating) badge.classList.add('osint-id-badge--floating');
    badge.dataset.platform = platform.key;
    badge.dataset.user = lc(user);
    badge.dataset.floating = floating ? '1' : '0';
    badge.setAttribute('role', 'button');
    badge.tabIndex = 0;

    const activate = async (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (badge.dataset.state === 'error') {
        cache.delete(lc(user));
        fill(badge, user);
        return;
      }
      if (badge.dataset.state !== 'ok') return;

      const previous = badge.textContent;
      const ok = await copyText(badge.dataset.copy);
      badge.classList.add(ok ? 'is-copied' : 'is-failed');
      badge.textContent = ok ? 'copiado ✓' : 'falha ao copiar';
      setTimeout(() => {
        badge.classList.remove('is-copied', 'is-failed');
        badge.textContent = previous;
      }, 1200);
    };

    badge.addEventListener('click', activate);
    badge.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') activate(e);
    });
    return badge;
  }

  function place(badge, anchor) {
    if (!anchor) {
      document.body.appendChild(badge);
    } else if (anchor.mode === 'after') {
      anchor.el.insertAdjacentElement('afterend', badge);
    } else {
      anchor.el.appendChild(badge);
    }
  }

  /* ------------------------------------------------------------------ *
   * Loop principal (SPA-friendly)
   * ------------------------------------------------------------------ */
  let pendingKey = '';
  let pendingSince = 0;

  function tick() {
    const user = platform.getUsername();
    let badge = document.getElementById(BADGE_ID);

    if (!user) {
      if (badge) badge.remove();
      pendingKey = '';
      return;
    }

    const key = lc(user);
    if (badge && badge.dataset.user !== key) {
      badge.remove();
      badge = null;
    }

    const anchor = platform.anchor(user);

    // Estava flutuando mas o ponto de encaixe apareceu: move para o lugar certo.
    if (badge && badge.dataset.floating === '1' && anchor) {
      badge.remove();
      badge = null;
    }

    if (badge) return;

    if (pendingKey !== key) {
      pendingKey = key;
      pendingSince = Date.now();
    }

    if (!anchor && Date.now() - pendingSince < FLOAT_AFTER_MS) return;

    badge = createBadge(user, !anchor);
    place(badge, anchor);
    fill(badge, user);
    if (anchor) pendingSince = Date.now();
  }

  let timer = 0;
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      try {
        tick();
      } catch (_) {}
    }, 200);
  };

  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true
  });
  setInterval(schedule, 2000);
  tick();
})();

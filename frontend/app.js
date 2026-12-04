import { makeBook } from '/vendor/foliate-js/view.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const state = {
  libraryBooks: [],
  libraryFilter: 'ALL',
  libraryQuery: '',
  catalogMode: 'search',
  catalogBooks: [],
  preferredLanguages: [],
  readerPrefs: { theme: 'cozy-dark', fontSize: 18, flow: 'paginated' },
  currentBook: null,
  foliateView: null,
};

const READER_THEMES = {
  'cozy-dark': {
    bg: '#141414',
    fg: '#eae6dd',
    link: '#ff7854',
  },
  'warm-sepia': {
    bg: '#f4ecd8',
    fg: '#2b241c',
    link: '#c84b24',
  },
  'crisp-light': {
    bg: '#ffffff',
    fg: '#161616',
    link: '#d93814',
  },
};

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  return res.json();
}

function toast(msg, ms = 3200) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), ms);
}

function formatBytes(bytes) {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let val = Number(bytes);
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function switchView(name) {
  document.body.classList.toggle('in-reader', name === 'reader');
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'library') loadLibrary();
  if (name === 'setup') loadInstallerStatus();
}

/* -------------------- Status & Auth -------------------- */
async function refreshStatus() {
  const dot = $('#status-dot');
  const label = $('#status-label');
  try {
    const z = await api('/api/zlib/status');
    if (!z.installed) {
      dot.className = 'dot offline';
      label.textContent = 'ZLIB NOT INSTALLED';
      $('#catalog-auth-banner').classList.remove('hidden');
      return;
    }
    const prof = await api('/api/zlib/profile');
    if (prof.ok && prof.data) {
      dot.className = 'dot online';
      const d = prof.data;
      const left = d.downloads_left ?? d.downloadsLeft ?? d.daily_remaining ?? '';
      const email = d.email || d.name || 'CONNECTED';
      label.textContent = left !== '' ? `${email} (${left} left)` : String(email).toUpperCase();
      $('#catalog-auth-banner').classList.add('hidden');
    } else {
      dot.className = 'dot offline';
      label.textContent = 'SIGN IN';
      $('#catalog-auth-banner').classList.remove('hidden');
    }
  } catch {
    dot.className = 'dot offline';
    label.textContent = 'OFFLINE';
  }
}

/* -------------------- Library -------------------- */
async function loadLibrary() {
  const res = await api('/api/library');
  if (!res.ok) return;
  state.libraryBooks = res.books || [];
  $('#library-path-label').textContent = `Library: ${res.library_dir}`;
  renderLibrary();
}

function getCoverCacheKey(bookId) {
  return `fazelib_cover_v1_${bookId}`;
}

async function loadLibraryCover(book, imgEl, fallbackEl) {
  const key = getCoverCacheKey(book.id);
  const cached = localStorage.getItem(key);
  if (cached) {
    if (cached !== 'NONE') {
      imgEl.src = cached;
      imgEl.classList.remove('hidden');
      fallbackEl.classList.add('hidden');
    }
    return;
  }
  try {
    const resp = await fetch(book.url);
    if (!resp.ok) return;
    const blob = await resp.blob();
    const file = new File([blob], book.filename, { type: blob.type || 'application/octet-stream' });
    const parsed = await makeBook(file);
    const coverBlob = await parsed.getCover?.();
    parsed.destroy?.();
    if (!coverBlob) {
      localStorage.setItem(key, 'NONE');
      return;
    }
    const objUrl = URL.createObjectURL(coverBlob);
    const tmpImg = new Image();
    tmpImg.onload = () => {
      const maxW = 240;
      const scale = Math.min(1, maxW / (tmpImg.width || maxW));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(tmpImg.width * scale));
      canvas.height = Math.max(1, Math.round(tmpImg.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(tmpImg, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(objUrl);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      try {
        localStorage.setItem(key, dataUrl);
      } catch {}
      imgEl.src = dataUrl;
      imgEl.classList.remove('hidden');
      fallbackEl.classList.add('hidden');
    };
    tmpImg.onerror = () => URL.revokeObjectURL(objUrl);
    tmpImg.src = objUrl;
  } catch {
    // Keep stylized fallback
  }
}

function renderLibrary() {
  const grid = $('#library-grid');
  const q = state.libraryQuery.trim().toLowerCase();
  const filtered = state.libraryBooks.filter((b) => {
    if (q && !b.name.toLowerCase().includes(q) && !b.ext.toLowerCase().includes(q)) return false;
    if (state.libraryFilter === 'ALL') return true;
    if (state.libraryFilter === 'MOBI') return b.ext === 'MOBI' || b.ext === 'AZW3' || b.ext === 'AZW';
    if (state.libraryFilter === 'READING') return (b.progress || 0) > 0;
    return b.ext === state.libraryFilter;
  });

  $('#library-count-label').textContent = `${filtered.length} book${filtered.length === 1 ? '' : 's'}`;

  if (!filtered.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>YOUR SHELF IS EMPTY</h3>
        <p>Search and download books in the <strong>Catalog</strong>, or click <strong>+ IMPORT BOOKS</strong> to add local EPUB/PDF/MOBI files.</p>
      </div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((b) => {
      const pct = Math.round((b.progress || 0) * 100);
      return `
        <article class="book-card clickable" data-card-read-id="${escapeHtml(b.id)}">
          <div>
            <div class="book-cover-wrap">
              <img class="book-cover hidden" data-lib-cover-id="${escapeHtml(b.id)}" alt="${escapeHtml(b.name)}" />
              <div class="book-cover-fallback" data-lib-fallback-id="${escapeHtml(b.id)}">${escapeHtml(b.name)}</div>
            </div>
            <div class="book-badge-row">
              <span class="format-badge">${escapeHtml(b.ext)}</span>
              <span class="book-size">${formatBytes(b.size)}</span>
            </div>
            <h3 class="book-title" title="${escapeHtml(b.name)}">${escapeHtml(b.name)}</h3>
            <p class="book-meta">${pct > 0 ? `${pct}% read` : 'Unread'}</p>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
          <div class="book-actions">
            <button class="cta-btn" data-read-id="${escapeHtml(b.id)}">READ NOW</button>
            <button class="ghost-btn" data-del-id="${escapeHtml(b.id)}" title="Delete file">&times;</button>
          </div>
        </article>`;
    })
    .join('');

  filtered.forEach((b) => {
    const imgEl = grid.querySelector(`[data-lib-cover-id="${CSS.escape(b.id)}"]`);
    const fbEl = grid.querySelector(`[data-lib-fallback-id="${CSS.escape(b.id)}"]`);
    if (imgEl && fbEl) loadLibraryCover(b, imgEl, fbEl);
  });

  grid.querySelectorAll('[data-card-read-id]').forEach((card) => {
    card.addEventListener('click', () => {
      const book = state.libraryBooks.find((x) => x.id === card.dataset.cardReadId);
      if (book) openBookInReader(book);
    });
  });

  grid.querySelectorAll('[data-del-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.delId;
      if (!confirm(`Delete "${id}" from your library folder?`)) return;
      const r = await api('/api/library/delete', { method: 'POST', body: JSON.stringify({ id }) });
      if (r.ok) {
        localStorage.removeItem(getCoverCacheKey(id));
        toast('Book deleted');
        loadLibrary();
      }
    });
  });
}

/* -------------------- Catalog (Z-Library) -------------------- */
function extractBooksList(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.books)) return data.books;
  if (Array.isArray(data.results)) return data.results;
  if (Array.isArray(data.items)) return data.items;
  return [];
}

function getSelectedLanguages() {
  const custom = $('#filter-lang').value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set([...state.preferredLanguages, ...custom]));
}

function renderPreferredLanguages() {
  const active = new Set(state.preferredLanguages.map((l) => l.toLowerCase()));
  $$('#preferred-lang-pills .lang-pill').forEach((btn) => {
    const lang = (btn.dataset.lang || '').toLowerCase();
    if (!lang) {
      btn.classList.toggle('active', active.size === 0);
    } else {
      btn.classList.toggle('active', active.has(lang));
    }
  });
}

async function savePreferredLanguages() {
  await api('/api/state/languages', {
    method: 'POST',
    body: JSON.stringify({ languages: state.preferredLanguages }),
  });
}

async function runCatalogSearch() {
  const q = $('#catalog-search-input').value.trim();
  if (!q) {
    toast('Enter a title, author, or ISBN to search');
    return;
  }
  const grid = $('#catalog-grid');
  grid.innerHTML = '<div class="empty-state">Searching Z-Library &amp; Anna\'s Archive...</div>';

  const params = new URLSearchParams({
    q,
    ext: $('#filter-ext').value,
    language: getSelectedLanguages().join(','),
    order: $('#filter-order').value,
    from_year: $('#filter-from-year').value.trim(),
    to_year: $('#filter-to-year').value.trim(),
    exact: String($('#filter-exact').checked),
  });

  const res = await api(`/api/catalog/search?${params.toString()}`);
  handleCatalogResponse(res);
}

async function runCatalogBrowse(category) {
  const grid = $('#catalog-grid');
  grid.innerHTML = `<div class="empty-state">Loading ${escapeHtml(category)}...</div>`;
  const res = await api(`/api/zlib/browse?category=${encodeURIComponent(category)}`);
  handleCatalogResponse(res);
}

function renderCatalogBooks() {
  const grid = $('#catalog-grid');
  let list = state.catalogBooks || [];
  if (state.catalogMode === 'only-zlib') {
    list = list.filter((b) => (b.source || 'zlib') === 'zlib');
  } else if (state.catalogMode === 'only-anna') {
    list = list.filter((b) => b.source === 'anna');
  }

  if (!list.length) {
    grid.innerHTML = '<div class="empty-state">No books found for this query/filter.</div>';
    return;
  }

  grid.innerHTML = list
    .map((b, idx) => {
      const source = b.source || 'zlib';
      const isAnna = source === 'anna';
      const sourceLabel = isAnna ? "ANNA'S ARCHIVE" : 'Z-LIBRARY';
      const title = b.title || b.name || 'Untitled';
      const rawAuthors = b.author || b.authors || 'Unknown author';
      const author = Array.isArray(rawAuthors) ? rawAuthors.join(', ') : String(rawAuthors);
      const ext = (b.extension || b.format || b.ext || 'BOOK').toUpperCase();
      const size = b.filesizeString || b.filesize || b.size || '';
      const year = b.year ? `${b.year}` : '';
      const lang = b.language ? `${b.language}` : '';
      const meta = [year, lang].filter(Boolean).join(' · ');
      let cover = b.cover || b.cover_url || b.imageUrl || '';
      if (cover.includes('cover-not-exists')) cover = '';
      if (cover.startsWith('/') && b.url) {
        try {
          cover = new URL(cover, b.url).toString();
        } catch {}
      }
      const coverHtml = cover
        ? `<div class="book-cover-wrap">
             <img class="book-cover" src="${escapeHtml(cover)}" alt="${escapeHtml(title)}" loading="lazy" referrerpolicy="no-referrer"
               onerror="this.style.display='none';this.nextElementSibling.classList.remove('hidden');" />
             <div class="book-cover-fallback hidden">${escapeHtml(title)}</div>
           </div>`
        : `<div class="book-cover-wrap"><div class="book-cover-fallback">${escapeHtml(title)}</div></div>`;

      const origIdx = state.catalogBooks.indexOf(b);
      const dlLabel = isAnna ? 'DOWNLOAD (ANNA)' : 'DOWNLOAD (Z-LIB)';

      return `
        <article class="book-card">
          <div>
            ${coverHtml}
            <div class="book-badge-row">
              <span class="format-badge">${escapeHtml(ext)}</span>
              <span class="source-badge ${isAnna ? 'anna' : 'zlib'}">${sourceLabel}</span>
            </div>
            <h3 class="book-title" title="${escapeHtml(title)}">${escapeHtml(title)}</h3>
            <p class="book-author">${escapeHtml(author)}</p>
            <p class="book-meta">${escapeHtml([meta, typeof size === 'number' ? formatBytes(size) : size].filter(Boolean).join(' · '))}</p>
          </div>
          <div class="book-actions">
            <button class="cta-btn" data-dl-idx="${origIdx}">${dlLabel}</button>
            ${isAnna ? '' : `<button class="ghost-btn" data-kindle-idx="${origIdx}" title="Download & Send to Kindle">KINDLE</button>`}
          </div>
        </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-dl-idx]').forEach((btn) => {
    btn.addEventListener('click', () => downloadCatalogBook(Number(btn.dataset.dlIdx), false, btn));
  });
  grid.querySelectorAll('[data-kindle-idx]').forEach((btn) => {
    btn.addEventListener('click', () => downloadCatalogBook(Number(btn.dataset.kindleIdx), true, btn));
  });
}

function handleCatalogResponse(res) {
  const grid = $('#catalog-grid');
  if (!res.ok) {
    const errs = [res.zlib?.error, res.anna?.error, res.stderr, res.stdout].filter(Boolean).join(' | ');
    grid.innerHTML = `<div class="empty-state"><strong>Error:</strong> ${escapeHtml(errs || 'Failed to query libraries')}</div>`;
    return;
  }
  const list = extractBooksList(res.books ? res : res.data);
  state.catalogBooks = list;
  renderCatalogBooks();
}

const knownJobStates = new Map();
let jobsPollTimer = null;

async function pollDownloadJobs() {
  const res = await api('/api/downloads/jobs');
  if (!res.ok) return;
  const jobs = res.jobs || [];
  const bar = $('#download-jobs-bar');

  let hasActive = false;
  for (const j of jobs) {
    const prev = knownJobStates.get(j.id);
    if (j.status === 'downloading') hasActive = true;
    if (prev === 'downloading' && j.status !== 'downloading') {
      toast(j.message, 5500);
      if (j.status === 'done') {
        loadLibrary();
      }
    }
    knownJobStates.set(j.id, j.status);
  }

  const visible = jobs.slice(-4).reverse();
  if (!visible.length) {
    bar.classList.add('hidden');
  } else {
    bar.classList.remove('hidden');
    bar.innerHTML = visible
      .map((j) => {
        const icon =
          j.status === 'downloading'
            ? '<span class="spinner"></span>'
            : j.status === 'done'
            ? '<span style="color:#38c172;font-weight:700;">&#10003;</span>'
            : '<span style="color:#ff4d4f;font-weight:700;">!</span>';
        return `<div class="job-pill ${escapeHtml(j.status)}">${icon}<span>${escapeHtml(j.message)}</span></div>`;
      })
      .join('');
  }

  if (!hasActive && jobsPollTimer) {
    clearInterval(jobsPollTimer);
    jobsPollTimer = null;
  }
}

function startJobsPolling() {
  pollDownloadJobs();
  if (!jobsPollTimer) {
    jobsPollTimer = setInterval(pollDownloadJobs, 2000);
  }
}

async function downloadCatalogBook(idx, sendToKindle, btn) {
  const b = state.catalogBooks[idx];
  if (!b) {
    toast('Missing book data');
    return;
  }
  const source = b.source || 'zlib';
  const title = b.title || b.name || 'book';

  if (source === 'anna') {
    const md5 = b.md5 || b.id || b.url;
    if (!md5) {
      toast("Missing Anna's Archive MD5/URL");
      return;
    }
    const format = b.format || b.extension || b.ext || '';
    toast(`Downloading "${title}" from Anna's Archive — it will be ready in a while...`, 4500);
    const res = await api('/api/anna/download', {
      method: 'POST',
      body: JSON.stringify({ id: String(md5), title, format: String(format) }),
    });
    if (!res.ok) {
      toast(`Anna's Archive error: ${res.stderr || 'Failed to queue'}`, 5000);
      return;
    }
    startJobsPolling();
    return;
  }

  if (!b.id) {
    toast('Missing Z-Library book ID');
    return;
  }
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'SAVING FROM Z-LIB...';

  const res = await api('/api/zlib/download', {
    method: 'POST',
    body: JSON.stringify({ id: String(b.id), send_to_kindle: sendToKindle }),
  });

  btn.disabled = false;
  btn.textContent = orig;

  if (!res.ok) {
    toast(`Z-Library download failed: ${res.stderr || res.stdout || 'Unknown error'}`, 5000);
    return;
  }

  toast(`Saved "${title}" from Z-Library to your Library!`);
  await loadLibrary();
  refreshStatus();
}

/* -------------------- Terminal -------------------- */
async function runTerminal(cmd) {
  const out = $('#terminal-output');
  out.textContent = `$ ${cmd}\nRunning...\n`;
  const res = await api('/api/zlib/terminal', {
    method: 'POST',
    body: JSON.stringify({ command: cmd }),
  });
  const text = [res.stdout, res.stderr].filter(Boolean).join('\n');
  out.textContent = `$ ${cmd}\n\n${text || `(exit code ${res.code})`}`;
  refreshStatus();
}

/* -------------------- Streamlined Reader (foliate-js) -------------------- */
function getReaderStyles() {
  const t = READER_THEMES[state.readerPrefs.theme] || READER_THEMES['cozy-dark'];
  const fs = state.readerPrefs.fontSize || 18;
  return `
    html, body {
      background: ${t.bg} !important;
      color: ${t.fg} !important;
      font-size: ${fs}px !important;
      line-height: 1.65 !important;
      font-family: Georgia, "Times New Roman", serif !important;
    }
    a:link, a:visited { color: ${t.link} !important; }
    p, li, blockquote { line-height: 1.65 !important; }
  `;
}

function applyReaderTheme() {
  const stage = $('.reader-stage');
  stage.className = `reader-stage theme-${state.readerPrefs.theme}`;
  if (state.foliateView?.renderer) {
    state.foliateView.renderer.setStyles?.(getReaderStyles());
    state.foliateView.renderer.setAttribute('flow', state.readerPrefs.flow);
  }
}

async function saveReaderPrefs() {
  await api('/api/state/reader', {
    method: 'POST',
    body: JSON.stringify(state.readerPrefs),
  });
}

async function openBookInReader(book) {
  state.currentBook = book;
  switchView('reader');
  $('#reader-empty').classList.add('hidden');
  const mount = $('#reader-mount');
  mount.classList.remove('hidden');

  if (state.foliateView) {
    try {
      state.foliateView.close?.();
    } catch {}
    state.foliateView = null;
  }
  mount.innerHTML = '';

  $('#reader-book-title').textContent = book.name;
  $('#reader-theme-select').value = state.readerPrefs.theme;
  $('#btn-reader-flow').textContent = state.readerPrefs.flow.toUpperCase();
  $('#reader-progress').value = String(book.progress || 0);
  $('#reader-progress-label').textContent = `${Math.round((book.progress || 0) * 100)}%`;

  try {
    const view = document.createElement('foliate-view');
    mount.appendChild(view);
    state.foliateView = view;

    const resp = await fetch(book.url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} loading book`);
    const blob = await resp.blob();
    const file = new File([blob], book.filename, { type: blob.type || 'application/octet-stream' });

    await view.open(file);
    applyReaderTheme();

    // Handle per-section load so theme styles & arrow keys work inside the book iframe
    view.addEventListener('load', ({ detail }) => {
      applyReaderTheme();
      const doc = detail?.doc;
      if (doc) {
        doc.querySelectorAll('svg[preserveAspectRatio="none"]').forEach((svg) => {
          svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        });
        doc.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowLeft') view.goLeft?.();
          if (e.key === 'ArrowRight') view.goRight?.();
        });
      }
    });

    // Populate TOC
    const tocList = $('#reader-toc-list');
    tocList.innerHTML = '';
    const toc = view.book?.toc || [];
    const appendToc = (items, depth = 0) => {
      for (const item of items) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.style.paddingLeft = `${8 + depth * 14}px`;
        btn.textContent = item.label || 'Section';
        btn.addEventListener('click', () => {
          view.goTo(item.href);
          $('#reader-toc-drawer').classList.add('hidden');
        });
        li.appendChild(btn);
        tocList.appendChild(li);
        if (item.subitems?.length) appendToc(item.subitems, depth + 1);
      }
    };
    appendToc(toc);

    view.addEventListener('relocate', (e) => {
      const detail = e.detail || {};
      const frac = Number(detail.fraction || 0);
      $('#reader-progress').value = String(frac);
      $('#reader-progress-label').textContent = `${Math.round(frac * 100)}%`;
      api('/api/state/progress', {
        method: 'POST',
        body: JSON.stringify({
          id: book.id,
          cfi: detail.cfi || '',
          fraction: frac,
          title: book.name,
        }),
      });
    });

    await view.init({ lastLocation: book.cfi || undefined, showTextStart: true });
    applyReaderTheme();
  } catch (err) {
    console.error('Reader open error:', err);
    toast(`Could not open book: ${err.message || err}`, 5000);
  }
}

/* -------------------- Setup & Installer -------------------- */
function applyPlatformCopy(os) {
  const desc = $('#setup-installer-desc');
  const cliDesc = $('#setup-cli-desc');
  const cliCmds = $('#setup-cli-commands');
  const termPreset = $('#terminal-install-preset');

  if (os === 'linux') {
    if (desc) {
      desc.innerHTML =
        'Installs <code>fazelib</code> to <code>~/.local/bin</code>, installs <code>heartleo/zlib</code> &amp; <code>anna</code> CLIs to <code>~/.local/bin</code>, and creates an XDG application launcher (<code>~/.local/share/applications/fazelib.desktop</code>).';
    }
    if (cliDesc) {
      cliDesc.innerHTML =
        'Fazelib wraps the official <code>heartleo/zlib</code> and <code>meurz/annas-archive-cli</code> CLIs. You can install or update them anytime in a Linux shell:';
    }
    if (cliCmds) {
      cliCmds.textContent = [
        'curl -fsSL https://raw.githubusercontent.com/heartleo/zlib/main/install.sh | ZLIB_INSTALL_DIR="$HOME/.local/bin" sh',
        'curl -fsSL https://github.com/meurz/annas-archive-cli/releases/download/v0.2.0rc5/install.sh | ANNA_VERSION=v0.2.0rc5 sh',
        'zlib doctor',
        'zlib login --domain https://z-lib.gd',
      ].join('\n');
    }
    if (termPreset) {
      termPreset.dataset.cmd = 'install-zlib';
      termPreset.textContent = 'install zlib CLI (Linux)';
    }
  } else if (os === 'macos') {
    if (desc) {
      desc.innerHTML =
        'Links <code>Fazelib.app</code> to your Desktop and ensures <code>heartleo/zlib</code> (via Homebrew) and <code>anna</code> CLIs are installed.';
    }
    if (cliDesc) {
      cliDesc.innerHTML =
        'Fazelib wraps the official <code>heartleo/zlib</code> and <code>meurz/annas-archive-cli</code> CLIs. You can install or update them anytime via Terminal:';
    }
    if (cliCmds) {
      cliCmds.textContent = [
        'brew install heartleo/tap/zlib-cli',
        'curl -fsSL https://github.com/meurz/annas-archive-cli/releases/download/v0.2.0rc5/install.sh | ANNA_VERSION=v0.2.0rc5 sh',
        'zlib doctor',
        'zlib login --domain https://z-lib.gd',
      ].join('\n');
    }
    if (termPreset) {
      termPreset.dataset.cmd = 'brew install heartleo/tap/zlib-cli';
      termPreset.textContent = 'brew install zlib-cli';
    }
  } else {
    if (desc) {
      desc.innerHTML =
        'Installs <code>Fazelib.exe</code> to <code>%LOCALAPPDATA%\\Fazelib</code>, ensures <code>heartleo.zlib</code> is installed via <code>winget</code>, and creates a Desktop &amp; Start Menu shortcut.';
    }
    if (cliDesc) {
      cliDesc.innerHTML =
        'Fazelib wraps the official <code>heartleo/zlib</code> CLI. You can install or update it anytime via PowerShell or the Terminal tab:';
    }
    if (cliCmds) {
      cliCmds.textContent = [
        'winget install --id heartleo.zlib --exact',
        'zlib doctor',
        'zlib login --domain https://z-lib.gd',
      ].join('\n');
    }
    if (termPreset) {
      termPreset.dataset.cmd = 'winget install --id heartleo.zlib --exact';
      termPreset.textContent = 'winget install heartleo.zlib';
    }
  }
}

async function loadInstallerStatus() {
  const [inst, z, a] = await Promise.all([
    api('/api/installer/status'),
    api('/api/zlib/status'),
    api('/api/anna/status'),
  ]);
  const i = inst.installer || {};
  applyPlatformCopy(i.os || 'unknown');
  $('#installer-status-box').textContent = [
    `OS: ${i.os || 'unknown'}`,
    `App Executable: ${i.current_executable || ''}`,
    `Installed Copy: ${i.installed_exe_exists ? 'Yes' : 'Not yet'} (${i.install_dir || ''})`,
    `Desktop Launcher: ${i.desktop_shortcut_exists ? 'Created' : 'Not yet'} (${i.desktop_shortcut_path || ''})`,
    `zlib CLI: ${z.installed ? `${z.version} (${z.path})` : 'Not installed'}`,
    `anna CLI: ${a.installed ? `${a.version} (${a.path})` : 'Not installed'}`,
  ].join('\n');
}

async function runInstaller(installZlib = true, createShortcut = true) {
  const log = $('#installer-log');
  log.classList.remove('hidden');
  log.textContent = 'Running installation steps...\n';
  const res = await api('/api/installer/run', {
    method: 'POST',
    body: JSON.stringify({ install_zlib: installZlib, create_shortcut: createShortcut }),
  });
  log.textContent = (res.steps || [])
    .map((s) => `[${s.ok ? 'OK' : 'ERR'}] ${s.step}: ${s.detail}`)
    .join('\n');
  toast(res.ok ? 'Installation & shortcut complete!' : 'Completed with warnings (see log)');
  loadInstallerStatus();
  refreshStatus();
}

/* -------------------- Login / Doctor Modal -------------------- */
function openLoginModal() {
  $('#login-modal').classList.remove('hidden');
}

function closeLoginModal() {
  $('#login-modal').classList.add('hidden');
}

async function runDoctorInModal() {
  const box = $('#doctor-domains');
  box.innerHTML = '<span style="font-size:12px;color:#9a968e">Checking working Z-Library mirrors...</span>';
  const res = await api('/api/zlib/doctor', { method: 'POST', body: JSON.stringify({}) });
  box.innerHTML = '';
  const items = Array.isArray(res.data) ? res.data : res.data?.domains || [];
  if (!items.length) {
    box.innerHTML = `<span style="font-size:12px;color:#ff471a">${escapeHtml(res.stderr || res.stdout || 'No working domains found')}</span>`;
    return;
  }
  for (const item of items) {
    const url = typeof item === 'string' ? item : item.url || item.domain || item.Domain;
    if (!url) continue;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'domain-pill';
    pill.textContent = url;
    pill.addEventListener('click', () => {
      $('#login-domain').value = url;
      toast(`Selected ${url}`);
    });
    box.appendChild(pill);
  }
}

/* -------------------- Init & Events -------------------- */
async function init() {
  // Load saved state
  const st = await api('/api/state');
  if (st.ok && st.state?.reader) {
    state.readerPrefs = { ...state.readerPrefs, ...st.state.reader };
  }
  if (st.ok && Array.isArray(st.state?.preferred_languages)) {
    state.preferredLanguages = st.state.preferred_languages;
  }
  renderPreferredLanguages();

  // Preferred language pills
  $$('#preferred-lang-pills .lang-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lang = (btn.dataset.lang || '').toLowerCase();
      if (!lang) {
        state.preferredLanguages = [];
      } else {
        const idx = state.preferredLanguages.findIndex((l) => l.toLowerCase() === lang);
        if (idx >= 0) {
          state.preferredLanguages.splice(idx, 1);
        } else {
          state.preferredLanguages.push(lang);
        }
      }
      renderPreferredLanguages();
      savePreferredLanguages();
      if (state.catalogMode === 'search' && $('#catalog-search-input').value.trim()) {
        runCatalogSearch();
      }
    });
  });

  // Navigation
  $$('[data-view]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
  $$('[data-nav]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.nav)));

  // Topbar actions
  $('#btn-account-status').addEventListener('click', openLoginModal);
  $('#btn-open-folder').addEventListener('click', () => api('/api/library/open-folder', { method: 'POST', body: '{}' }));
  $('#btn-quick-install').addEventListener('click', () => {
    switchView('setup');
    runInstaller(true, true);
  });

  // Library drag & drop upload
  const libView = $('#view-library');
  const dropZone = $('#library-dropzone');
  libView.addEventListener('dragenter', (e) => {
    e.preventDefault();
    libView.classList.add('drag-over');
    dropZone.classList.remove('hidden');
  });
  libView.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  libView.addEventListener('dragleave', (e) => {
    if (e.relatedTarget && libView.contains(e.relatedTarget)) return;
    libView.classList.remove('drag-over');
    dropZone.classList.add('hidden');
  });
  libView.addEventListener('drop', async (e) => {
    e.preventDefault();
    libView.classList.remove('drag-over');
    dropZone.classList.add('hidden');
    const files = Array.from(e.dataTransfer?.files || []);
    if (!files.length) return;
    let added = 0;
    for (const f of files) {
      try {
        const res = await fetch(`/api/library/upload?filename=${encodeURIComponent(f.name)}`, {
          method: 'POST',
          body: await f.arrayBuffer(),
        });
        const data = await res.json();
        if (data.ok) added++;
      } catch {}
    }
    if (added > 0) {
      toast(`Added ${added} book${added === 1 ? '' : 's'} to your Library!`);
      loadLibrary();
    } else {
      toast('No supported e-books found in dropped files (.epub, .pdf, .mobi, .azw3, .fb2, .cbz)');
    }
  });
  $('#library-search').addEventListener('input', (e) => {
    state.libraryQuery = e.target.value;
    renderLibrary();
  });
  $('#library-tabs').querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('#library-tabs').querySelectorAll('.tab-btn').forEach((x) => x.classList.remove('active'));
      btn.classList.add('active');
      state.libraryFilter = btn.dataset.ext;
      renderLibrary();
    });
  });
  $('#btn-import-books').addEventListener('click', async () => {
    const r = await api('/api/library/import', { method: 'POST', body: '{}' });
    if (r.imported?.length) {
      toast(`Imported ${r.imported.length} book(s)`);
      loadLibrary();
    }
  });
  $('#btn-change-dir').addEventListener('click', async () => {
    const r = await api('/api/library/choose-dir', { method: 'POST', body: '{}' });
    if (r.ok) loadLibrary();
  });

  // Catalog events
  $('#catalog-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runCatalogSearch();
  });
  $('#btn-toggle-filters').addEventListener('click', () => {
    $('#catalog-filters').classList.toggle('hidden');
  });
  const autoSearchOnFilter = () => {
    if ($('#catalog-search-input').value.trim()) {
      state.catalogMode = 'search';
      $('#catalog-tabs').querySelectorAll('.tab-btn').forEach((x) => {
        x.classList.toggle('active', x.dataset.mode === 'search');
      });
      runCatalogSearch();
    }
  };
  ['#filter-ext', '#filter-order', '#filter-from-year', '#filter-to-year', '#filter-exact', '#filter-lang'].forEach((sel) => {
    $(sel).addEventListener('change', autoSearchOnFilter);
  });
  $('#catalog-tabs').querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('#catalog-tabs').querySelectorAll('.tab-btn').forEach((x) => x.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.dataset.mode;
      state.catalogMode = mode;
      if (mode === 'only-zlib' || mode === 'only-anna') {
        if (state.catalogBooks.length) {
          renderCatalogBooks();
        } else if ($('#catalog-search-input').value.trim()) {
          runCatalogSearch();
        }
      } else if (mode === 'search') {
        if (state.catalogBooks.length) {
          renderCatalogBooks();
        } else if ($('#catalog-search-input').value.trim()) {
          runCatalogSearch();
        }
      } else {
        runCatalogBrowse(mode);
      }
    });
  });
  $('#btn-banner-doctor').addEventListener('click', () => {
    openLoginModal();
    runDoctorInModal();
  });
  $('#btn-banner-login').addEventListener('click', openLoginModal);

  // Terminal events
  $('#terminal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runTerminal($('#terminal-cmd').value);
  });
  $$('.preset-btn').forEach((b) => {
    b.addEventListener('click', () => {
      $('#terminal-cmd').value = b.dataset.cmd;
      runTerminal(b.dataset.cmd);
    });
  });

  // Reader events
  $('#btn-reader-back').addEventListener('click', () => switchView('library'));
  $('#btn-reader-toc').addEventListener('click', () => $('#reader-toc-drawer').classList.toggle('hidden'));
  $('#btn-prev-page').addEventListener('click', () => state.foliateView?.goLeft?.());
  $('#btn-next-page').addEventListener('click', () => state.foliateView?.goRight?.());
  $('#reader-progress').addEventListener('change', (e) => {
    state.foliateView?.goToFraction?.(Number(e.target.value));
  });
  $('#btn-font-dec').addEventListener('click', () => {
    state.readerPrefs.fontSize = Math.max(12, (state.readerPrefs.fontSize || 18) - 2);
    applyReaderTheme();
    saveReaderPrefs();
  });
  $('#btn-font-inc').addEventListener('click', () => {
    state.readerPrefs.fontSize = Math.min(34, (state.readerPrefs.fontSize || 18) + 2);
    applyReaderTheme();
    saveReaderPrefs();
  });
  $('#reader-theme-select').addEventListener('change', (e) => {
    state.readerPrefs.theme = e.target.value;
    applyReaderTheme();
    saveReaderPrefs();
  });
  $('#btn-reader-flow').addEventListener('click', () => {
    state.readerPrefs.flow = state.readerPrefs.flow === 'paginated' ? 'scrolled' : 'paginated';
    $('#btn-reader-flow').textContent = state.readerPrefs.flow.toUpperCase();
    applyReaderTheme();
    saveReaderPrefs();
  });
  document.addEventListener('keydown', (e) => {
    if (!$('#view-reader').classList.contains('active') || !state.foliateView) return;
    if (e.key === 'ArrowLeft') state.foliateView.goLeft?.();
    if (e.key === 'ArrowRight') state.foliateView.goRight?.();
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (!$('#view-reader').classList.contains('active') || !state.foliateView?.renderer) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const r = state.foliateView?.renderer;
      if (!r) return;
      const cols = window.innerWidth < 900 ? '1' : '2';
      if (r.getAttribute('max-column-count') !== cols) {
        r.setAttribute('max-column-count', cols);
      }
    }, 150);
  });

  // Setup & Modal events
  $('#btn-run-installer').addEventListener('click', () => runInstaller(true, true));
  $('#btn-install-zlib-only').addEventListener('click', () => runInstaller(true, false));
  $('#btn-open-login-modal').addEventListener('click', openLoginModal);
  $('#btn-close-modal').addEventListener('click', closeLoginModal);
  $('#btn-modal-doctor').addEventListener('click', runDoctorInModal);
  $('#btn-modal-login').addEventListener('click', async () => {
    $('#login-status').textContent = 'Signing in...';
    const res = await api('/api/zlib/login', {
      method: 'POST',
      body: JSON.stringify({
        domain: $('#login-domain').value,
        email: $('#login-email').value,
        password: $('#login-password').value,
        cookies: $('#login-cookies').value,
      }),
    });
    if (res.ok) {
      $('#login-status').textContent = 'Signed in!';
      closeLoginModal();
      refreshStatus();
      toast('Signed in to Z-Library');
    } else {
      $('#login-status').textContent = res.stderr || res.stdout || 'Login failed';
    }
  });
  $('#btn-modal-logout').addEventListener('click', async () => {
    await api('/api/zlib/logout', { method: 'POST', body: '{}' });
    $('#login-status').textContent = 'Logged out';
    refreshStatus();
  });

  await Promise.all([loadLibrary(), refreshStatus(), loadInstallerStatus()]);
}

init();

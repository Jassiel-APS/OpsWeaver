'use strict';

const folderInput = document.getElementById('folder');
const list = document.getElementById('list');
const bar = document.getElementById('bar');
const progressText = document.getElementById('progressText');
const countInfo = document.getElementById('countInfo');
const rootName = document.getElementById('rootName');
const extsInput = document.getElementById('exts');
const excludeInput = document.getElementById('exclude');
const maxSizeInput = document.getElementById('maxSize');
const themeSelect = document.getElementById('themeSelect');
const themeLink = document.getElementById('hljsTheme');

const reloadBtn = document.getElementById('reload');
const searchInput = document.getElementById('search');
const expandAllBtn = document.getElementById('expandAll');
const collapseAllBtn = document.getElementById('collapseAll');
const exportBtn = document.getElementById('exportBtn');

// Resumen
const makeSummaryBtn = document.getElementById('makeSummary');
const copySummaryBtn = document.getElementById('copySummary');
const downloadSummaryBtn = document.getElementById('downloadSummary');
const summaryTextEl = document.getElementById('summaryText');

// Navegador flotante
const goPrev = document.getElementById('goPrev');
const goNext = document.getElementById('goNext');
const goFirst = document.getElementById('goFirst');
const goLast = document.getElementById('goLast');

let currentFiles = []; // { path, name, size, ext, text, lang, mtime, truncated }
let rawFileList = null;
let rootFolderName = '';
let currentIndex = 0;

const THEME_URL = (name) =>
  `https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/styles/${name}.min.css`;

themeSelect.addEventListener('change', () => {
  themeLink.href = THEME_URL(themeSelect.value);
});

function parseList(str) {
  return str.split(',').map(s => s.trim()).filter(Boolean);
}
function parseExts(str) {
  return parseList(str).map(s => s.startsWith('.') ? s.toLowerCase() : '.' + s.toLowerCase());
}
function getLangByExt(ext) {
  switch (ext) {
    case '.js': case '.jsx': return 'javascript';
    case '.ts': case '.tsx': return 'typescript';
    case '.json': return 'json';
    case '.css': return 'css';
    case '.html': case '.htm': case '.xml': return 'xml';
    case '.md': return 'markdown';
    case '.java': return 'java';
    case '.kt': return 'kotlin';
    case '.properties': return 'properties';
    case '.yml': case '.yaml': return 'yaml';
    case '.txt': default: return 'plaintext';
  }
}
function escapeHTML(s='') {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function formatBytes(bytes) {
  if (!isFinite(bytes)) return '∞';
  if (bytes === 0) return '0 B';
  const k = 1024, sizes = ['B','KB','MB','GB','TB'];
  const i = Math.floor(Math.log(bytes)/Math.log(k));
  return parseFloat((bytes/Math.pow(k,i)).toFixed(2)) + ' ' + sizes[i];
}
function updateProgress(done, total) {
  const pct = total ? Math.round((done/total)*100) : 0;
  bar.style.width = pct + '%';
  if (progressText) progressText.textContent = total ? `Leyendo ${done}/${total} (${pct}%)…` : '';
}
function detectRoot(files) {
  const f = [...files].find(x => x.webkitRelativePath && x.webkitRelativePath.includes('/'));
  if (!f) return '';
  const first = f.webkitRelativePath.split('/')[0];
  return first || '';
}
function applySearchFilter() {
  const q = searchInput.value.toLowerCase().trim();
  const details = list.querySelectorAll('details.file');
  let visible = 0;
  details.forEach(d => {
    const p = d.dataset.path || '';
    if (!q || p.toLowerCase().includes(q)) { d.style.display = ''; visible++; }
    else { d.style.display = 'none'; }
  });
  countInfo.textContent = `${visible} mostrado(s) / ${currentFiles.length} total`;
}

expandAllBtn.addEventListener('click', () => {
  list.querySelectorAll('details.file').forEach(d => d.open = true);
});
collapseAllBtn.addEventListener('click', () => {
  list.querySelectorAll('details.file').forEach(d => d.open = false);
});
[extsInput, excludeInput, maxSizeInput].forEach(el=>{
  el.addEventListener('input', () => { reloadBtn.disabled = !rawFileList; });
});
reloadBtn.addEventListener('click', () => {
  if (rawFileList) processFiles(rawFileList);
});
searchInput.addEventListener('input', applySearchFilter);

folderInput.addEventListener('change', async (ev) => {
  const files = ev.target.files;
  if (!files || !files.length) return;
  rawFileList = files;
  rootFolderName = detectRoot(files) || '(carpeta seleccionada)';
  rootName.textContent = 'Raíz: ' + rootFolderName;
  reloadBtn.disabled = false;
  exportBtn.disabled = true;
  makeSummaryBtn.disabled = true;
  copySummaryBtn.disabled = true;
  downloadSummaryBtn.disabled = true;
  await processFiles(files);
  exportBtn.disabled = currentFiles.length === 0;
  makeSummaryBtn.disabled = currentFiles.length === 0;
});

async function processFiles(fileList) {
  list.innerHTML = '';
  currentFiles = [];
  updateProgress(0, 1);
  if (progressText) progressText.textContent = 'Preparando…';

  const allowExts = new Set(parseExts(extsInput.value));
  // tokens de exclusión: ignora los muy cortos (≤2)
  const tokensRaw = parseList(excludeInput.value.toLowerCase());
  const excludes = tokensRaw.filter(t => t.length > 2);

  // 0 o negativo => sin límite
  const rawMax = Number(maxSizeInput.value);
  const maxSize = (!Number.isFinite(rawMax) || rawMax <= 0) ? Infinity : rawMax;

  const all = [...fileList];
  const toRead = all.filter(f => {
    const name = f.name || '';
    const idx = name.lastIndexOf('.');
    const ext = idx >= 0 ? name.slice(idx).toLowerCase() : '';
    return allowExts.has(ext);
  });

  const total = toRead.length;
  if (!total) {
    countInfo.textContent = '0 archivos coinciden con las extensiones';
    expandAllBtn.disabled = collapseAllBtn.disabled = true;
    updateProgress(1,1);
    if (progressText) progressText.textContent = 'Sin coincidencias (¿agregaste .java, .properties, etc.?).';
    return;
  }

  let done = 0;
  for (const f of toRead) {
    try {
      const pathRel = f.webkitRelativePath || f.name;
      const pathLower = pathRel.toLowerCase();
      if (excludes.some(token => pathLower.includes(token))) {
        done++; updateProgress(done, total);
        if (done % 50 === 0) await new Promise(requestAnimationFrame);
        continue;
      }
      const name = f.name;
      const size = f.size;
      const ext = '.' + name.split('.').pop().toLowerCase();
      const lang = getLangByExt(ext);
      const mtime = (f.lastModified ? new Date(f.lastModified) : new Date());
      let text = '';
      let truncated = false;

      if (size <= maxSize) {
        try { text = await f.text(); }
        catch { truncated = true; text = ''; }
      } else {
        truncated = true;
      }

      currentFiles.push({ path: pathRel.replace(/\\/g,'/'), name, size, ext, lang, text, mtime: mtime.toISOString(), truncated });
    } catch (e) {
      console.error('Error leyendo', f.name, e);
    } finally {
      done++; updateProgress(done, total);
      if (done % 50 === 0) await new Promise(requestAnimationFrame);
    }
  }

  currentFiles.sort((a, b) => a.path.localeCompare(b.path));
  renderList(currentFiles);
  countInfo.textContent = `${currentFiles.length} archivo(s)`;
  expandAllBtn.disabled = collapseAllBtn.disabled = currentFiles.length === 0;
  applySearchFilter();
  if (window.hljs) {
    document.querySelectorAll('pre code').forEach(block => window.hljs.highlightElement(block));
  }
  if (progressText) progressText.textContent = 'Listo ✅';

  // reset selección para navegador flotante
  currentIndex = 0;
  focusFileAt(currentIndex, true);
}

/* Render en pantalla */
function renderList(items) {
  const frag = document.createDocumentFragment();
  items.forEach(file => {
    const details = document.createElement('details');
    details.className = 'file';
    details.dataset.path = file.path;

    const summary = document.createElement('summary');
    const left = document.createElement('div');
    const right = document.createElement('div');

    const pathEl = document.createElement('div');
    pathEl.className = 'path';
    pathEl.textContent = file.path;

    const tags = document.createElement('div');
    tags.className = 'tags';
    const tagExt = document.createElement('span'); tagExt.className = 'tag'; tagExt.textContent = file.ext;
    const tagSize = document.createElement('span'); tagSize.className = 'tag'; tagSize.textContent = formatBytes(file.size);
    const tagDate = document.createElement('span'); tagDate.className = 'tag'; tagDate.textContent = new Date(file.mtime).toLocaleString();
    tags.append(tagExt, tagSize, tagDate);
    if (file.truncated) {
      const warn = document.createElement('span'); warn.className = 'tag warn'; warn.textContent = 'contenido omitido';
      tags.appendChild(warn);
    }

    left.append(pathEl, tags);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = 'Click para ver contenido';
    right.appendChild(meta);

    summary.append(left, right);

    const content = document.createElement('div');
    content.className = 'content';

    const actions = document.createElement('div');
    actions.className = 'file-actions';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'secondary';
    copyBtn.textContent = 'Copiar contenido';
    copyBtn.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      try { await navigator.clipboard.writeText(file.text || ''); copyBtn.textContent = '¡Copiado!'; setTimeout(()=>copyBtn.textContent='Copiar contenido', 1200); }
      catch { copyBtn.textContent = 'No se pudo copiar'; setTimeout(()=>copyBtn.textContent='Copiar contenido', 1400); }
    });

    const copyPathBtn = document.createElement('button');
    copyPathBtn.className = 'ghost';
    copyPathBtn.textContent = 'Copiar ruta';
    copyPathBtn.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      try { await navigator.clipboard.writeText(file.path); copyPathBtn.textContent = 'Ruta copiada'; setTimeout(()=>copyPathBtn.textContent='Copiar ruta', 1200); }
      catch {}
    });

    actions.append(copyBtn, copyPathBtn);

    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = file.lang ? 'language-' + file.lang : '';
    code.textContent = file.text || '';
    pre.appendChild(code);

    content.append(actions, pre);
    details.append(summary, content);
    frag.appendChild(details);
  });
  list.innerHTML = '';
  list.appendChild(frag);
}

/* ====== Resumen tipo árbol + código ====== */
function buildTextSummary(files) {
  const root = { name: '', dirs: new Map(), files: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    const fileName = parts.pop();
    let node = root;
    for (const part of parts) {
      if (!node.dirs.has(part)) node.dirs.set(part, { name: part, dirs: new Map(), files: [] });
      node = node.dirs.get(part);
    }
    node.files.push({ file: f, name: fileName });
  }

  const lines = [];
  function walk(node, prefix) {
    const dirNames = [...node.dirs.keys()].sort();
    dirNames.forEach((dname, di) => {
      const isLastDir = di === dirNames.length - 1 && node.files.length === 0;
      lines.push(`${prefix}${isLastDir ? '└──' : '├──'} ${dname}/`);
      const child = node.dirs.get(dname);
      const nextPrefix = prefix + (isLastDir ? '    ' : '│   ');
      walk(child, nextPrefix);
    });

    node.files.sort((a,b) => a.name.localeCompare(b.name)).forEach((entry, fi) => {
      const isLastFile = fi === node.files.length - 1;
      const connector = isLastFile ? '└──' : '├──';
      const f = entry.file;
      lines.push(`${prefix}${connector} ${entry.name}:`);
      const code = (f.text || '').split('\n');
      code.forEach(line => lines.push(`${prefix}    ${line}`));
      lines.push('');
    });
  }

  walk(root, '');
  return lines.join('\n');
}

/* Botones del resumen */
makeSummaryBtn.addEventListener('click', () => {
  if (!currentFiles.length) return;
  summaryTextEl.textContent = 'Generando…';
  setTimeout(() => {
    const txt = buildTextSummary(currentFiles);
    summaryTextEl.textContent = txt;
    copySummaryBtn.disabled = false;
    downloadSummaryBtn.disabled = false;
  }, 0);
});
copySummaryBtn.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(summaryTextEl.textContent || ''); copySummaryBtn.textContent='¡Copiado!'; setTimeout(()=>copySummaryBtn.textContent='Copiar',1200); }
  catch {}
});
downloadSummaryBtn.addEventListener('click', () => {
  const blob = new Blob([summaryTextEl.textContent || ''], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  const safeName = (rootFolderName || 'resumen').replace(/[^\w\-\u00C0-\u024F]+/g,'_');
  a.download = `resumen-${safeName}.txt`;
  document.body.appendChild(a);
  a.click();
  setTimeout(()=>{ URL.revokeObjectURL(url); a.remove(); }, 0);
});

/* ====== Navegación flotante (flechas) ====== */
function allFileNodes() {
  return Array.from(list.querySelectorAll('details.file')).filter(el => el.style.display !== 'none');
}
function focusFileAt(idx, openAlso=false) {
  const nodes = allFileNodes();
  if (!nodes.length) return;
  currentIndex = Math.max(0, Math.min(idx, nodes.length - 1));
  nodes.forEach(n => n.classList.remove('focused'));
  const el = nodes[currentIndex];
  if (openAlso) el.open = true;
  el.classList.add('focused');
  el.scrollIntoView({ behavior:'smooth', block:'center' });
}
goPrev.addEventListener('click', () => focusFileAt(currentIndex - 1, true));
goNext.addEventListener('click', () => focusFileAt(currentIndex + 1, true));
goFirst.addEventListener('click', () => focusFileAt(0, true));
goLast.addEventListener('click', () => {
  const nodes = allFileNodes();
  focusFileAt(nodes.length - 1, true);
});
// actualizar índice según scroll
window.addEventListener('scroll', () => {
  const nodes = allFileNodes();
  if (!nodes.length) return;
  const mid = window.scrollY + window.innerHeight / 2;
  let best = 0, bestDist = Infinity;
  nodes.forEach((el, i) => {
    const rect = el.getBoundingClientRect();
    const center = rect.top + window.scrollY + rect.height/2;
    const d = Math.abs(center - mid);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  currentIndex = best;
  nodes.forEach(n => n.classList.remove('focused'));
  nodes[currentIndex].classList.add('focused');
});

/* ====== Exportar a HTML (con split de </script>) ====== */
function buildReportHTML(files, opts) {
  const totalSize = files.reduce((s,f)=>s+f.size,0);
  const count = files.length;
  const SOPEN = '<scr' + 'ipt';
  const SCLOSE = '</scr' + 'ipt>';

  const blocks = files.map(f=>{
    const safe = escapeHTML(f.text || '');
    const langClass = f.lang ? ` class="language-${f.lang}"` : '';
    const note = f.truncated ? `<span class="tag warn">contenido omitido</span>` : '';
    return `
      <details class="file" data-path="${escapeHTML(f.path)}">
        <summary>
          <div>
            <div class="path">${escapeHTML(f.path)}</div>
            <div class="tags">
              <span class="tag">${escapeHTML(f.ext)}</span>
              <span class="tag">${formatBytes(f.size)}</span>
              <span class="tag">${new Date(f.mtime).toLocaleString()}</span>
              ${note}
            </div>
          </div>
          <div class="meta">Click para ver contenido</div>
        </summary>
        <div class="content">
          <div class="file-actions">
            <button class="secondary" data-copy="content">Copiar contenido</button>
            <button class="ghost" data-copy="path">Copiar ruta</button>
          </div>
          <pre><code${langClass}>${safe}</code></pre>
        </div>
      </details>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Reporte de Código — ${escapeHTML(opts.rootName || 'Proyecto')}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    :root { --bg:#0b1020; --panel:#121a2f; --muted:#aab3c5; --text:#e7ecf7; --acc:#6ea8fe; --ok:#3ddc97; --warn:#ffcc66; --border:#253253; }
    *{box-sizing:border-box}
    body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Ubuntu,"Helvetica Neue",Arial}
    header{position:sticky;top:0;z-index:10;background:linear-gradient(180deg,#0b1020 0%,#0b1020f0 60%,#0b1020a0 100%);backdrop-filter:blur(6px);border-bottom:1px solid var(--border)}
    .container{max-width:1200px;margin:0 auto;padding:16px}
    h1{margin:0 0 8px;font-size:18px}
    .row{display:flex;gap:8px;align-items:center;background:var(--panel);border:1px solid var(--border);padding:10px;border-radius:12px;flex-wrap:wrap}
    button{background:var(--acc);color:#081024;border:none;padding:8px 12px;border-radius:10px;font-weight:700;cursor:pointer}
    button.secondary{background:#24335d;color:#fff}
    button.ghost{background:transparent;border:1px solid var(--border);color:#aab3c5}
    .stats{color:#aab3c5}
    .list{margin-top:16px}
    details.file{border:1px solid var(--border);border-radius:12px;overflow:hidden;margin-bottom:10px;background:#0e1531}
    summary{list-style:none;cursor:pointer;padding:10px 12px;display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;user-select:none}
    summary::-webkit-details-marker{display:none}
    .path{color:#aab3c5;word-break:break-all}
    .meta{color:#aab3c5;font-variant-numeric:tabular-nums}
    .content{border-top:1px solid var(--border);background:#0a1330;padding:12px}
    pre{margin:0;overflow:auto;max-height:60vh;background:#0a1330;border-radius:10px;border:1px solid var(--border);padding:12px}
    code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:12.5px}
    .file-actions{display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap}
    .tag{background:#21305a;color:#aab3c5;padding:2px 8px;border-radius:999px;border:1px solid var(--border)}
    .tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
    .warn{background:#3b2a06;color:#ffdd99;border-color:#5a3a08}
    .fly-nav{position:fixed; right:14px; top:50%; transform:translateY(-50%); display:flex; flex-direction:column; gap:10px; z-index:20;}
    .fly-nav button{background:#0f1a3a; color:#e7ecf7; border:1px solid var(--border); width:44px; height:44px; border-radius:12px;}
    .file.focused{outline:2px solid var(--acc)}
  </style>
  <link id="hljsTheme" rel="stylesheet" href="${THEME_URL(themeSelect.value)}">
  ${SOPEN} defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/common.min.js">${SCLOSE}
</head>
<body>
  <header>
    <div class="container">
      <h1>📁 Reporte de Código — ${escapeHTML(opts.rootName||'Proyecto')}</h1>
      <div class="row">
        <div class="stats">
          <div><b>Archivos:</b> ${count} · <b>Tamaño total:</b> ${formatBytes(totalSize)}</div>
          <div><b>Extensiones:</b> ${escapeHTML(opts.exts.join(', '))}</div>
          <div><b>Excluidos:</b> ${escapeHTML(opts.excludes.join(', ')) || '(ninguno)'}</div>
          <div><b>Máx. por archivo:</b> ${opts.maxSize === Infinity ? 'ilimitado' : formatBytes(opts.maxSize)}</div>
        </div>
      </div>
    </div>
  </header>
  <main class="container">
    <div class="list" id="list">
${files.length ? blocks : '<div class="stats">No hay archivos para mostrar.</div>'}
    </div>
  </main>

  <div class="fly-nav">
    <button id="goFirst" title="Ir al primero">⤒</button>
    <button id="goPrev"  title="Anterior">↑</button>
    <button id="goNext"  title="Siguiente">↓</button>
    <button id="goLast"  title="Ir al último">⤓</button>
  </div>

  ${SOPEN}>
    function allFileNodes(){ return Array.from(document.querySelectorAll('details.file')); }
    function focusFileAt(idx){
      const nodes = allFileNodes(); if(!nodes.length) return;
      idx = Math.max(0, Math.min(idx, nodes.length-1));
      nodes.forEach(n=>n.classList.remove('focused'));
      const el = nodes[idx]; el.open = true; el.classList.add('focused'); el.scrollIntoView({behavior:'smooth', block:'center'});
      window.__curr = idx;
    }
    window.__curr = 0;
    document.getElementById('goPrev').addEventListener('click',()=>focusFileAt((window.__curr||0)-1));
    document.getElementById('goNext').addEventListener('click',()=>focusFileAt((window.__curr||0)+1));
    document.getElementById('goFirst').addEventListener('click',()=>focusFileAt(0));
    document.getElementById('goLast').addEventListener('click',()=>focusFileAt(allFileNodes().length-1));
    window.addEventListener('scroll',()=>{
      const nodes = allFileNodes(); if(!nodes.length) return;
      const mid = window.scrollY + innerHeight/2; let best=0,bestD=1/0;
      nodes.forEach((el,i)=>{ const r=el.getBoundingClientRect(); const c=r.top+scrollY+r.height/2; const d=Math.abs(c-mid); if(d<bestD){bestD=d;best=i;} });
      nodes.forEach(n=>n.classList.remove('focused')); nodes[best].classList.add('focused'); window.__curr=best;
    });
    if (window.hljs) { document.querySelectorAll('pre code').forEach(b=>window.hljs.highlightElement(b)); }
  ${SCLOSE}
</body>
</html>`;
}

exportBtn.addEventListener('click', () => {
  if (!currentFiles.length) return;
  const rawMax = Number(maxSizeInput.value);
  const html = buildReportHTML(currentFiles, {
    rootName: rootFolderName,
    exts: parseExts(extsInput.value),
    excludes: parseList(excludeInput.value),
    maxSize: (!Number.isFinite(rawMax) || rawMax <= 0) ? Infinity : rawMax
  });
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  const safeName = (rootFolderName || 'reporte').replace(/[^\w\-\u00C0-\u024F]+/g,'_');
  a.download = `reporte-codigo-${safeName}.html`;
  document.body.appendChild(a);
  a.click();
  setTimeout(()=>{ URL.revokeObjectURL(url); a.remove(); }, 0);
});

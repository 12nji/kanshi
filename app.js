// 看见 · LENS — 拍一张，让模型讲给你听
const API = 'https://gen.pollinations.ai';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const STUB = params.has('stub');

const SYS = {
  explain: `你是一个陪人看世界的人。用户拍了一张照片，你要用中文口语讲给他听。
只输出一个 JSON 对象，不要代码块，不要多余文字：
{"title":"8字以内的名字","lead":"一句话说清这是什么（25字内，像跟人聊天）","details":[{"label":"4字以内的小标题","text":"一句具体的话"}],"tip":"一个能马上用上的小知识或建议（30字内）"}
rules: details 必须 3 条，分别讲「它是什么/为什么是这样/有什么用或要注意什么」；不要空话套话；不要编造看不见的细节；不确定就说不确定。`,
  why: `你是一个会讲原理的人。用户拍了一张照片，你要用中文口语解释它为什么会是现在这个样子。
只输出一个 JSON 对象，不要代码块：
{"title":"8字以内的名字","lead":"一句话点出这里的关键（25字内）","details":[{"label":"4字以内","text":"一句具体的话"}],"tip":"一个可以自己验证的小实验或观察（30字内）"}
rules: details 必须 3 条，讲成因/机制/证据；语气像在聊天，不用术语堆砌；看不清就说看不清。`,
  english: `You are a friendly English coach looking at a photo the user just took.
Output ONLY a JSON object (no code fence):
{"title":"the object in English (2-4 words)","lead":"one simple English sentence about it (max 14 words)","details":[{"label":"WORD","text":"中文释义 + 一个地道搭配"}],"tip":"一个发音或用法提醒（中文，30字内）"}
rules: details 必须 3 条，都是照片里真能看到的词；lead 用 A1-B1 难度；不要中文夹在 lead 里。`,
};

const state = { mode: 'explain', dataUrl: '', thumb: '', busy: false, audio: null };

function toast(msg, ms = 2400) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}

function savedKey() { try { return localStorage.getItem('pollen.key') || ''; } catch { return ''; } }
function saveKey(k) { try { localStorage.setItem('pollen.key', k); } catch {} }

function currentKey() {
  const pc = $('pconnect');
  try { if (pc && pc.apiKey) return pc.apiKey; } catch {}
  return savedKey();
}

// ---------- capture ----------
function pick() { $('file').click(); }

$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const { dataUrl, thumb } = await shrink(f);
    state.dataUrl = dataUrl; state.thumb = thumb;
    $('shotImg').src = dataUrl;
    $('hero').hidden = true;
    $('view').hidden = false;
    await run();
  } catch (err) { toast('这张图读不了，换一张试试'); }
});

async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const max = 1280;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const dataUrl = c.toDataURL('image/jpeg', 0.82);
  const tc = document.createElement('canvas'); tc.width = 160; tc.height = Math.round(160 * h / w);
  tc.getContext('2d').drawImage(bmp, 0, 0, tc.width, tc.height);
  return { dataUrl, thumb: tc.toDataURL('image/jpeg', 0.7) };
}

// ---------- ask ----------
async function run() {
  if (state.busy) return;
  state.busy = true;
  $('actions').hidden = true;
  $('answer').innerHTML = '<div class="skeleton" style="width:60%"></div><div class="skeleton"></div><div class="skeleton" style="width:80%"></div><div class="skeleton" style="width:45%"></div>';
  $('answer').classList.remove('err');
  document.querySelector('.shot').classList.add('loading');

  try {
    const data = STUB ? await stub() : await askModel();
    render(data);
    pushHistory(data);
  } catch (err) {
    renderError(err);
  } finally {
    state.busy = false;
    document.querySelector('.shot').classList.remove('loading');
  }
}

function askModel() {
  return new Promise(async (resolve, reject) => {
    const key = currentKey();
    if (!key) return reject(Object.assign(new Error('NO_KEY'), { code: 'NO_KEY' }));
    const body = {
      model: $('model').value,
      max_tokens: 700,
      temperature: 0.7,
      messages: [
        { role: 'system', content: SYS[state.mode] },
        { role: 'user', content: [
          { type: 'text', text: '看看这张照片。' },
          { type: 'image_url', image_url: { url: state.dataUrl } },
        ] },
      ],
    };
    try {
      const res = await fetch(API + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      if (!res.ok) {
        let msg = text.slice(0, 200);
        try { const j = JSON.parse(text); msg = (j.error && (j.error.message || j.error.code)) || msg; } catch {}
        const code = res.status === 401 ? 'UNAUTHORIZED' : (res.status === 402 ? 'BALANCE' : res.status);
        return reject(Object.assign(new Error(msg), { code }));
      }
      const json = JSON.parse(text);
      const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content || '';
      if (/needs about|complete a quest|top up|insufficient|balance/i.test(content)) {
        return reject(Object.assign(new Error(content.slice(0, 160)), { code: 'BALANCE' }));
      }
      const data = parseJson(content);
      if (!data) return reject(new Error('模型没给出能读的答案'));
      if (!Array.isArray(data.details)) data.details = [];
      resolve(data);
    } catch (e) { reject(e); }
  });
}

function parseJson(s) {
  if (!s) return null;
  let t = String(s).trim().replace(/^\u0060\u0060\u0060(?:json)?/i, '').replace(/\u0060\u0060\u0060$/, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < 0) return null;
  try {
    const o = JSON.parse(t.slice(a, b + 1));
    if (!o.title && !o.lead) return null;
    o.details = Array.isArray(o.details) ? o.details.filter(d => d && d.text).slice(0, 4) : [];
    return o;
  } catch { return null; }
}

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function render(d) {
  const rows = (d.details || []).map(x => '<dt>' + esc(x.label || '·') + '</dt><dd>' + esc(x.text) + '</dd>').join('');
  $('answer').innerHTML =
    '<h2>' + esc(d.title || '') + '</h2>' +
    '<p class="lead">' + esc(d.lead || '') + '</p>' +
    (rows ? '<dl>' + rows + '</dl>' : '') +
    (d.tip ? '<div class="tip">' + esc(d.tip) + '</div>' : '');
  $('actions').hidden = false;
  state.last = d;
}

function renderError(err) {
  const box = $('answer');
  const code = err && err.code;
  if (code === 'NO_KEY') {
    box.innerHTML = '<h2>还没连上你的账号</h2>' +
      '<p class="lead">右上角点「连接账号」，用你自己的 Pollinations 余额付费——</p>' +
      '<div class="tip">这个 app 没有服务器，你的 key 只留在你这部手机上。<br>也可以直接粘贴一个 API key：</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><input id="keyin" placeholder="sk_... 或 pollen key" style="flex:1;background:#0e141b;border:1px solid var(--line);border-radius:10px;padding:10px;color:var(--ink)"><button class="ghost" id="keysave">保存</button></div>';
    $('actions').hidden = true;
    const b = $('keysave');
    if (b) b.onclick = () => { const v = ($('keyin').value || '').trim(); if (!v) return; saveKey(v); toast('已保存，再拍一张'); };
    return;
  }
  if (code === 'UNAUTHORIZED') {
    box.innerHTML = '<h2>这把 key 不认</h2><p class="lead">可能填错了，或者已经失效。</p><div class="tip">点右上角「连接账号」重新连一次；也可以去 <a href="https://enter.pollinations.ai/keys" target="_blank" rel="noopener" style="color:var(--acc2)">enter.pollinations.ai/keys</a> 取一把新的，粘到底下。</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><input id="keyin" placeholder="sk_..." style="flex:1;background:#0e141b;border:1px solid var(--line);border-radius:10px;padding:10px;color:var(--ink)"><button class="ghost" id="keysave">换这把</button></div>';
    const kb = $('keysave');
    if (kb) kb.onclick = () => { const v = ($('keyin').value || '').trim(); if (!v) return; saveKey(v); toast('换好了，再拍一张'); };
    return;
  }
  if (code === 'BALANCE' || /balance|top up|quest|needs about/i.test(String(err && err.message))) {
    box.innerHTML = '<h2>余额不够了</h2><p class="lead">这次请求要花一点 pollen，账号里现在不够。</p><div class="tip">去 <a href="https://enter.pollinations.ai/top-up" target="_blank" rel="noopener" style="color:var(--acc2)">enter.pollinations.ai</a> 充一点，或者完成一个 Quest 领余额。</div>';
    return;
  }
  box.innerHTML = '<h2 class="err">这次没看成</h2><p class="lead">' + esc(err && err.message || '未知错误') + '</p><div class="tip">再拍一张试试；如果一直这样，换一个模型（底部）。</div>';
}

// ---------- speech ----------
async function speak() {
  const d = state.last; if (!d) return;
  const text = [d.title, d.lead].concat((d.details || []).map(x => x.text)).concat(d.tip ? [d.tip] : []).join('。');
  const key = currentKey();
  if (!key) return toast('先连上账号才能出声');
  $('speak').disabled = true;
  try {
    const res = await fetch(API + '/v1/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: 'openai/tts-1', input: text.slice(0, 900), voice: 'alloy', response_format: 'mp3' }),
    });
    if (!res.ok) throw new Error('朗读失败（' + res.status + '）');
    const blob = await res.blob();
    if (state.audio) { state.audio.pause(); URL.revokeObjectURL(state.audio.src); }
    state.audio = new Audio(URL.createObjectURL(blob));
    await state.audio.play();
  } catch (e) { toast(String(e.message || e)); }
  finally { $('speak').disabled = false; }
}

// ---------- history ----------
const HKEY = 'lens.history.v1';
function loadHistory() { try { return JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch { return []; } }
function pushHistory(d) {
  if (!state.thumb) return;
  const list = loadHistory();
  list.unshift({ at: Date.now(), thumb: state.thumb, title: d.title || '', lead: d.lead || '', data: d });
  const cut = list.slice(0, 12);
  try { localStorage.setItem(HKEY, JSON.stringify(cut)); } catch {}
  drawHistory();
}
function drawHistory() {
  const list = loadHistory();
  $('historyWrap').hidden = list.length === 0;
  $('history').innerHTML = list.map((x, i) =>
    '<div class="thumb" data-i="' + i + '"><img src="' + x.thumb + '" alt=""><span>' + esc(x.title) + '</span></div>').join('');
  [...$('history').children].forEach(el => el.onclick = () => {
    const item = loadHistory()[Number(el.dataset.i)];
    if (!item) return;
    $('hero').hidden = true; $('view').hidden = false;
    $('shotImg').src = item.thumb;
    state.thumb = item.thumb;
    state.last = item.data;
    render(item.data || {});
    $('speak').disabled = false;
  });
}

// ---------- stub ----------
function stub() {
  return new Promise(r => setTimeout(() => r({
    title: '窗台上的绿萝',
    lead: '这是绿萝，一种几乎养不死的室内藤本。',
    details: [
      { label: '它是什么', text: '天南星科麒麟叶属，叶子心形，藤能垂到一米多。' },
      { label: '为什么这样', text: '叶子发亮是因为表面有一层蜡质，能少丢水。' },
      { label: '要注意', text: '怕晒又怕涝，土干一半再浇，别泡在水里。' },
    ],
    tip: '有一根藤发黄，多半是浇水太勤了。',
  }), 800));
}

// ---------- wire ----------
$('shutter').onclick = pick;
$('pick').onclick = pick;
$('again').onclick = () => { $('hero').hidden = false; $('view').hidden = true; state.dataUrl = ''; state.last = null; pick(); };
$('speak').onclick = speak;
$('clear').onclick = () => { try { localStorage.removeItem(HKEY); } catch {} drawHistory(); };
[...document.querySelectorAll('.chip')].forEach(c => c.onclick = () => {
  [...document.querySelectorAll('.chip')].forEach(x => x.classList.toggle('on', x === c));
  state.mode = c.dataset.mode;
  if (state.dataUrl) run();
});
$('model').onchange = () => { if (state.dataUrl) run(); };
const devKey = params.get('key');
if (devKey) saveKey(devKey.trim());
drawHistory();
if (STUB) { $('hero').hidden = false; }

if (params.has('demo')) setTimeout(() => {
  const c = document.createElement('canvas'); c.width = 900; c.height = 1100;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 900, 1100);
  grd.addColorStop(0, '#1b2b33'); grd.addColorStop(1, '#0d1a20');
  g.fillStyle = grd; g.fillRect(0, 0, 900, 1100);
  g.fillStyle = '#2f4a52'; g.beginPath(); g.ellipse(450, 980, 300, 90, 0, 0, 7); g.fill();
  g.fillStyle = '#3f6b5f'; g.beginPath(); g.ellipse(430, 760, 190, 220, 0.2, 0, 7); g.fill();
  g.fillStyle = '#4f8a76'; g.beginPath(); g.ellipse(520, 560, 150, 190, -0.3, 0, 7); g.fill();
  g.fillStyle = '#d8c9a3'; g.fillRect(120, 830, 260, 200);
  g.fillStyle = '#f3ead4'; g.font = 'bold 44px sans-serif'; g.fillText('hello', 150, 960);
  const url = c.toDataURL('image/jpeg', 0.85);
  state.dataUrl = url; state.thumb = url;
  $('shotImg').src = url;
  $('hero').hidden = true; $('view').hidden = false;
  run();
}, 250);
window.addEventListener('pageshow', drawHistory);

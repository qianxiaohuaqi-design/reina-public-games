// Match the storage contract used by the drawing game's same-origin client.
const storeKey = 'reina_public_hub_v1';
const entry = document.getElementById('playerAccount');
const dialog = document.getElementById('playerDialog');
const el = id => document.getElementById(id);
const form = el('playerForm');
const error = el('playerError');
let register = false;
let pending = false;
let revision = 0;
function stored() {
  try {
    const data = JSON.parse(localStorage.getItem(storeKey))?.auth;
    if (typeof data?.token === 'string' && data.token &&
        typeof data.username === 'string' && ['player','owner'].includes(data.role)) return data;
  } catch { /* Restricted storage. Keep guest mode available. */ }
  return null;
}
function message(text) {
  error.textContent = text;
  error.hidden = !text;
}
function mode(next) {
  register = next;
  message('');
  el('playerPass').value = el('playerConfirm').value = '';
  el('playerPass').autocomplete = next ? 'new-password' : 'current-password';
  for (const field of [el('playerNick'), el('playerConfirm')]) {
    field.disabled = !next;
    field.parentElement.hidden = !next;
  }
  el('accountLogin').setAttribute('aria-pressed', String(!next));
  el('accountRegister').setAttribute('aria-pressed', String(next));
  el('playerSubmit').textContent = next ? '创建账号并登录' : '登录';
}
function render(auth) {
  form.reset();
  mode(false);
  entry.dataset.active = auth ? 'yes' : 'no';
  entry.querySelector('span').textContent = auth ? '已登录' : '登录';
  entry.setAttribute('aria-label', auth ? '玩家账号，已登录' : '玩家账号，登录或注册');
  form.hidden = !!auth;
  el('playerSignedIn').hidden = !auth;
  el('playerIdentity').textContent = auth ? auth.username : '';
}
function lock(busy) {
  pending = busy;
  for (const id of ['playerSubmit','accountLogin','accountRegister']) el(id).disabled = busy;
  for (const input of form.querySelectorAll('input')) input.readOnly = busy;
  el('playerSubmit').textContent = busy ? '请稍候…' : register ? '创建账号并登录' : '登录';
}
function signOut() {
  try {
    localStorage.removeItem(storeKey);
    ++revision;
    render(null);
  } catch { message('浏览器未允许清除登录信息，请检查站点存储设置。'); }
}
async function refresh() {
  const current = stored();
  const seq = ++revision;
  lock(false);
  render(current);
  if (!current) return;
  try {
    const r = await fetch('/api/auth/me', {
      headers: { Authorization: 'Bearer ' + current.token }, cache: 'no-store',
      signal: AbortSignal.timeout(12000), redirect: 'error'
    });
    if (seq !== revision || stored()?.token !== current.token) return;
    if (r.status === 401 || r.status === 403) {
      signOut();
      message('登录已过期，请重新登录。');
    } else if (!r.ok) message('暂时无法验证账号，请稍后重试。');
  } catch {
    if (seq === revision) message('暂时无法验证账号，请检查网络后刷新。');
  }
}
entry.addEventListener('click', () => {
  if (!dialog.open) dialog.showModal();
  (form.hidden ? el('playerClose') : el('playerName')).focus();
});
el('playerClose').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  form.reset();
  if (!pending) mode(false);
});
dialog.addEventListener('keydown', e => e.stopPropagation());
dialog.addEventListener('click', e => {
  if (e.target !== dialog) return;
  const b = dialog.getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
});
el('accountLogin').addEventListener('click', () => mode(false));
el('accountRegister').addEventListener('click', () => mode(true));
el('playerLogout').addEventListener('click', signOut);
form.addEventListener('input', () => message(''));
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending) return;
  const username = el('playerName').value.trim();
  const password = el('playerPass').value;
  if (!username || !password) return message('请填写账号和密码。');
  if (register) {
    if (!/^[a-z0-9_]{3,24}$/i.test(username)) return message('账号请用 3 至 24 位字母、数字或下划线。');
    if (password.length < 6) return message('密码至少需要 6 位。');
    if (password !== el('playerConfirm').value) return message('两次输入的密码不一致。');
  }
  const data = {username,password};
  if (register) data.nickname = el('playerNick').value.trim();
  const seq = ++revision;
  lock(true);
  message('');
  try {
    const r = await fetch('/api/auth/' + (register ? 'register' : 'login'), {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data),
      signal: AbortSignal.timeout(16000), redirect: 'error'
    });
    const json = await r.json().catch(() => ({}));
    if (seq !== revision) return;
    if (stored()) return refresh();
    if (!r.ok || !json.ok || !json.token || !json.username || !['player','owner'].includes(json.role)) {
      return message(typeof json.detail === 'string' ? json.detail : '暂时无法完成操作，请稍后重试。');
    }
    const auth = { username:json.username, nickname:json.nickname || '', role:json.role, token:json.token };
    try {
      localStorage.setItem(storeKey, JSON.stringify({auth}));
    } catch {
      return message((register ? '账号已创建。' : '') + '请允许浏览器保存站点数据后登录。');
    }
    render(auth);
  } catch {
    if (seq === revision) message('连接未完成，请检查网络后重试。');
  } finally {
    if (seq === revision) lock(false);
  }
});
window.addEventListener('storage', e => { if (e.key === storeKey || e.key === null) refresh(); });
window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
refresh();

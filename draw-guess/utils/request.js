import CONFIG from './config.js';

let authAttempt = null;
let verifiedHubToken = '';
// Only ignore the single rejected legacy session in this tab. Never erase
// shared storage or retry a write under another player's identity.
let rejectedLegacyToken = '';
let connectionMode = 'online';

const LOCAL_AVATARS = [
  '/static/avatars/av_1.png',
  '/static/avatars/av_2.png',
  '/static/avatars/av_3.png',
  '/static/avatars/av_4.png',
  '/static/avatars/av_5.png',
  '/static/avatars/av_6.png'
];

/**
 * 存储适配层：
 * - H5 端优先使用 sessionStorage，让同一浏览器打开两个标签页时自动分配独立玩家身份，
 *   实现“双标签页零门槛实时联机演示”；
 * - 小程序/App 端使用 uni.getStorageSync 持久化同一设备身份。
 */
export function readSessionValue(key) {
  // #ifdef H5
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const val = window.sessionStorage.getItem(key);
      if (val !== null) return JSON.parse(val);
    }
  } catch (e) {}
  // #endif
  try {
    return uni.getStorageSync(key) || null;
  } catch (e) {
    return null;
  }
}

export function writeSessionValue(key, value) {
  // #ifdef H5
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(key, JSON.stringify(value));
      return;
    }
  } catch (e) {}
  // #endif
  try {
    uni.setStorageSync(key, value);
  } catch (e) {}
}

export function removeSessionValue(key) {
  // #ifdef H5
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(key);
      return;
    }
  } catch (e) {}
  // #endif
  try {
    uni.removeStorageSync(key);
  } catch (e) {}
}

export function getConnectionMode() {
  return connectionMode;
}

export function getCachedUser() {
  return readSessionValue('current_user') || {
    uid: 'u_local_demo',
    userId: 'u_local_demo',
    userName: '薄荷画师',
    avatarUrl: LOCAL_AVATARS[0],
    level: 5,
    coin: 880,
    diamond: 30
  };
}

export function getAccessTokenSync() {
  return readSessionValue('access_token') || '';
}

export function invalidateAccessToken(token) {
  if (!token || getAccessTokenSync() !== token) return;
  removeSessionValue('access_token');
  removeSessionValue('token_expire_time');
}

function readHubAuthH5(baseUrl) {
  const empty = { hubUid: '', token: '', nickname: '' };
  // #ifdef H5
  try {
    if (typeof window !== 'undefined' && window.localStorage &&
        new URL(baseUrl, window.location.origin).origin === window.location.origin) {
      const auth = JSON.parse(window.localStorage.getItem('reina_public_hub_v1'))?.auth;
      const username = String(auth?.username || '').toLowerCase();
      if (auth?.token && auth.token !== rejectedLegacyToken && ['owner', 'player'].includes(auth.role) && /^[a-z0-9_-]{1,32}$/.test(username)) {
        return { hubUid: 'hub_' + username, token: auth.token, nickname: String(auth.nickname || '').slice(0, 12) };
      }
    }
  } catch (e) {}
  // #endif
  return empty;
}

// Resolve the identity before reading this game's lobby. During an active
// game the original account-change and reauthentication checks still apply.
export async function prepareLobbyIdentity() {
  const baseUrl = CONFIG.SERVER_URL;
  const { token } = readHubAuthH5(baseUrl);
  if (!token) return;
  try {
    await ensureAccessToken();
  } catch (error) {
    if (error.statusCode !== 401 || baseUrl !== CONFIG.SERVER_URL) throw error;
    if (readHubAuthH5(baseUrl).token === token) rejectedLegacyToken = token;
    if (rejectedLegacyToken !== token) throw error;
    await ensureAccessToken();
  }
}

export function getGameLoginKey(includePlayer = true) {
  const baseUrl = CONFIG.SERVER_URL;
  return JSON.stringify([
    baseUrl,
    readHubAuthH5(baseUrl).token,
    includePlayer ? readSessionValue('current_user')?.uid || '' : null
  ]);
}

function signIn(baseUrl, { hubToken, refreshToken, userName, avatarUrl }) {
  return new Promise(resolve => {
    uni.request({
      url: baseUrl + (hubToken ? '/auth/hub' : '/auth/guest'),
      method: 'POST',
      data: hubToken ? { userName } : { refreshToken, userName, avatarUrl },
      header: hubToken
        ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + hubToken }
        : { 'Content-Type': 'application/json' },
      timeout: CONFIG.REQUEST_TIMEOUT || 5000,
      success: resolve,
      fail: () => resolve(null)
    });
  });
}

/** 同一账号的并发请求共享登录结果。切换账号时，旧请求的结果不会写入新会话。 */
export async function ensureAccessToken(forceRefresh = false) {
  const baseUrl = CONFIG.SERVER_URL;
  const hubAuth = readHubAuthH5(baseUrl);
  const scope = baseUrl + '|' + (hubAuth.hubUid || 'guest');
  const boundScope = readSessionValue('auth_bound_uid');
  const accountSwitched = Boolean(boundScope && boundScope !== scope);
  const cachedUser = accountSwitched ? null : readSessionValue('current_user');
  const hubNickChanged = hubAuth.nickname && hubAuth.nickname !== readSessionValue('auth_bound_hub_nick');
  const now = Date.now();
  const cachedToken = readSessionValue('access_token');
  const expireTime = readSessionValue('token_expire_time');

  if (!forceRefresh && boundScope === scope && cachedToken && now < expireTime &&
      verifiedHubToken === hubAuth.token && !hubNickChanged) {
    return cachedToken;
  }

  if (authAttempt?.scope === scope && authAttempt.hubToken === hubAuth.token) {
    return authAttempt.promise;
  }
  if (accountSwitched) {
    removeSessionValue('access_token');
    removeSessionValue('token_expire_time');
    removeSessionValue('current_user');
  }

  const attempt = { scope, hubToken: hubAuth.token };
  authAttempt = attempt;
  attempt.promise = (async () => {
    const guestSession = readSessionValue('auth_guest_session');
    const refreshToken = !hubAuth.token && guestSession?.server === baseUrl ? guestSession.token : undefined;
    const credentials = {
      hubToken: hubAuth.token,
      refreshToken,
      userName: hubAuth.nickname || cachedUser?.userName || undefined,
      avatarUrl: cachedUser?.avatarUrl
    };
    let res = await signIn(baseUrl, credentials);
    if (refreshToken && res?.statusCode === 401 && authAttempt === attempt) {
      res = await signIn(baseUrl, { ...credentials, refreshToken: undefined });
    }
    if (authAttempt !== attempt || CONFIG.SERVER_URL !== baseUrl ||
        readHubAuthH5(baseUrl).token !== hubAuth.token) {
      return ensureAccessToken();
    }

    const data = res?.data?.data;
    if (res?.statusCode !== 200 || !data?.accessToken) {
      const error = new Error(res?.data?.msg || '暂时无法登录，请检查网络后重试');
      error.statusCode = res?.statusCode;
      throw error;
    }

    const { accessToken, expiresIn, user, refreshToken: newGuestToken } = data;
    writeSessionValue('access_token', accessToken);
    writeSessionValue('token_expire_time', now + (expiresIn || 86400) * 1000 - 60000);
    writeSessionValue('auth_bound_uid', scope);
    writeSessionValue('auth_bound_hub_nick', hubAuth.nickname);
    verifiedHubToken = hubAuth.token;
    if (user) writeSessionValue('current_user', user);
    if (!hubAuth.token && newGuestToken) {
      writeSessionValue('auth_guest_session', { server: baseUrl, token: newGuestToken });
    }
    connectionMode = 'online';
    return accessToken;
  })().finally(() => {
    if (authAttempt === attempt) authAttempt = null;
  });

  return attempt.promise;
}


function buildUrlWithQuery(baseUrl, path, queryObj) {
  const full = `${baseUrl}${path}`;
  if (!queryObj || typeof queryObj !== 'object') return full;
  const pairs = Object.entries(queryObj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  if (!pairs.length) return full;
  return `${full}${full.includes('?') ? '&' : '?'}${pairs.join('&')}`;
}

const ACCOUNT_CHANGED_MESSAGE = '账号已切换，请重新操作';

function requestAccountIsCurrent(account) {
  return CONFIG.SERVER_URL === account.baseUrl &&
    readHubAuthH5(account.baseUrl).token === account.hubToken &&
    (account.uid === undefined || (readSessionValue('current_user')?.uid || '') === account.uid);
}

export default async function request(options, _retryCount = 0, previousAccount) {
  const baseUrl = CONFIG.SERVER_URL;
  const account = previousAccount || { baseUrl, hubToken: readHubAuthH5(baseUrl).token };
  if (!requestAccountIsCurrent(account)) throw new Error(ACCOUNT_CHANGED_MESSAGE);
  const token = await ensureAccessToken();
  if (!requestAccountIsCurrent(account)) throw new Error(ACCOUNT_CHANGED_MESSAGE);

  const method = (options.method || 'GET').toUpperCase();
  const requestAccount = { ...account, uid: readSessionValue('current_user')?.uid || '' };
  const isGetOrQuery = method === 'GET' || method === 'DELETE';
  const url = isGetOrQuery ? buildUrlWithQuery(baseUrl, options.url, options.data) : `${baseUrl}${options.url}`;

  const res = await new Promise(resolve => {
    uni.request({
      url,
      method,
      data: isGetOrQuery ? {} : (options.data || {}),
      header: {
        'Content-Type': 'application/json',
        'Authorization': token ? `Bearer ${token}` : '',
        ...(options.header || {})
      },
      timeout: options.timeout || CONFIG.REQUEST_TIMEOUT || 5000,
      success: resolve,
      fail: () => resolve(null)
    });
  });
  if (!requestAccountIsCurrent(requestAccount)) throw new Error(ACCOUNT_CHANGED_MESSAGE);
  if (!res) throw new Error('网络连接失败，请检查网络后重试');
  if (res.statusCode === 200 && res.data?.code === 200) {
    connectionMode = 'online';
    return res.data.data;
  }

  // 仅明确的 401 允许重试。重放前仍需校验原账号，网络失败时不自动重复写入。
  if (res.statusCode === 401 && _retryCount < 1) {
    invalidateAccessToken(token);
    return request(options, _retryCount + 1, requestAccount);
  }
  throw new Error(res.data?.msg || `请求失败（HTTP ${res.statusCode}），请重试`);
}


import crypto from 'node:crypto';

const DEVELOPMENT_SECRET = crypto.randomBytes(32);

export function getSigningSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be configured for production');
  return DEVELOPMENT_SECRET;
}

const ADJECTIVES = [
  '软萌', '星光', '薄荷', '元气', '柠檬', '奶盖', '草莓', '桃子',
  '果冻', '云朵', '森林', '闪耀', '微风', '小熊', '奶昔', '彩虹'
];

const NOUNS = [
  '画师', '布丁', '汤圆', '曲奇', '麻薯', '猫咪', '兔兔', '团子',
  '泡芙', '画笔', '奶糖', '星星', '松饼', '小鹿', '松鼠', '青柠'
];

export const AVATAR_POOL = [
  '/static/avatars/av_1.png',
  '/static/avatars/av_2.png',
  '/static/avatars/av_3.png',
  '/static/avatars/av_4.png',
  '/static/avatars/av_5.png',
  '/static/avatars/av_6.png'
];

export function generateCuteNickname() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const suffix = Math.floor(10 + Math.random() * 89);
  return `${adj}${noun}${suffix}`;
}

export function pickRandomAvatar() {
  return AVATAR_POOL[Math.floor(Math.random() * AVATAR_POOL.length)];
}

const SESSION_VERSION = 2;
const GUEST_REFRESH_TTL = 180 * 86400;

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64').toString('utf8');
}

/**
 * 无外部依赖 HMAC-SHA256 标准三段式 JWT 签发
 */
export function signToken(payload, expiresInSec = 86400 * 7, secret = getSigningSecret()) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const body = {
    ...payload,
    sessionVersion: SESSION_VERSION,
    iat: now,
    exp: now + expiresInSec
  };
  const headerPart = base64UrlEncode(JSON.stringify(header));
  const bodyPart = base64UrlEncode(JSON.stringify(body));
  const data = `${headerPart}.${bodyPart}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

/**
 * 校验 JWT 签名与过期时间
 * @returns {object|null} 解码后的载荷或 null
 */
function verifySignedToken(token, secret, purpose) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerPart, bodyPart, sigPart] = parts;
  const data = `${headerPart}.${bodyPart}`;
  const expectedSig = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());

  const sigBuf = Buffer.from(sigPart);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(bodyPart));
    if (payload.sessionVersion !== SESSION_VERSION ||
        (payload.purpose || 'access') !== purpose ||
        !Number.isInteger(payload.exp) || Math.floor(Date.now() / 1000) >= payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function verifyToken(token, secret = getSigningSecret()) {
  const claims = verifySignedToken(token, secret, 'access');
  if (!claims || ![undefined, 'hub', 'hub_owner'].includes(claims.role)) return null;
  return claims;
}

export function issueGuestRefreshToken(uid) {
  return signToken({ uid, purpose: 'guest_refresh' }, GUEST_REFRESH_TTL);
}

export function verifyGuestRefreshToken(token) {
  return verifySignedToken(token, getSigningSecret(), 'guest_refresh');
}

export function authenticateRequest(req) {
  const authorization = req.headers?.authorization || '';
  return authorization.startsWith('Bearer ') ? verifyToken(authorization.slice(7).trim()) : null;
}

/**
 * 全局统一项目配置文件
 * - 生产/开源安全规范：禁止硬编码任何真实凭据、手机号或固定公网 IP
 * - Web/H5 端默认自动同源适配 (window.location.origin + ws/wss)
 */

const DEFAULT_DEV_HTTP = 'http://127.0.0.1:8092';
const DEFAULT_DEV_WS = 'ws://127.0.0.1:8092/ws';

function resolveServerUrl() {
  // #ifdef H5
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    const origin = window.location.origin.replace(/\/+$/, '');
    if (window.location.pathname && window.location.pathname.startsWith('/draw')) {
      return `${origin}/draw`;
    }
    return origin;
  }
  // #endif

  return DEFAULT_DEV_HTTP;
}

function resolveWsBaseUrl() {
  // #ifdef H5
  if (typeof window !== 'undefined' && window.location && window.location.host) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    if (window.location.pathname && window.location.pathname.startsWith('/draw')) {
      return `${proto}//${window.location.host}/draw/ws`;
    }
    return `${proto}//${window.location.host}/ws`;
  }
  // #endif

  return DEFAULT_DEV_WS;
}

export const CONFIG = {
  // 默认单次 HTTP 请求超时时间 (ms)
  REQUEST_TIMEOUT: 5000,

  // 游戏标识
  GAME_CODE: 'draw',

  // 动态解析 HTTP 与 WebSocket 地址
  get SERVER_URL() {
    return resolveServerUrl();
  },
  get WS_BASE_URL() {
    return resolveWsBaseUrl();
  }
};

export default CONFIG;

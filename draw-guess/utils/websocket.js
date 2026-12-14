import CONFIG from './config.js';
import { ensureAccessToken, invalidateAccessToken, getGameLoginKey } from './request.js';

/**
 * 实时画板与房间 WebSocket 管理器 (GameSocketManager)
 *
 * 亮点特性：
 * - 页面跳转无缝连接复用（room.vue -> game.vue 同一 roomId 不重复建连）；
 * - 跨页保留状态快照；断线时退避重连，收到本局快照后才恢复交互。
 */
class GameSocketManager {
  constructor() {
    this.socketTask = null;
    this.isConnected = false;
    this.mode = 'online';
    this.currentRoomId = '';
    this.currentGameCode = 'draw';
    this.listeners = {};
    this.heartbeatTimer = null;
    this.socketTimer = null;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this.isExplicitClose = false;
    this.status = { state: 'closed', roomId: '', message: '' };
    this.pendingReady = false;
    this.connectionIdentity = null;
    this.hasPlayer = false;
    this.connectionEpoch = 0;

    // 跨页切换缓冲快照，防止 room -> game / relay 跳转瞬间丢失服务端首推状态
    this.snapshot = {
      roomInfo: null,
      gameState: null,
      wordList: null,
      stateSync: null,
      relayState: null
    };
  }

  getMode() {
    return this.mode;
  }

  getConnectionStatus() {
    return { ...this.status };
  }

  _setStatus(state, message = '') {
    this.status = { state, roomId: this.currentRoomId, message };
    this.trigger('CONNECTION_STATUS', this.getConnectionStatus());
  }

  retryNow() {
    if (this.status.state !== 'reconnecting') return;
    return this._open();
  }

  networkChanged(online) {
    if (this.mode !== 'online') return;
    if (online) return this.retryNow();
    if (this.isConnected || this.status.state === 'connecting') this._scheduleReconnect();
  }

  getSnapshot() {
    this._hasCurrentIdentity();
    return this.snapshot;
  }

  clearGameSnapshot() {
    this.snapshot.gameState = null;
    this.snapshot.wordList = null;
    this.snapshot.stateSync = null;
    this.snapshot.relayState = null;
  }

  async connect(roomId, gameCode = 'draw') {
    if (!roomId) return;
    this._hasCurrentIdentity();
    if (this.currentRoomId === roomId && this.currentGameCode === gameCode) {
      if (this.isConnected) {
        this.trigger('CONNECT_SUCCESS', { reused: true, mode: this.mode });
      }
      // 页面切换复用当前握手或重连任务，不重复加入。
      return;
    }
    this._teardownSocket();
    this.clearGameSnapshot();
    this.snapshot.roomInfo = null;
    this.isExplicitClose = false;
    this.currentRoomId = roomId;
    this.currentGameCode = gameCode;
    this.reconnectAttempts = 0;
    this.renewingSession = false;
    this.pendingReady = false;
    // 首次登录前绑定大厅账号，取得身份后还要绑定当前玩家。
    this.hasPlayer = false;
    this.connectionIdentity = getGameLoginKey(false);
    return this._open();
  }

  async _open() {
    if (!this._hasCurrentIdentity() || !this.currentRoomId || this.isExplicitClose) return;
    const epoch = ++this.connectionEpoch;
    this._teardownSocket();
    if (!this.reconnectAttempts) this._setStatus('connecting', '正在连接房间');
    let token;
    try {
      token = await ensureAccessToken();
    } catch (err) {
      if (epoch !== this.connectionEpoch || !this._hasCurrentIdentity()) return;
      if (err.statusCode === 401 || err.statusCode === 403) this._deny(err.message);
      else this._scheduleReconnect();
      return;
    }
    if (epoch !== this.connectionEpoch || !this._hasCurrentIdentity()) return;
    this.hasPlayer = true;
    this.connectionIdentity = getGameLoginKey();
    const wsUrl = CONFIG.WS_BASE_URL + '/' + this.currentGameCode + '/' + encodeURIComponent(this.currentRoomId);
    try {
      this.socketTask = uni.connectSocket({
        url: wsUrl,
        protocols: ['draw-room-v2', 'draw-auth.' + token],
        complete: () => {}
      });
    } catch (e) {
      this._scheduleReconnect();
      return;
    }
    const socket = this.socketTask;
    const currentSocket = () => epoch === this.connectionEpoch && this.socketTask === socket && this._hasCurrentIdentity();
    let lastError = '';
    this.socketTimer = setTimeout(() => {
      if (currentSocket()) this._scheduleReconnect();
    }, 10000);
    socket.onOpen(() => {
      if (currentSocket()) this.mode = 'online';
    });

    socket.onMessage((res) => {
      if (!currentSocket()) return;
      try {
        const msgObj = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        if (!msgObj || !msgObj.type) return;
        const { type, data } = msgObj;
        if (type === 'HEARTBEAT') this.waitingForPong = false;
        lastError = type === 'ERROR' && typeof data === 'string' ? data : '';
        if (type === 'PLAYER_JOIN' || type === 'PLAYER_READY' || type === 'PLAYER_LEAVE') {
          this.snapshot.roomInfo = data;
        } else if (type === 'GAME_STATE') {
          // 页面路由切换期间只允许消费当前轮的快照。
          this.clearGameSnapshot();
          this.snapshot.gameState = data;
          if (this.snapshot.roomInfo) this.snapshot.roomInfo.status = 'PLAYING';
        } else if (type === 'DRAW_WORD_LIST') {
          this.snapshot.wordList = data;
        } else if (type === 'DRAW_STATE_SYNC') {
          this.snapshot.stateSync = data;
          this.snapshot.gameState = data;
        } else if (type === 'RELAY_STATE') {
          this.snapshot.relayState = data;
          if (this.snapshot.roomInfo) {
            this.snapshot.roomInfo.status = data?.stage === 'RELAY_REVEAL' ? 'WAITING' : 'PLAYING';
          }
        }

        // WebSocket 打开并不代表房间接纳了玩家。进行中的对局还要等待个人状态帧。
        if (!this.isConnected && (type === 'DRAW_STATE_SYNC' || type === 'RELAY_STATE' ||
            (type === 'PLAYER_JOIN' && data?.status === 'WAITING'))) {
          clearTimeout(this.socketTimer);
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.renewingSession = false;
          this._startHeartbeat();
          this._setStatus('connected');
          this.trigger('CONNECT_SUCCESS', { reused: false, mode: 'online' });
          if (this.pendingReady && type === 'PLAYER_JOIN') this.send({ type: 'PLAYER_READY', data: null });
          this.pendingReady = false;
        }
        this.trigger(type, data);
      } catch (e) {}
    });

    socket.onError(() => {
      if (!currentSocket()) return;
      // 部分平台先报 error 再给出带状态码的 close，也可能只有 error。
      clearTimeout(this.socketTimer);
      this.socketTimer = setTimeout(() => {
        if (currentSocket()) this._scheduleReconnect();
      }, 200);
    });
    socket.onClose(event => {
      if (!currentSocket()) return;
      if (event?.code === 4001) {
        invalidateAccessToken(token);
        if (this.renewingSession) {
          this._deny('登录已失效，请返回大厅重新登录');
          return;
        }
        this.renewingSession = true;
      }
      if (event?.code === 4003 || event?.code === 4004) {
        this._deny(lastError || '房间已关闭或你已离开，请返回大厅');
        return;
      }
      this._scheduleReconnect();
    });
  }

  _deny(message) {
    ++this.connectionEpoch;
    this.connectionIdentity = null;
    this._teardownSocket();
    this.clearGameSnapshot();
    this.snapshot.roomInfo = null;
    this.pendingReady = false;
    this._setStatus('denied', message);
  }

  _scheduleReconnect() {
    if (this.isExplicitClose || !this.currentRoomId) return;
    ++this.connectionEpoch;
    this._teardownSocket();
    this.pendingReady = false;
    this.clearGameSnapshot();
    // 1、2、4、8 秒后重试，之后保持 8 秒。只有主动离开或明确拒绝才停止。
    const delay = Math.min(8000, 1000 * 2 ** Math.min(this.reconnectAttempts++, 3));
    this.reconnectTimer = setTimeout(() => this._open(), delay);
    this._setStatus('reconnecting', '连接已中断，正在重连');
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    this.waitingForPong = false;
    this.heartbeatTimer = setInterval(() => {
      if (!this._hasCurrentIdentity() || !this.isConnected) return;
      if (this.waitingForPong) return this._scheduleReconnect();
      this.waitingForPong = true;
      this.send({ type: 'HEARTBEAT', data: null });
    }, 15000);
  }

  _stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  _teardownSocket() {
    this._stopHeartbeat();
    clearTimeout(this.socketTimer);
    this.socketTimer = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.socketTask;
    this.socketTask = null;
    if (socket) {
      try {
        socket.close({});
      } catch (e) {}
    }
    this.isConnected = false;
  }

  _hasCurrentIdentity() {
    if (!this.connectionIdentity || this.connectionIdentity === getGameLoginKey(this.hasPlayer)) return true;
    this._deny('账号已切换，请返回大厅重新加入');
    return false;
  }

  send(msgObj) {
    if (!this._hasCurrentIdentity()) return false;
    if (this.mode === 'online' && this.socketTask && this.isConnected) {
      const socket = this.socketTask;
      const fail = () => {
        if (this.socketTask === socket) this._scheduleReconnect();
      };
      try {
        socket.send({ data: JSON.stringify(msgObj), fail });
        return this.isConnected;
      } catch (e) {
        fail();
        return false;
      }
    }

    // 仅允许首次进入等待室时提前准备，断线后不重放跨轮次的旧操作。
    if (this.status.state === 'connecting' && msgObj?.type === 'PLAYER_READY') {
      this.pendingReady = !this.pendingReady;
      return true;
    }
    return false;
  }

  on(eventType, callback) {
    if (!this.listeners[eventType]) this.listeners[eventType] = [];
    if (!this.listeners[eventType].includes(callback)) {
      this.listeners[eventType].push(callback);
    }
  }

  off(eventType, callback) {
    if (!this.listeners[eventType]) return;
    if (!callback) {
      delete this.listeners[eventType];
      return;
    }
    this.listeners[eventType] = this.listeners[eventType].filter(cb => cb !== callback);
  }

  trigger(eventType, data) {
    const list = this.listeners[eventType];
    if (!list || !list.length) return;
    [...list].forEach(cb => {
      try {
        cb(data);
      } catch (e) {}
    });
  }

  close() {
    ++this.connectionEpoch;
    this.connectionIdentity = null;
    this.isExplicitClose = true;
    this._teardownSocket();
    this.currentRoomId = '';
    this.pendingReady = false;
    this.snapshot.roomInfo = null;
    this.clearGameSnapshot();
    this._setStatus('closed');
  }
}

export default new GameSocketManager();

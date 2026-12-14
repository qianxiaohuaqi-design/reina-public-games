<template>
  <view v-if="notice" class="network-mask" @touchmove.stop.prevent>
    <view class="network-card" role="alertdialog" aria-modal="true" :aria-label="notice">
      <text class="network-heading">{{ notice }}</text>
      <text class="network-detail">{{ denied ? message : '恢复连接后将同步最新的房间进度。' }}</text>
      <button v-if="retrying" class="network-action" @click="retry">立即重连</button>
      <button class="network-action" :class="{ 'network-secondary': !denied }" @click="exitRoom">返回大厅</button>
    </view>
  </view>
</template>

<script>
import gameSocket from '../utils/websocket.js';
import { leaveRoom } from '../api/room.js';

export default {
  props: { roomId: String },
  emits: ['availability'],
  data: () => ({ state: '', message: '' }),
  computed: {
    retrying() { return this.state === 'reconnecting'; },
    denied() { return this.state === 'denied'; },
    notice() {
      if (this.denied) return '无法继续本局';
      if (this.retrying) return '连接中断，正在重连';
      return this.state === 'connecting' ? '正在连接房间' : '';
    }
  },
  mounted() {
    gameSocket.on('CONNECTION_STATUS', this.update);
    this.update(gameSocket.getConnectionStatus());
  },
  beforeUnmount() {
    gameSocket.off('CONNECTION_STATUS', this.update);
  },
  methods: {
    update(status) {
      if (status.roomId !== this.roomId) return;
      this.state = status.state;
      this.message = status.message || '请返回大厅重新加入。';
      this.$emit('availability', this.state === 'connected');
    },
    retry() {
      gameSocket.retryNow();
    },
    exitRoom() {
      if (!this.denied && this.roomId) leaveRoom(this.roomId).catch(() => {});
      gameSocket.close();
      uni.reLaunch({ url: '/pages/index/index' });
    }
  }
};
</script>

<style scoped>
.network-mask { position: fixed; inset: 0; z-index: 30000; display: flex; align-items: center; justify-content: center; background: rgba(13, 28, 51, .55); }
.network-card { box-sizing: border-box; padding: 24px; width: 88vw; max-width: 348px; color: #183546; border-radius: 22px; background: #fff; text-align: center; box-shadow: 0 14px 46px rgba(13, 28, 51, .22); }
.network-heading { display: block; font-size: 20px; font-weight: 800; }
.network-detail { display: block; margin: 8px 0 20px; font-size: 14px; color: #49616c; }
.network-action { line-height: 44px; font-weight: 700; font-size: 16px; background: #067758; color: white; border-radius: 24px; }
.network-action:active { transform: translateY(1px); }
.network-action::after { border: 0; }
.network-secondary { background: #eef4f6; color: #2d4858; margin-top: 8px; }
</style>

/**
 * 房间模块 API 接口 (文档第 2 节)
 */
import request from '../utils/request.js';

/**
 * 2.1 创建房间
 * @param {Object} data { gameCode: 'draw', roomName, maxPlayers, roundCount }
 */
export const createRoom = (data) => {
  return request({
    url: '/room/create',
    method: 'POST',
    isJsonBody: true, // 特别标明：使用 JSON 请求体
    data
  });
};

/**
 * 2.2 加入房间
 * @param {string} roomCode 6位数字房间码
 */
export const joinRoom = (roomCode) => {
  return request({
    url: '/room/join',
    method: 'POST',
    isJsonBody: true, // 特别标明：使用 JSON 请求体
    data: { roomCode }
  });
};

/**
 * 2.3 离开房间
 * @param {string} roomId 房间 ID
 */
export const leaveRoom = (roomId) => {
  return request({
    url: `/room/leave/${roomId}`,
    method: 'POST'
  });
};

/**
 * 2.4 开始房间游戏
 * @param {string} roomId 房间 ID
 */
export const startRoomGame = (roomId) => {
  return request({
    url: `/room/start`,
    method: 'POST',
    data: { roomId }
  });
};

/**
 * 2.5 查询我的房间
 */
export const getMyRoom = () => {
  return request({
    url: '/room/my',
    method: 'GET'
  });
};

/**
 * 2.6 查询房间详情
 * @param {string} roomId 房间 ID
 */
export const getRoomInfo = (roomId) => {
  return request({
    url: `/room/info/${roomId}`,
    method: 'GET'
  });
};

/**
 * 2.7 查询公开房间
 * @param {string} gameCode 游戏标识 (默认 'draw')
 * @param {number} page 页码
 * @param {number} size 每页数量
 */
export const getPublicRooms = (gameCode = 'draw', page = 1, size = 20) => {
  return request({
    url: '/room/public',
    method: 'GET',
    data: { gameCode, page, size }
  });
};

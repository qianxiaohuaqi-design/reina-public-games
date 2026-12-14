/**
 * 5. 通用游戏接口 /game
 */
import request from '../utils/request.js';

/**
 * 5.1 获取游戏列表
 * @param {string} schoolId 学校 ID
 */
export const getGameList = (schoolId) => {
  return request({
    url: '/game/list',
    method: 'GET',
    data: { schoolId }
  });
};

/**
 * 5.2 获取游戏详情
 * @param {string} id 游戏 ID
 */
export const getGameById = (id) => {
  return request({
    url: '/game/getGameById',
    method: 'GET',
    data: { id }
  });
};

/**
 * 5.3 创建游戏记录
 * @param {string} gameId 游戏 ID
 */
export const startGameRecord = (gameId) => {
  return request({
    url: '/game/start',
    method: 'POST',
    data: { gameId }
  });
};

/**
 * 5.4 提交游戏成绩
 * @param {string} recordId 游戏记录 ID
 * @param {number} score 分数
 */
export const submitGameScore = (recordId, score) => {
  return request({
    url: '/game/submit',
    method: 'POST',
    data: { recordId, score }
  });
};

/**
 * 5.5 获取游戏排行榜
 * @param {string} gameId 游戏 ID
 * @param {number} limit 条数
 */
export const getGameRanking = (gameId, limit = 10) => {
  return request({
    url: '/game/ranking',
    method: 'GET',
    data: { gameId, limit }
  });
};

/**
 * 5.6 获取我的游戏记录
 * @param {string} gameId 游戏 ID
 */
export const getMyGameRecords = (gameId) => {
  return request({
    url: '/game/myRecords',
    method: 'GET',
    data: { gameId }
  });
};

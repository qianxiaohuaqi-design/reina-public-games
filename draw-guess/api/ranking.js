/**
 * 4. 排行榜接口 /ranking
 */
import request from '../utils/request.js';

export const getTopRanking = (type = 'score', limit = 20) => {
  return request({
    url: '/ranking/top',
    method: 'GET',
    data: { gameCode: 'draw', type, limit }
  });
};

export const getMyRanking = (type = 'score') => {
  return request({
    url: '/ranking/my',
    method: 'GET',
    data: { gameCode: 'draw', type }
  });
};

/**
 * 6. 游戏用户接口 /game-user
 */
import request from '../utils/request.js';

export const getGameUserInfo = (gameCode = 'draw') => {
  return request({
    url: '/game-user/info',
    method: 'GET',
    data: { gameCode }
  });
};

export const updateUserProfile = ({ userName, avatarUrl }) => {
  return request({
    url: '/game-user/profile',
    method: 'PUT',
    data: { userName, avatarUrl }
  });
};

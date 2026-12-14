/**
 * 3. 画猜辅助与画作持久层接口 /draw
 */
import request from '../utils/request.js';

export const getRandomWords = (count = 4, category = '', mode = 'classic') => {
  return request({
    url: '/draw/words/random',
    method: 'GET',
    data: { count, category, mode }
  });
};

export const getWordCategories = () => {
  return request({
    url: '/draw/words/categories',
    method: 'GET'
  });
};

export const getMyPaintings = (page = 1, size = 30) => {
  return request({
    url: '/draw/paintings/my',
    method: 'GET',
    data: { page, size }
  });
};

export const getFavorites = (page = 1, size = 12) => request({
  url: '/draw/favorites',
  method: 'GET',
  data: { page, size }
});

export const setPaintingFavorite = (paintId, favorite) => request({
  url: `/draw/paintings/${encodeURIComponent(paintId)}/favorite`,
  method: favorite ? 'POST' : 'DELETE'
});

export const savePainting = (payload) => {
  return request({
    url: '/draw/paintings',
    method: 'POST',
    data: payload
  });
};

export const likePainting = (paintId) => {
  return request({
    url: `/draw/paintings/${encodeURIComponent(paintId)}/like`,
    method: 'POST'
  });
};

export const deletePainting = (paintId) => {
  return request({
    url: `/draw/paintings/${encodeURIComponent(paintId)}`,
    method: 'DELETE'
  });
};

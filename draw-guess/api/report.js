/**
 * 7. 画作举报接口 /report
 */
import request from '../utils/request.js';

/**
 * 7.1 举报画作
 * @param {Object} params { roomId, paintId, painterUid, reasonType, reasonText } 对局举报传 roomId，作品举报传 paintId
 */
export const reportPaint = (params) => {
  return request({
    url: '/report/paint',
    method: 'POST',
    data: params
  });
};

/**
 * 7.2 查询举报列表 (管理员)
 */
export const getReportList = (status = 0, page = 1, size = 20) => {
  return request({
    url: '/report/list',
    method: 'GET',
    data: { status, page, size }
  });
};

/**
 * 7.3 处理举报 (管理员)
 */
export const handleReport = (reportId, action, handleResult) => {
  return request({
    url: '/report/handle',
    method: 'POST',
    data: { reportId, action, handleResult }
  });
};

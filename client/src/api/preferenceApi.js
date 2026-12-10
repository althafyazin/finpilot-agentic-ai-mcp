import axiosInstance from './axiosInstance';

/**
 * API client for User Financial Preferences & Memory (Phase 17).
 */
const preferenceApi = {
  getPreferences: () => axiosInstance.get('/user/preferences'),
  updatePreferences: (data) => axiosInstance.put('/user/preferences', data),
  clearPreferences: () => axiosInstance.delete('/user/preferences'),
};

export default preferenceApi;

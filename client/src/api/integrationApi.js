import api from './axiosInstance';

const integrationApi = {
  getGoogleStatus: () => api.get('/integrations/google/status'),
  getGoogleAuthUrl: () => api.get('/integrations/google/auth-url'),
  handleGoogleCallback: (code) => api.post('/integrations/google/callback', { code }),
  disconnectGoogle: () => api.post('/integrations/google/disconnect'),
};

export default integrationApi;


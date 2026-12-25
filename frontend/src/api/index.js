import http from './http';

export const authApi = {
  authorizeUrl: () => http.get('/auth/feishu/authorize'),
  me: () => http.get('/auth/me'),
  logout: () => http.post('/auth/logout'),
};

export const positionApi = {
  list: (status) => http.get('/positions', { params: { status } }),
  create: (data) => http.post('/positions', data),
  update: (id, data) => http.put(`/positions/${id}`, data),
  publish: (id) => http.post(`/positions/${id}/publish`),
  close: (id) => http.post(`/positions/${id}/close`),
};

export const candidateApi = {
  list: (params) => http.get('/candidates', { params }),
  detail: (id) => http.get(`/candidates/${id}`),
  transition: (id, toStage, remark) => http.post(`/candidates/${id}/stage`, { toStage, remark }),
  assignPosition: (id, positionId) => http.post(`/candidates/${id}/assign-position`, { positionId }),
  // 简历库手动编辑/校准 AI 提取字段（REQ-007/008）
  updateProfile: (id, data) => http.put(`/candidates/${id}/profile`, data),
};

export const resumeApi = {
  upload: (formData) => http.post('/resumes/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  patchPhone: (id, phone) => http.post(`/resumes/${id}/patch-phone`, { phone }),
  reparse: (id) => http.post(`/resumes/${id}/reparse`),
  myReferrals: () => http.get('/resumes/my-referrals'),
};

export const interviewApi = {
  list: (view) => http.get('/interviews', { params: { view } }),
  arrange: (data) => http.post('/interviews', data),
  submitFeedback: (id, data) => http.post(`/interviews/${id}/feedback`, data),
  revert: (id, reason) => http.post(`/interviews/${id}/revert`, { reason }),
};

export const offerApi = {
  list: () => http.get('/offers'),
  issue: (data) => http.post('/offers', data),
  recordResult: (id, data) => http.post(`/offers/${id}/result`, data),
  sendEmail: (id) => http.post(`/offers/${id}/send-email`),
  retryEmail: (id) => http.post(`/offers/${id}/email/retry`),
};

export const mailApi = {
  list: () => http.get('/mail-tasks'),
  detail: (id) => http.get(`/mail-tasks/${id}`),
  retryItem: (taskId, itemId) => http.post(`/mail-tasks/${taskId}/items/${itemId}/retry`),
  run: () => http.post('/mail-tasks/run'),
};

export const userApi = {
  list: (role) => http.get('/users', { params: { role } }),
  updateRole: (id, role) => http.put(`/users/${id}/role`, { role }),
};

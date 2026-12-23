/** 角色菜单（对齐原型 ROLE_MENUS；前端隐藏仅为体验层，服务端强制校验） */
export const ROLE_MENUS = {
  ADMIN: [
    ['positions', '职位管理'],
    ['resumes', '简历库'],
    ['unassigned', '待分配职位'],
    ['interviews', '面试安排'],
    ['offers', 'Offer 管理'],
    ['mail', '邮件拉取记录'],
    ['users', '用户管理'],
  ],
  HR: [
    ['positions', '职位管理'],
    ['resumes', '简历库'],
    ['unassigned', '待分配职位'],
    ['interviews', '面试安排'],
    ['offers', 'Offer 管理'],
    ['mail', '邮件拉取记录'],
  ],
  INTERVIEWER: [['myInterviews', '我的面试']],
  EMPLOYEE: [['referral', '员工内推']],
};

export const STAGE_LABELS = {
  PENDING_ASSIGN: '待分配职位',
  PENDING_SCREEN: '待筛选',
  INITIAL_SCREEN: '初筛',
  INTERVIEW: '面试',
  OFFER: 'Offer',
  ONBOARDED: '入职',
  REJECTED: '淘汰',
  DROPPED: '放弃',
};

export const CHANNEL_LABELS = {
  EMAIL: '邮箱投递',
  HR_UPLOAD: 'HR 上传',
  EMPLOYEE_REFERRAL: '员工内推',
};

export const SOURCE_OPTIONS = ['BOSS直聘', '内推', '官网', '邮箱投递', '猎聘'];

export const INTERVIEW_MODE_LABELS = { ONLINE: '线上', OFFLINE: '线下', PHONE: '电话' };

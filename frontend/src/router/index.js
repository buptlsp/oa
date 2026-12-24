import { createRouter, createWebHistory } from 'vue-router';
import { useUserStore } from '../store/user';

const routes = [
  { path: '/login', name: 'login', component: () => import('../views/Login.vue'), meta: { public: true } },
  { path: '/forbidden', name: 'forbidden', component: () => import('../views/Forbidden.vue'), meta: { public: true } },
  {
    path: '/',
    component: () => import('../views/Layout.vue'),
    children: [
      { path: '', redirect: '/positions' }, // 默认落地页由 beforeEach 按角色调整（员工→referral）
      { path: 'positions', name: 'positions', component: () => import('../views/Positions.vue'), meta: { menuKey: 'positions', title: '职位管理' } },
      { path: 'resumes', name: 'resumes', component: () => import('../views/Resumes.vue'), meta: { menuKey: 'resumes', title: '简历库' } },
      { path: 'candidates/:id', name: 'candidateDetail', component: () => import('../views/CandidateDetail.vue'), meta: { menuKey: 'resumes', title: '候选人详情' } },
      { path: 'unassigned', name: 'unassigned', component: () => import('../views/Unassigned.vue'), meta: { menuKey: 'unassigned', title: '待分配职位' } },
      { path: 'interviews', name: 'interviews', component: () => import('../views/Interviews.vue'), meta: { menuKey: 'interviews', title: '面试安排' } },
      { path: 'myInterviews', name: 'myInterviews', component: () => import('../views/MyInterviews.vue'), meta: { menuKey: 'myInterviews', title: '我的面试' } },
      { path: 'offers', name: 'offers', component: () => import('../views/Offers.vue'), meta: { menuKey: 'offers', title: 'Offer 管理' } },
      { path: 'mail', name: 'mail', component: () => import('../views/MailTasks.vue'), meta: { menuKey: 'mail', title: '邮件拉取记录' } },
      { path: 'referral', name: 'referral', component: () => import('../views/Referral.vue'), meta: { menuKey: 'referral', title: '员工内推' } },
      { path: 'users', name: 'users', component: () => import('../views/Users.vue'), meta: { menuKey: 'users', title: '用户管理' } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach(async (to) => {
  const store = useUserStore();
  if (to.meta.public) return true;
  if (!store.loaded) {
    try {
      await store.fetchMe();
    } catch (e) {
      return { path: '/login' };
    }
  }
  if (!store.user) return { path: '/login' };
  // 角色默认落地页：员工/面试官无权访问职位管理，落到各自可用页，避免默认落地到无权限页
  if (to.path === '/positions') {
    if (store.user.role === 'EMPLOYEE') return { path: '/referral' };
    if (store.user.role === 'INTERVIEWER') return { path: '/myInterviews' };
  }
  const menuKey = to.meta.menuKey;
  if (menuKey && !store.hasMenu(menuKey)) {
    return { path: '/forbidden' };
  }
  return true;
});

export default router;

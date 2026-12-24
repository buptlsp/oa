import { defineStore } from 'pinia';
import { authApi } from '../api';

export const useUserStore = defineStore('user', {
  state: () => ({
    user: null,
    menus: [],
    loaded: false,
  }),
  getters: {
    isAdmin: (s) => s.user?.role === 'ADMIN',
    isHr: (s) => s.user?.role === 'HR',
    isInterviewer: (s) => s.user?.role === 'INTERVIEWER',
    isEmployee: (s) => s.user?.role === 'EMPLOYEE',
  },
  actions: {
    async fetchMe() {
      const data = await authApi.me();
      this.user = data.user;
      this.menus = data.menus || [];
      this.loaded = true;
      return data;
    },
    hasMenu(key) {
      return this.menus.some((m) => m[0] === key);
    },
    async logout() {
      await authApi.logout();
      this.user = null;
      this.menus = [];
      this.loaded = false;
    },
  },
});

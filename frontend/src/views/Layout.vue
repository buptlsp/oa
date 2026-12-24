<template>
  <el-container class="layout">
    <el-aside width="200px" class="aside">
      <div class="logo">OA 招聘管理</div>
      <el-menu :default-active="activeMenu" background-color="#001529" text-color="#c0c4cc" active-text-color="#fff">
        <el-menu-item v-for="m in store.menus" :key="m[0]" :index="m[0]" @click="go(m[0])">
          {{ m[1] }}
        </el-menu-item>
      </el-menu>
    </el-aside>
    <el-container>
      <el-header class="header">
        <span class="page-title">{{ pageTitle }}</span>
        <div class="user-box">
          <span class="role-tag">{{ roleLabel }}</span>
          <span>{{ store.user?.name }}</span>
          <el-button link type="primary" @click="onLogout">退出</el-button>
        </div>
      </el-header>
      <el-main class="main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessageBox } from 'element-plus';
import { useUserStore } from '../store/user';

const store = useUserStore();
const route = useRoute();
const router = useRouter();

const activeMenu = computed(() => route.meta.menuKey || '');
const pageTitle = computed(() => route.meta.title || '招聘流程管理');
const roleLabel = computed(() => {
  const map = { ADMIN: '管理员', HR: 'HR', INTERVIEWER: '面试官', EMPLOYEE: '员工' };
  return map[store.user?.role] || store.user?.role;
});

function go(key) {
  router.push({ name: key });
}

async function onLogout() {
  await ElMessageBox.confirm('确认退出登录？', '提示', { type: 'warning' });
  await store.logout();
  router.push('/login');
}
</script>

<style scoped>
.layout { height: 100vh; }
.aside { background: #001529; }
.logo { color: #fff; font-weight: 600; padding: 18px 16px; font-size: 15px; }
.header {
  display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid #e4e7ed; background: #fff;
}
.page-title { font-size: 16px; font-weight: 600; }
.user-box { display: flex; align-items: center; gap: 10px; }
.role-tag { color: #409eff; font-size: 13px; }
.main { background: #f5f7fa; }
</style>

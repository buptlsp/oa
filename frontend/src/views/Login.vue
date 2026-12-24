<template>
  <div class="login-page">
    <el-card class="login-card">
      <h2>OA 人事系统</h2>
      <p class="subtitle">招聘流程管理</p>
      <p class="tip">简历多渠道入库 · 面试评分闭环 · Offer 全流程跟踪</p>
      <el-button type="primary" size="large" :loading="loading" @click="onLogin">
        飞书登录
      </el-button>
      <p class="note">登录后按角色进入对应工作台（管理员/HR 招聘管理 · 面试官我的面试 · 员工内推）</p>
    </el-card>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { ElMessage } from 'element-plus';
import { authApi } from '../api';

const loading = ref(false);

async function onLogin() {
  loading.value = true;
  try {
    const data = await authApi.authorizeUrl();
    window.location.href = data.url;
  } catch (e) {
    loading.value = false;
    ElMessage.error('获取飞书登录链接失败，请检查服务配置');
  }
}
</script>

<style scoped>
.login-page {
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f7fa;
}
.login-card {
  width: 420px;
  text-align: center;
  padding: 24px 8px;
}
.subtitle { color: #666; margin: 4px 0 12px; }
.tip { color: #909399; font-size: 13px; margin-bottom: 24px; }
.note { color: #c0c4cc; font-size: 12px; margin-top: 16px; }
</style>

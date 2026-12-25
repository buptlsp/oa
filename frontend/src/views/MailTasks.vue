<template>
  <div>
    <div class="toolbar">
      <h3>邮件拉取记录（hr@kookapp.cn）</h3>
      <el-button type="primary" :loading="running" @click="run">立即拉取</el-button>
    </div>
    <el-alert type="info" :closable="false" title="拉取失败可见可重试、幂等不重复建简历（REQ-003/016）。" style="margin-bottom: 16px" />
    <el-table :data="tasks" border stripe>
      <el-table-column prop="startedAt" label="开始时间" width="170">
        <template #default="{ row }">{{ fmt(row.startedAt) }}</template>
      </el-table-column>
      <el-table-column prop="finishedAt" label="结束时间" width="170">
        <template #default="{ row }">{{ fmt(row.finishedAt) }}</template>
      </el-table-column>
      <el-table-column label="状态" width="130">
        <template #default="{ row }">
          <el-tag :type="taskStatusType(row.status)">{{ taskStatusLabel(row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="errorMessage" label="失败原因" min-width="200" show-overflow-tooltip />
      <el-table-column prop="totalMails" label="邮件数" width="80" />
      <el-table-column prop="successCount" label="成功" width="80" />
      <el-table-column prop="failCount" label="失败" width="80" />
      <el-table-column label="操作" width="100">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="openDetail(row)">明细</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="detail.visible" title="拉取任务明细" width="760px">
      <el-table :data="detail.items" size="small" border max-height="480">
        <el-table-column prop="subject" label="邮件主题" min-width="180" show-overflow-tooltip />
        <el-table-column prop="fromAddr" label="发件人" width="150" show-overflow-tooltip />
        <el-table-column prop="attachmentName" label="附件" width="120" />
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="itemStatusType(row.status)">{{ itemStatusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="errorMessage" label="失败原因" min-width="150" show-overflow-tooltip />
        <el-table-column label="操作" width="90">
          <template #default="{ row }">
            <el-button
              v-if="['DOWNLOAD_FAILED', 'PARSE_FAILED', 'IMPORT_FAILED'].includes(row.status)"
              link type="warning" size="small"
              @click="retry(row)"
            >重试</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { mailApi } from '../api';

const tasks = ref([]);
const running = ref(false);
const detail = reactive({ visible: false, taskId: null, items: [] });
const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

const taskStatusLabel = (s) => ({ RUNNING: '执行中', SUCCESS: '成功', PARTIAL_FAILED: '部分失败', FAILED: '失败' }[s] || s);
const taskStatusType = (s) => (s === 'SUCCESS' ? 'success' : s === 'RUNNING' ? 'primary' : s === 'PARTIAL_FAILED' ? 'warning' : 'danger');
const itemStatusLabel = (s) =>
  ({ SUCCESS: '成功', DUPLICATE: '重复(幂等)', NO_ATTACHMENT: '无附件', DOWNLOAD_FAILED: '下载失败', PARSE_FAILED: '解析失败', IMPORT_FAILED: '导入失败' }[s] || s);
const itemStatusType = (s) => (s === 'SUCCESS' || s === 'DUPLICATE' ? 'success' : s === 'NO_ATTACHMENT' ? 'info' : 'danger');

async function load() {
  tasks.value = await mailApi.list();
}
async function run() {
  running.value = true;
  try {
    await mailApi.run();
    ElMessage.success('拉取任务已执行');
    await load();
  } finally {
    running.value = false;
  }
}
async function openDetail(row) {
  const data = await mailApi.detail(row.id);
  detail.taskId = row.id;
  detail.items = data.items || [];
  detail.visible = true;
}
async function retry(row) {
  await mailApi.retryItem(detail.taskId, row.id);
  ElMessage.success('重试完成');
  const data = await mailApi.detail(detail.taskId);
  detail.items = data.items || [];
}
onMounted(load);
</script>
<style scoped>
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
</style>

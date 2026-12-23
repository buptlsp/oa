<template>
  <div>
    <el-alert type="info" :closable="false" title="邮箱投递未自动匹配到职位的简历在此展示，HR 指定发布中职位后进入待筛选（REQ-004）。" style="margin-bottom: 16px" />
    <el-table :data="rows" border stripe>
      <el-table-column prop="name" label="姓名" width="120">
        <template #default="{ row }">{{ row.name || '待补全' }}</template>
      </el-table-column>
      <el-table-column prop="phoneMasked" label="手机号（掩码）" width="140">
        <template #default="{ row }"><span v-if="row.phoneMasked">🔒 {{ row.phoneMasked }}</span><el-tag v-else type="warning" size="small">待补录</el-tag></template>
      </el-table-column>
      <el-table-column label="渠道" width="110">
        <template #default="{ row }">{{ CHANNEL_LABELS[row.channel] || row.channel }}</template>
      </el-table-column>
      <el-table-column prop="source" label="招聘来源" width="110" />
      <el-table-column prop="updatedAt" label="入库时间" width="160">
        <template #default="{ row }">{{ fmt(row.updatedAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="180">
        <template #default="{ row }">
          <el-button type="primary" size="small" @click="openAssign(row)">指定职位</el-button>
          <el-button link type="info" size="small" @click="goDetail(row)">详情</el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!rows.length" description="暂无待分配简历" />

    <el-dialog v-model="assign.visible" title="指定发布中职位" width="420px">
      <p class="tip">候选人：{{ assign.row?.name || '未命名' }}（{{ assign.row?.phoneMasked || '待补录' }}）</p>
      <el-select v-model="assign.positionId" placeholder="选择发布中职位" style="width: 100%">
        <el-option v-for="p in publishedPositions" :key="p.id" :label="`${p.name}（${p.code}）`" :value="Number(p.id)" />
      </el-select>
      <div class="dialog-footer">
        <el-button @click="assign.visible = false">取消</el-button>
        <el-button type="primary" @click="doAssign">指定并进入待筛选</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { candidateApi, positionApi } from '../api';
import { CHANNEL_LABELS } from '../utils/roleMenus';

const router = useRouter();
const rows = ref([]);
const publishedPositions = ref([]);
const assign = reactive({ visible: false, row: null, positionId: null });
const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

async function load() {
  const data = await candidateApi.list({ stage: 'PENDING_ASSIGN', pageSize: 100 });
  rows.value = data.items;
}
function openAssign(row) {
  assign.row = row;
  assign.positionId = null;
  assign.visible = true;
}
async function doAssign() {
  if (!assign.positionId) return ElMessage.warning('请选择发布中职位');
  await candidateApi.assignPosition(assign.row.id, assign.positionId);
  ElMessage.success('已指定，进入待筛选');
  assign.visible = false;
  load();
}
function goDetail(row) {
  router.push({ name: 'candidateDetail', params: { id: row.id } });
}
onMounted(async () => {
  await load();
  publishedPositions.value = (await positionApi.list('PUBLISHED')) || [];
});
</script>
<style scoped>
.tip { color: #606266; margin-bottom: 12px; }
</style>

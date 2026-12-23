<template>
  <div>
    <div class="toolbar">
      <el-radio-group v-model="statusFilter" @change="load">
        <el-radio-button label="">全部</el-radio-button>
        <el-radio-button label="DRAFT">草稿</el-radio-button>
        <el-radio-button label="PUBLISHED">发布中</el-radio-button>
        <el-radio-button label="CLOSED">已关闭</el-radio-button>
      </el-radio-group>
      <el-button type="primary" @click="openCreate">新建职位</el-button>
    </div>
    <el-table :data="rows" border stripe>
      <el-table-column prop="code" label="职位编号" width="120" />
      <el-table-column prop="name" label="职位名称" min-width="160" />
      <el-table-column prop="department" label="部门" width="120" />
      <el-table-column prop="headcount" label="招聘人数" width="90" />
      <el-table-column label="状态" width="90">
        <template #default="{ row }"><el-tag :type="statusType(row.status)">{{ statusLabel(row.status) }}</el-tag></template>
      </el-table-column>
      <el-table-column label="面试轮次" width="110">
        <template #default="{ row }">{{ row.rounds.map((r) => `第${r.roundNo}轮`).join(' / ') || '未配置' }}</template>
      </el-table-column>
      <el-table-column prop="publishedAt" label="发布时间" width="160">
        <template #default="{ row }">{{ fmt(row.publishedAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="220" fixed="right">
        <template #default="{ row }">
          <el-button v-if="row.status === 'DRAFT'" link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
          <el-button v-if="row.status === 'DRAFT'" link type="success" size="small" @click="publish(row)">发布</el-button>
          <el-button v-if="row.status === 'PUBLISHED'" link type="warning" size="small" @click="close(row)">关闭</el-button>
          <el-button link type="info" size="small" @click="openDetail(row)">详情</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="dialog.visible" :title="dialog.mode === 'create' ? '新建职位' : '编辑职位'" width="640px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="职位编号" required><el-input v-model="form.code" :disabled="dialog.mode === 'edit'" /></el-form-item>
        <el-form-item label="职位名称" required><el-input v-model="form.name" /></el-form-item>
        <el-form-item label="部门"><el-input v-model="form.department" /></el-form-item>
        <el-form-item label="招聘人数"><el-input-number v-model="form.headcount" :min="1" /></el-form-item>
        <el-form-item label="关键词"><el-input v-model="form.keywords" placeholder="邮箱职位匹配别名，逗号分隔" /></el-form-item>
        <el-form-item label="职位描述"><el-input v-model="form.description" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="面试轮次">
          <div class="rounds">
            <div v-for="(r, i) in form.rounds" :key="i" class="round-row">
              <span class="round-no">第 {{ i + 1 }} 轮</span>
              <el-input v-model="r.roundName" placeholder="轮次名称，如 一面" style="width: 140px" />
              <el-select v-model="r.interviewerUserIds" multiple placeholder="可选面试官（≤5 人）" style="width: 260px" clearable>
                <el-option v-for="u in interviewerOptions" :key="u.id" :label="u.name" :value="Number(u.id)" />
              </el-select>
              <el-button v-if="form.rounds.length > 1" link type="danger" @click="removeRound(i)">删除</el-button>
            </div>
            <el-button v-if="form.rounds.length < 5" link type="primary" @click="addRound">+ 添加轮次</el-button>
          </div>
        </el-form-item>
      </el-form>
      <div class="dialog-footer">
        <el-button @click="dialog.visible = false">取消</el-button>
        <el-button type="primary" @click="save">保存</el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="detail.visible" title="职位详情" width="560px">
      <el-descriptions :column="2" border>
        <el-descriptions-item label="编号">{{ detail.row.code }}</el-descriptions-item>
        <el-descriptions-item label="状态">{{ statusLabel(detail.row.status) }}</el-descriptions-item>
        <el-descriptions-item label="名称">{{ detail.row.name }}</el-descriptions-item>
        <el-descriptions-item label="部门">{{ detail.row.department }}</el-descriptions-item>
        <el-descriptions-item label="招聘人数">{{ detail.row.headcount }}</el-descriptions-item>
        <el-descriptions-item label="关键词">{{ detail.row.keywords || '-' }}</el-descriptions-item>
      </el-descriptions>
      <h4>面试轮次配置</h4>
      <el-table :data="detail.row.rounds" size="small">
        <el-table-column prop="roundNo" label="轮次" width="60" />
        <el-table-column prop="roundName" label="名称" width="120" />
        <el-table-column label="可选面试官">
          <template #default="{ row }">{{ row.interviewers.map((i) => i.name).join('、') || '未配置' }}</template>
        </el-table-column>
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { positionApi, userApi } from '../api';

const statusFilter = ref('');
const rows = ref([]);
const interviewerOptions = ref([]);
const dialog = ref({ visible: false, mode: 'create', row: null });
const form = ref({ code: '', name: '', department: '', headcount: 1, keywords: '', description: '', rounds: [] });
const detail = ref({ visible: false, row: {} });

const STATUS_LABELS = { DRAFT: '草稿', PUBLISHED: '发布中', CLOSED: '已关闭' };
const statusLabel = (s) => STATUS_LABELS[s] || s;
const statusType = (s) => (s === 'DRAFT' ? 'info' : s === 'PUBLISHED' ? 'success' : 'danger');
const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

function addRound() {
  form.value.rounds.push({ roundNo: form.value.rounds.length + 1, roundName: '', interviewerUserIds: [] });
}
function removeRound(i) {
  form.value.rounds.splice(i, 1);
  form.value.rounds.forEach((r, idx) => (r.roundNo = idx + 1));
}
function openCreate() {
  dialog.value = { visible: true, mode: 'create' };
  form.value = { code: '', name: '', department: '', headcount: 1, keywords: '', description: '', rounds: [] };
  addRound();
}
function openEdit(row) {
  dialog.value = { visible: true, mode: 'edit', row };
  form.value = {
    code: row.code,
    name: row.name,
    department: row.department,
    headcount: row.headcount,
    keywords: row.keywords || '',
    description: row.description || '',
    rounds: row.rounds.map((r) => ({ roundNo: r.roundNo, roundName: r.roundName || '', interviewerUserIds: r.interviewers.map((i) => Number(i.id)) })),
  };
  if (form.value.rounds.length === 0) addRound();
}
function openDetail(row) {
  detail.value = { visible: true, row };
}
async function save() {
  if (!form.value.code || !form.value.name) return ElMessage.warning('职位编号与名称必填');
  const data = {
    code: form.value.code,
    name: form.value.name,
    department: form.value.department,
    headcount: form.value.headcount,
    keywords: form.value.keywords,
    description: form.value.description,
    rounds: form.value.rounds.map((r) => ({ roundNo: r.roundNo, roundName: r.roundName, interviewerUserIds: r.interviewerUserIds })),
  };
  if (dialog.value.mode === 'create') await positionApi.create(data);
  else await positionApi.update(dialog.value.row.id, data);
  ElMessage.success('保存成功');
  dialog.value.visible = false;
  load();
}
async function publish(row) {
  await ElMessageBox.confirm(`确认发布职位「${row.name}」？发布后可作为邮箱投递匹配与内推目标。`, '提示');
  await positionApi.publish(row.id);
  ElMessage.success('已发布');
  load();
}
async function close(row) {
  await ElMessageBox.confirm(`确认关闭职位「${row.name}」？关闭后不再接收新简历，存量候选人继续流转。`, '提示');
  await positionApi.close(row.id);
  ElMessage.success('已关闭');
  load();
}
async function load() {
  rows.value = await positionApi.list(statusFilter.value || undefined);
}
onMounted(async () => {
  await load();
  interviewerOptions.value = await userApi.list('INTERVIEWER');
});
</script>

<style scoped>
.toolbar { display: flex; justify-content: space-between; margin-bottom: 16px; }
.rounds { width: 100%; }
.round-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.round-no { width: 56px; color: #606266; font-size: 13px; }
</style>

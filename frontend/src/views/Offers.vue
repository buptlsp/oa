<template>
  <div>
    <div class="toolbar">
      <h3>Offer 管理（全部轮次评分达标后才可发放）</h3>
      <el-button type="success" @click="openIssue">发放 Offer</el-button>
    </div>
    <el-table :data="rows" border stripe>
      <el-table-column label="候选人" width="120">
        <template #default="{ row }">{{ row.candidateName || '未命名' }}</template>
      </el-table-column>
      <el-table-column label="职位" min-width="130">
        <template #default="{ row }">{{ row.position?.name || '-' }}</template>
      </el-table-column>
      <el-table-column prop="salaryRange" label="薪酬范围" width="120" />
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag :type="row.status === 'ACCEPTED' ? 'success' : row.status === 'REJECTED' ? 'danger' : 'primary'">
            {{ row.status === 'ACCEPTED' ? '已接受' : row.status === 'REJECTED' ? '已拒绝' : '已发放' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="issuedAt" label="发放时间" width="160">
        <template #default="{ row }">{{ fmt(row.issuedAt) }}</template>
      </el-table-column>
      <el-table-column label="Offer 邮件" min-width="200">
        <template #default="{ row }">
          <template v-for="e in row.emails" :key="e.id">
            <el-tag size="small" :type="e.status === 'SENT' ? 'success' : e.status === 'FAILED' ? 'danger' : 'info'">
              {{ e.status === 'SENT' ? '已发送' : e.status === 'FAILED' ? '发送失败' : '未发送' }}
            </el-tag>
            <el-button v-if="e.status !== 'SENT'" link type="primary" size="small" @click="send(row)">发送</el-button>
            <el-button v-if="e.status === 'FAILED'" link type="warning" size="small" @click="retry(row)">重试</el-button>
          </template>
          <span v-if="!row.emails.length" class="tip-text">候选人无邮箱，不可发送</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140">
        <template #default="{ row }">
          <el-button v-if="row.status === 'ISSUED'" link type="primary" size="small" @click="openResult(row)">记录结果</el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!rows.length" description="暂无 Offer" />

    <el-dialog v-model="issue.visible" title="发放 Offer" width="460px">
      <el-form label-width="90px">
        <el-form-item label="候选人" required>
          <el-select v-model="issue.candidateId" filterable style="width: 100%">
            <el-option v-for="c in offerCandidates" :key="c.id" :label="`${c.name || '未命名'}（${c.position?.name || ''}）`" :value="Number(c.id)" />
          </el-select>
        </el-form-item>
        <el-form-item label="薪酬范围"><el-input v-model="issue.salaryRange" placeholder="如 20k-25k" /></el-form-item>
      </el-form>
      <div class="dialog-footer">
        <el-button @click="issue.visible = false">取消</el-button>
        <el-button type="primary" @click="doIssue">发放</el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="result.visible" title="记录 Offer 结果" width="440px">
      <el-form label-width="90px">
        <el-form-item label="结果">
          <el-radio-group v-model="result.result">
            <el-radio label="ACCEPTED">接受</el-radio>
            <el-radio label="REJECTED">拒绝</el-radio>
          </el-radio-group>
          <div class="form-tip">拒绝后候选人将流转至放弃（旁路）；接受后可由 HR 流转入职</div>
        </el-form-item>
        <el-form-item label="备注"><el-input v-model="result.remark" /></el-form-item>
      </el-form>
      <div class="dialog-footer">
        <el-button @click="result.visible = false">取消</el-button>
        <el-button type="primary" @click="doResult">保存</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { candidateApi, offerApi } from '../api';

const rows = ref([]);
const offerCandidates = ref([]);
const issue = reactive({ visible: false, candidateId: null, salaryRange: '' });
const result = reactive({ visible: false, offerId: null, result: 'ACCEPTED', remark: '' });
const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

async function load() {
  rows.value = await offerApi.list();
}
async function loadOfferCandidates() {
  const data = await candidateApi.list({ stage: 'OFFER', pageSize: 100 });
  offerCandidates.value = data.items;
}
async function openIssue() {
  issue.visible = true;
  issue.candidateId = null;
  issue.salaryRange = '';
  await loadOfferCandidates();
}
async function doIssue() {
  if (!issue.candidateId) return ElMessage.warning('请选择候选人');
  await offerApi.issue({ candidateId: issue.candidateId, salaryRange: issue.salaryRange });
  ElMessage.success('Offer 已发放');
  issue.visible = false;
  load();
}
function openResult(row) {
  result.visible = true;
  result.offerId = row.id;
  result.result = 'ACCEPTED';
  result.remark = '';
}
async function doResult() {
  await offerApi.recordResult(result.offerId, { result: result.result, remark: result.remark });
  ElMessage.success('结果已记录');
  result.visible = false;
  load();
}
async function send(row) {
  await offerApi.sendEmail(row.id);
  ElMessage.success('发送完成');
  load();
}
async function retry(row) {
  await offerApi.retryEmail(row.id);
  ElMessage.success('重试完成');
  load();
}
onMounted(load);
</script>
<style scoped>
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.tip-text { color: #c0c4cc; font-size: 12px; }
.form-tip { font-size: 12px; color: #909399; margin-top: 2px; }
</style>

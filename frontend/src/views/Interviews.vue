<template>
  <div>
    <div class="toolbar">
      <h3>面试安排（按职位轮次，面试官限该轮可选集合）</h3>
      <el-button type="primary" @click="openArrange">安排面试</el-button>
    </div>
    <el-table :data="rows" border stripe>
      <el-table-column label="候选人" width="120">
        <template #default="{ row }">{{ row.candidateName || '未命名' }}</template>
      </el-table-column>
      <el-table-column prop="positionName" label="职位" min-width="130" />
      <el-table-column label="轮次" width="110">
        <template #default="{ row }">第 {{ row.roundNo }} 轮{{ row.roundName ? `（${row.roundName}）` : '' }}</template>
      </el-table-column>
      <el-table-column label="面试官" width="110">
        <template #default="{ row }">{{ row.interviewer?.name || '-' }}</template>
      </el-table-column>
      <el-table-column prop="scheduledAt" label="时间" width="160">
        <template #default="{ row }">{{ fmt(row.scheduledAt) }}</template>
      </el-table-column>
      <el-table-column label="方式" width="80">
        <template #default="{ row }">{{ row.modeLabel }}</template>
      </el-table-column>
      <el-table-column label="反馈" width="130">
        <template #default="{ row }">
          <template v-if="row.feedback && !row.feedback.revertedAt">
            <el-tag type="success" size="small">已反馈 {{ row.feedback.score }} 分</el-tag>
          </template>
          <el-tag v-else type="info" size="small">待反馈{{ row.feedback?.revertedAt ? '（已回退）' : '' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120">
        <template #default="{ row }">
          <el-button
            v-if="isAdmin && row.status === 'PENDING_FEEDBACK'"
            link type="primary" size="small"
            @click="openFeedback(row)"
          >提交反馈</el-button>
          <el-button
            v-if="isAdmin && row.status === 'FEEDBACK_SUBMITTED'"
            link type="danger" size="small"
            @click="revert(row)"
          >回退反馈</el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!rows.length" description="暂无面试安排" />

    <el-dialog v-model="arrange.visible" title="安排面试" width="560px">
      <el-form label-width="100px">
        <el-form-item label="候选人" required>
          <el-select v-model="arrange.candidateId" filterable style="width: 100%" @change="onCandidateChange">
            <el-option v-for="c in candidateOptions" :key="c.id" :label="`${c.name || '未命名'}（${c.stageLabel}）`" :value="Number(c.id)" />
          </el-select>
        </el-form-item>
        <el-form-item label="面试轮次" required>
          <el-select v-model="arrange.roundNo" style="width: 100%" @change="onRoundChange">
            <el-option v-for="r in roundOptions" :key="r.roundNo" :label="`第 ${r.roundNo} 轮${r.roundName ? `（${r.roundName}）` : ''}`" :value="r.roundNo" />
          </el-select>
        </el-form-item>
        <el-form-item label="面试官" required>
          <el-select v-model="arrange.interviewerUserId" style="width: 100%">
            <el-option v-for="iv in interviewerOptions" :key="iv.id" :label="iv.name" :value="Number(iv.id)" />
          </el-select>
        </el-form-item>
        <el-form-item label="时间" required>
          <el-date-picker v-model="arrange.scheduledAt" type="datetime" style="width: 100%" />
        </el-form-item>
        <el-form-item label="方式" required>
          <el-select v-model="arrange.mode">
            <el-option label="线上" value="ONLINE" />
            <el-option label="线下" value="OFFLINE" />
            <el-option label="电话" value="PHONE" />
          </el-select>
        </el-form-item>
      </el-form>
      <div class="form-tip">待筛选/初筛候选人安排面试后将自动流转至面试阶段并留痕（REQ-011.2）；下一轮需上一轮评分 ≥ 阈值（默认 3.0）。</div>
      <div class="dialog-footer">
        <el-button @click="arrange.visible = false">取消</el-button>
        <el-button type="primary" :loading="arrange.loading" @click="doArrange">安排</el-button>
      </div>
    
    <el-dialog v-model="fb.visible" title="提交面试反馈（管理员代提交）" width="480px">
      <el-form label-width="90px">
        <el-form-item label="候选人">
          <span>{{ fb.row?.candidateName || '-' }}（第 {{ fb.row?.roundNo }} 轮）</span>
        </el-form-item>
        <el-form-item label="评分" required>
          <el-input-number v-model="fb.score" :min="1" :max="5" :step="0.1" :precision="1" />
          <div class="form-tip">1-5 分，可含一位小数；评分 ≥ 通过阈值（默认 3.0）为该轮通过</div>
        </el-form-item>
        <el-form-item label="评语">
          <el-input v-model="fb.comment" type="textarea" :rows="3" placeholder="面试评价（可选）" />
        </el-form-item>
      </el-form>
      <div class="form-tip">提交后不可自行撤回，仅管理员可回退。</div>
      <div class="dialog-footer">
        <el-button @click="fb.visible = false">取消</el-button>
        <el-button type="primary" :loading="fb.loading" @click="submitFeedback">提交</el-button>
      </div>
    </el-dialog>
</el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { candidateApi, interviewApi, positionApi } from '../api';
import { useUserStore } from '../store/user';

const store = useUserStore();
const isAdmin = computed(() => store.isAdmin);
const rows = ref([]);
const candidateOptions = ref([]);
const roundOptions = ref([]);
const interviewerOptions = ref([]);
const arrange = reactive({ visible: false, candidateId: null, roundNo: null, interviewerUserId: null, scheduledAt: null, mode: 'ONLINE', loading: false });
const fb = reactive({ visible: false, row: null, score: 3, comment: '', loading: false });

const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

async function load() {
  rows.value = await interviewApi.list('manage');
}
async function loadCandidates() {
  const data = await candidateApi.list({ pageSize: 100 });
  candidateOptions.value = data.items.filter((c) => ['PENDING_SCREEN', 'INITIAL_SCREEN', 'INTERVIEW'].includes(c.currentStage) && c.position);
}
async function openArrange() {
  arrange.visible = true;
  arrange.candidateId = null;
  arrange.roundNo = null;
  arrange.interviewerUserId = null;
  arrange.scheduledAt = null;
  await loadCandidates();
}
async function onCandidateChange(id) {
  const candidate = candidateOptions.value.find((c) => Number(c.id) === id);
  const pos = await positionApi.list('PUBLISHED');
  const target = pos.find((p) => Number(p.id) === Number(candidate.position?.id));
  if (target) {
    roundOptions.value = target.rounds;
    arrange.roundNo = null;
    arrange.interviewerUserId = null;
  } else {
    roundOptions.value = [];
  }
}
function onRoundChange() {
  const round = roundOptions.value.find((r) => r.roundNo === arrange.roundNo);
  interviewerOptions.value = round ? round.interviewers : [];
  arrange.interviewerUserId = null;
}
async function doArrange() {
  if (!arrange.candidateId || !arrange.roundNo || !arrange.interviewerUserId || !arrange.scheduledAt) {
    return ElMessage.warning('请完整填写候选人/轮次/面试官/时间');
  }
  arrange.loading = true;
  try {
    await interviewApi.arrange({
      candidateId: arrange.candidateId,
      roundNo: arrange.roundNo,
      interviewerUserId: arrange.interviewerUserId,
      scheduledAt: arrange.scheduledAt.toISOString(),
      mode: arrange.mode,
    });
    ElMessage.success('面试安排成功');
    arrange.visible = false;
    load();
  } finally {
    arrange.loading = false;
  }
}
function openFeedback(row) {
  fb.row = row;
  fb.score = 3;
  fb.comment = '';
  fb.visible = true;
}
async function submitFeedback() {
  if (fb.score < 1 || fb.score > 5) return ElMessage.warning('评分须在 1-5 之间');
  await ElMessageBox.confirm('确认提交反馈？提交后不可自行撤回，仅管理员可回退。', '提示', { type: 'warning' });
  fb.loading = true;
  try {
    await interviewApi.submitFeedback(fb.row.id, { score: fb.score, comment: fb.comment });
    ElMessage.success('反馈已提交');
    fb.visible = false;
    load();
  } finally {
    fb.loading = false;
  }
}
async function revert(row) {
  await ElMessageBox.confirm('确认回退该轮面试反馈？仅管理员可执行，操作将写入审计。', '提示', { type: 'warning' });
  await interviewApi.revert(row.id, '管理员回退反馈');
  ElMessage.success('已回退');
  load();
}
onMounted(load);
</script>
<style scoped>
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.form-tip { font-size: 12px; color: #909399; margin-bottom: 12px; }
</style>

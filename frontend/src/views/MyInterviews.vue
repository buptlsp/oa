<template>
  <div>
    <el-alert type="info" :closable="false" title="反馈提交后不可自行撤回，仅管理员可回退（REQ-012）。" style="margin-bottom: 16px" />
    <el-table :data="rows" border stripe>
      <el-table-column label="候选人" width="120">
        <template #default="{ row }">{{ row.candidateName || '未命名' }}</template>
      </el-table-column>
      <el-table-column prop="positionName" label="职位" min-width="130" />
      <el-table-column label="轮次" width="120">
        <template #default="{ row }">第 {{ row.roundNo }} 轮{{ row.roundName ? `（${row.roundName}）` : '' }}</template>
      </el-table-column>
      <el-table-column prop="scheduledAt" label="时间" width="160">
        <template #default="{ row }">{{ fmt(row.scheduledAt) }}</template>
      </el-table-column>
      <el-table-column label="方式" width="80">
        <template #default="{ row }">{{ row.modeLabel }}</template>
      </el-table-column>
      <el-table-column label="反馈状态" width="140">
        <template #default="{ row }">
          <template v-if="row.feedback && !row.feedback.revertedAt">
            <el-tag type="success" size="small">已提交 {{ row.feedback.score }} 分</el-tag>
          </template>
          <el-tag v-else type="info" size="small">待反馈{{ row.feedback?.revertedAt ? '（已回退）' : '' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120">
        <template #default="{ row }">
          <el-button v-if="row.status === 'PENDING_FEEDBACK'" type="primary" size="small" @click="openFeedback(row)">提交反馈</el-button>
          <span v-else class="tip-text">不可撤回</span>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!rows.length" description="暂无被安排的面试" />

    <el-dialog v-model="fb.visible" title="提交面试反馈" width="480px">
      <p class="candidate">{{ fb.row?.candidateName }} · 第 {{ fb.row?.roundNo }} 轮面试</p>
      <el-form label-width="80px">
        <el-form-item label="评分" required>
          <el-input-number v-model="fb.score" :min="1" :max="5" :step="0.1" :precision="1" />
          <div class="form-tip">1-5 分，可含一位小数；评分 ≥ 通过阈值（默认 3.0）为该轮通过</div>
        </el-form-item>
        <el-form-item label="评价">
          <el-input v-model="fb.comment" type="textarea" :rows="4" placeholder="本轮面试评价" />
        </el-form-item>
      </el-form>
      <div class="form-tip warn">⚠️ 提交后不可自行撤回，仅管理员可回退</div>
      <div class="dialog-footer">
        <el-button @click="fb.visible = false">取消</el-button>
        <el-button type="primary" :loading="fb.loading" @click="submit">提交</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { interviewApi } from '../api';

const rows = ref([]);
const fb = reactive({ visible: false, row: null, score: 3, comment: '', loading: false });
const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

async function load() {
  rows.value = await interviewApi.list('mine');
}
function openFeedback(row) {
  fb.row = row;
  fb.score = 3;
  fb.comment = '';
  fb.visible = true;
}
async function submit() {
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
onMounted(load);
</script>
<style scoped>
.candidate { margin-bottom: 12px; color: #606266; }
.form-tip { font-size: 12px; color: #909399; margin-top: 2px; }
.warn { color: #e6a23c; }
.tip-text { color: #c0c4cc; font-size: 12px; }
</style>

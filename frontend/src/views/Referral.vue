<template>
  <div>
    <el-card class="card">
      <template #header>员工内推上传（所有员工默认可内推）</template>
      <el-form label-width="90px" style="max-width: 560px">
        <el-form-item label="投递职位" required>
          <el-select v-model="form.positionId" placeholder="选择发布中职位（已关闭不可投递）" style="width: 100%">
            <el-option v-for="p in publishedPositions" :key="p.id" :label="`${p.name}（${p.code}）`" :value="Number(p.id)" />
          </el-select>
        </el-form-item>
        <el-form-item label="简历文件" required>
          <input type="file" accept=".pdf,.doc,.docx" @change="onFile" />
          <div class="form-tip">仅支持 pdf/doc/docx，将自动解析姓名/手机号/邮箱/学历/经历</div>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="submit">提交内推</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card class="card">
      <template #header>我的内推记录（员工仅可见自己的内推，不可见简历库）</template>
      <el-table :data="rows">
        <el-table-column label="候选人" width="120">
          <template #default="{ row }">{{ row.candidateName || '待补全' }}</template>
        </el-table-column>
        <el-table-column label="手机号（掩码）" width="140">
          <template #default="{ row }"><span v-if="row.phoneMasked">🔒 {{ row.phoneMasked }}</span><el-tag v-else type="warning" size="small">待补录</el-tag></template>
        </el-table-column>
        <el-table-column label="职位" min-width="140">
          <template #default="{ row }">{{ row.position?.name || '-' }}</template>
        </el-table-column>
        <el-table-column label="当前阶段" width="110">
          <template #default="{ row }">{{ STAGE_LABELS[row.stage] || row.stage }}</template>
        </el-table-column>
        <el-table-column label="解析状态" width="110">
          <template #default="{ row }">
            <el-tag size="small" :type="row.parseStatus === 'SUCCESS' ? 'success' : 'danger'">
              {{ row.parseStatus === 'SUCCESS' ? '已解析' : '解析失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="importedAt" label="入库时间" width="160">
          <template #default="{ row }">{{ fmt(row.importedAt) }}</template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!rows.length" description="暂无内推记录" />
    </el-card>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { positionApi, resumeApi } from '../api';
import { STAGE_LABELS } from '../utils/roleMenus';

const publishedPositions = ref([]);
const rows = ref([]);
const loading = ref(false);
const form = reactive({ positionId: null, file: null });

const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

function onFile(e) {
  form.file = e.target.files?.[0] || null;
}
async function submit() {
  if (!form.positionId) return ElMessage.warning('请选择投递职位');
  if (!form.file) return ElMessage.warning('请选择简历文件');
  loading.value = true;
  try {
    const fd = new FormData();
    fd.append('files', form.file);
    fd.append('positionId', String(form.positionId));
    await resumeApi.upload(fd);
    ElMessage.success('内推提交成功，简历已进入简历库（渠道=员工内推，内推人=当前账号）');
    form.file = null;
    await load();
  } finally {
    loading.value = false;
  }
}
async function load() {
  rows.value = await resumeApi.myReferrals();
}
onMounted(async () => {
  publishedPositions.value = (await positionApi.list('PUBLISHED')) || [];
  await load();
});
</script>
<style scoped>
.card { margin-bottom: 16px; }
.form-tip { font-size: 12px; color: #909399; margin-top: 4px; }
</style>

<template>
  <div>
    <div class="toolbar">
      <el-form inline>
        <el-form-item label="阶段">
          <el-select v-model="filters.stage" clearable placeholder="全部" style="width: 140px" @change="load">
            <el-option v-for="(label, key) in STAGE_LABELS" :key="key" :label="label" :value="key" />
          </el-select>
        </el-form-item>
        <el-form-item label="渠道">
          <el-select v-model="filters.channel" clearable placeholder="全部" style="width: 140px" @change="load">
            <el-option v-for="(label, key) in CHANNEL_LABELS" :key="key" :label="label" :value="key" />
          </el-select>
        </el-form-item>
        <el-form-item label="关键词">
          <el-input v-model="filters.keyword" placeholder="姓名 / 掩码手机号" clearable style="width: 180px" @keyup.enter="load" @clear="load" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="load">查询</el-button>
        </el-form-item>
      </el-form>
      <div>
        <el-button type="success" @click="openUpload">HR 上传简历</el-button>
      </div>
    </div>

    <el-table :data="rows" border stripe @row-click="goDetail">
      <el-table-column prop="name" label="姓名" width="120">
        <template #default="{ row }">{{ row.name || '待补全' }}</template>
      </el-table-column>
      <el-table-column prop="phoneMasked" label="手机号（掩码）" width="140">
        <template #default="{ row }">
          <span v-if="row.phoneMasked">🔒 {{ row.phoneMasked }}</span>
          <el-tag v-else type="warning" size="small">待补录</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="职位" min-width="140">
        <template #default="{ row }">{{ row.position?.name || '待分配' }}</template>
      </el-table-column>
      <el-table-column label="渠道" width="110">
        <template #default="{ row }">{{ CHANNEL_LABELS[row.channel] || row.channel || '-' }}</template>
      </el-table-column>
      <el-table-column prop="source" label="招聘来源" width="110" />
      <el-table-column label="校准状态" width="110">
        <template #default="{ row }">
          <el-tag v-if="row.calibrationStatus === 'CALIBRATED'" type="success" size="small">已校准</el-tag>
          <el-tag v-else type="warning" size="small">待校准</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="阶段" width="110">
        <template #default="{ row }">
          <el-tag :type="stageType(row.currentStage)">{{ row.stageLabel }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="updatedAt" label="更新时间" width="160">
        <template #default="{ row }">{{ fmt(row.updatedAt) }}</template>
      </el-table-column>
    </el-table>
    <el-pagination
      v-model:current-page="filters.page"
      :page-size="filters.pageSize"
      :total="total"
      layout="total, prev, pager, next"
      style="margin-top: 12px; justify-content: flex-end"
      @current-change="load"
    />

    <el-dialog v-model="upload.visible" title="HR 上传简历（可一次多份）" width="520px">
      <el-form label-width="90px">
        <el-form-item label="投递职位" required>
          <el-select v-model="upload.positionId" placeholder="选择发布中职位" style="width: 100%">
            <el-option v-for="p in publishedPositions" :key="p.id" :label="`${p.name}（${p.code}）`" :value="Number(p.id)" />
          </el-select>
          <div class="form-tip">职位关闭后不再接收新简历（REQ-002）</div>
        </el-form-item>
        <el-form-item label="招聘来源">
          <el-select v-model="upload.source" placeholder="选择或输入自定义来源" style="width: 100%" allow-create filterable>
            <el-option v-for="s in SOURCE_OPTIONS" :key="s" :label="s" :value="s" />
          </el-select>
        </el-form-item>
        <el-form-item label="简历文件" required>
          <input type="file" multiple accept=".pdf,.doc,.docx" @change="onFiles" />
          <div class="form-tip">已选 {{ upload.files.length }} 份：{{ upload.files.map((f) => f.name).join('、') }}</div>
        </el-form-item>
      </el-form>
      <div class="dialog-footer">
        <el-button @click="upload.visible = false">取消</el-button>
        <el-button type="primary" :loading="upload.loading" @click="doUpload">上传入库</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { useRouter } from 'vue-router';
import { candidateApi, positionApi, resumeApi } from '../api';
import { STAGE_LABELS, CHANNEL_LABELS, SOURCE_OPTIONS } from '../utils/roleMenus';

const router = useRouter();
const rows = ref([]);
const total = ref(0);
const filters = reactive({ stage: '', channel: '', keyword: '', page: 1, pageSize: 20 });
const upload = reactive({ visible: false, positionId: null, source: '', files: [], loading: false });
const publishedPositions = ref([]);

const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');
const stageType = (s) => (['REJECTED', 'DROPPED'].includes(s) ? 'danger' : s === 'PENDING_ASSIGN' ? 'warning' : 'primary');

function goDetail(row) {
  router.push({ name: 'candidateDetail', params: { id: row.id } });
}
function openUpload() {
  upload.visible = true;
  upload.positionId = null;
  upload.source = '';
  upload.files = [];
}
function onFiles(e) {
  upload.files = Array.from(e.target.files || []);
}
async function doUpload() {
  if (!upload.positionId) return ElMessage.warning('请选择投递职位');
  if (!upload.files.length) return ElMessage.warning('请选择简历文件');
  upload.loading = true;
  const fd = new FormData();
  upload.files.forEach((f) => fd.append('files', f));
  fd.append('positionId', String(upload.positionId));
  if (upload.source) fd.append('source', upload.source);
  try {
    await resumeApi.upload(fd);
    ElMessage.success('上传入库完成，解析结果见简历库');
    upload.visible = false;
    load();
  } finally {
    upload.loading = false;
  }
}
async function load() {
  const data = await candidateApi.list(filters);
  rows.value = data.items;
  total.value = data.total;
}
onMounted(async () => {
  await load();
  publishedPositions.value = (await positionApi.list('PUBLISHED')) || [];
});
</script>

<style scoped>
.toolbar { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; }
.form-tip { font-size: 12px; color: #909399; margin-top: 4px; }
</style>

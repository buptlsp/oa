<template>
  <div v-if="detail">
    <div class="toolbar">
      <el-button @click="$router.back()">返回</el-button>
      <span class="title">{{ detail.name || '未命名候选人' }}</span>
      <el-tag :type="stageType(detail.currentStage)">{{ detail.stageLabel }}</el-tag>
      <el-tag v-if="detail.calibrationStatus === 'CALIBRATED'" type="success">已校准</el-tag>
      <el-tag v-else type="warning">待校准</el-tag>
      <span class="pos">{{ detail.position?.name || '待分配职位' }}</span>
      <el-button type="primary" plain @click="openCalibration">编辑并校准 AI 提取字段</el-button>
    </div>

    <el-card class="card">
      <template #header>基本信息（🔒 手机号加密存储，默认掩码展示；姓名/邮箱/学历等可手动校准 AI 提取结果）</template>
      <el-descriptions :column="3" border>
        <el-descriptions-item label="姓名">{{ detail.name || '-' }}</el-descriptions-item>
        <el-descriptions-item label="手机号">{{ detail.phoneMasked ? `🔒 ${detail.phoneMasked}` : '待补录' }}</el-descriptions-item>
        <el-descriptions-item label="邮箱">{{ detail.emailMasked || '-' }}</el-descriptions-item>
        <el-descriptions-item label="年龄">{{ detail.structured?.age ?? '-' }}</el-descriptions-item>
        <el-descriptions-item label="最高学历（全日制）">{{ detail.structured?.highestEducation || '-' }}</el-descriptions-item>
        <el-descriptions-item label="招聘来源">{{ detail.resumeVersions[0]?.source || '-' }}</el-descriptions-item>
      </el-descriptions>
      <template v-if="detail.structured?.educationExperiences?.length">
        <h4>教育经历</h4>
        <el-table :data="detail.structured.educationExperiences" size="small">
          <el-table-column prop="school" label="学校" />
          <el-table-column prop="degree" label="学历" width="120" />
          <el-table-column prop="major" label="专业" />
          <el-table-column label="时间" width="200">
            <template #default="{ row }">{{ row.startDate || '' }} ~ {{ row.endDate || '' }}</template>
          </el-table-column>
        </el-table>
      </template>
      <template v-if="detail.structured?.workExperiences?.length">
        <h4>工作经历</h4>
        <el-table :data="detail.structured.workExperiences" size="small">
          <el-table-column prop="company" label="公司" />
          <el-table-column prop="title" label="职位" width="140" />
          <el-table-column label="时间" width="200">
            <template #default="{ row }">{{ row.startDate || '' }} ~ {{ row.endDate || '' }}</template>
          </el-table-column>
          <el-table-column prop="description" label="职责描述" min-width="200" show-overflow-tooltip />
        </el-table>
      </template>
    </el-card>

    <el-card class="card">
      <template #header>阶段流转（主流程严格逐级，旁路可复活；每次流转留痕）</template>
      <div class="stage-ops">
        <el-button v-if="canNext" type="primary" @click="transition(nextStage)">流转至 {{ STAGE_LABELS[nextStage] }}</el-button>
        <el-button v-if="['PENDING_SCREEN','INITIAL_SCREEN','INTERVIEW'].includes(detail.currentStage)" type="danger" plain @click="transition('REJECTED')">淘汰</el-button>
        <el-button v-if="['PENDING_SCREEN','INITIAL_SCREEN','INTERVIEW'].includes(detail.currentStage)" type="warning" plain @click="transition('DROPPED')">放弃</el-button>
        <el-button v-if="['REJECTED','DROPPED'].includes(detail.currentStage)" type="primary" plain @click="transition('OFFER')">转 Offer（旁路复活）</el-button>
        <el-button v-if="['REJECTED','DROPPED'].includes(detail.currentStage)" type="primary" plain @click="transition('INTERVIEW')">继续面试（旁路复活）</el-button>
        <el-tag v-if="detail.currentStage === 'ONBOARDED'" type="success">入职为招聘流程终点</el-tag>
        <el-tag v-if="detail.currentStage === 'PENDING_ASSIGN'" type="warning">待分配职位：请指定发布中职位后进入待筛选</el-tag>
        <el-button v-if="detail.currentStage === 'PENDING_ASSIGN'" type="primary" @click="openAssign">指定职位</el-button>
      </div>
      <el-timeline class="audit" v-if="detail.stageAudits.length">
        <el-timeline-item v-for="a in detail.stageAudits" :key="a.id" :timestamp="fmt(a.createdAt)">
          {{ a.operator?.name || '系统' }}：{{ STAGE_LABELS[a.fromStage] || '—' }} → {{ STAGE_LABELS[a.toStage] || '—' }}
          <span v-if="a.remark">（{{ a.remark }}）</span>
        </el-timeline-item>
      </el-timeline>
      <el-empty v-else description="暂无流转记录" />
    </el-card>

    <el-card class="card">
      <template #header>简历版本（重复手机号合并为同一档案）</template>
      <el-table :data="detail.resumeVersions">
        <el-table-column label="渠道" width="110">
          <template #default="{ row }">{{ CHANNEL_LABELS[row.channel] || row.channel }}</template>
        </el-table-column>
        <el-table-column prop="source" label="招聘来源" width="110" />
        <el-table-column label="内推人" width="100">
          <template #default="{ row }">{{ row.referrer?.name || '-' }}</template>
        </el-table-column>
        <el-table-column label="解析状态" width="110">
          <template #default="{ row }">
            <el-tag :type="row.parseStatus === 'SUCCESS' ? 'success' : 'danger'" size="small">
              {{ row.parseStatus === 'SUCCESS' ? '已解析' : '解析失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="失败原因" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.parseStatus === 'FAILED' && row.parseError">{{ row.parseError }}</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column prop="importedAt" label="入库时间" width="160">
          <template #default="{ row }">{{ fmt(row.importedAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="200">
          <template #default="{ row }">
            <el-button v-if="row.parseStatus === 'FAILED'" link type="warning" size="small" @click="openPatchPhone(row)">补录手机号</el-button>
            <el-button v-if="row.parseStatus === 'FAILED'" link type="primary" size="small" @click="reparse(row)">重新解析</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card class="card">
      <template #header>面试记录（多轮，每轮独立评分 1-5）</template>
      <el-table :data="detail.interviews">
        <el-table-column label="轮次" width="80">
          <template #default="{ row }">第 {{ row.roundNo }} 轮{{ row.roundName ? `（${row.roundName}）` : '' }}</template>
        </el-table-column>
        <el-table-column label="面试官" width="110">
          <template #default="{ row }">{{ row.interviewer?.name || '-' }}</template>
        </el-table-column>
        <el-table-column prop="scheduledAt" label="时间" width="160">
          <template #default="{ row }">{{ fmt(row.scheduledAt) }}</template>
        </el-table-column>
        <el-table-column label="方式" width="80">
          <template #default="{ row }">{{ INTERVIEW_MODE_LABELS[row.mode] || row.mode }}</template>
        </el-table-column>
        <el-table-column label="反馈" min-width="180">
          <template #default="{ row }">
            <template v-if="row.feedback && !row.feedback.revertedAt">
              <el-tag type="success" size="small">已反馈 {{ row.feedback.score }} 分</el-tag>
              <div class="comment">{{ row.feedback.comment }}</div>
            </template>
            <template v-else>
              <el-tag type="info" size="small">待反馈{{ row.feedback?.revertedAt ? '（已回退）' : '' }}</el-tag>
            </template>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="110">
          <template #default="{ row }">
            <el-button
              v-if="isAdmin && row.status === 'FEEDBACK_SUBMITTED'"
              link type="danger" size="small"
              @click="revertFeedback(row)"
            >回退反馈</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card class="card">
      <template #header>Offer（全部轮次评分达标后才可发放）</template>
      <div v-if="detail.currentStage === 'OFFER'">
        <el-button type="success" @click="openIssueOffer">发放 Offer</el-button>
      </div>
      <el-table v-if="detail.offers.length" :data="detail.offers">
        <el-table-column prop="salaryRange" label="薪酬范围" width="140" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 'ACCEPTED' ? 'success' : row.status === 'REJECTED' ? 'danger' : 'primary'">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="issuedAt" label="发放时间" width="160">
          <template #default="{ row }">{{ fmt(row.issuedAt) }}</template>
        </el-table-column>
        <el-table-column label="Offer 邮件" min-width="200">
          <template #default="{ row }">
            <template v-for="e in row.emails" :key="e.id">
              <el-tag size="small" :type="e.status === 'SENT' ? 'success' : e.status === 'FAILED' ? 'danger' : 'info'">
                {{ e.status === 'SENT' ? '已发送' : e.status === 'FAILED' ? '失败' : '未发送' }}
              </el-tag>
              <el-button v-if="e.status !== 'SENT'" link type="primary" size="small" @click="sendOfferEmail(row)">发送</el-button>
              <el-button v-if="e.status === 'FAILED'" link type="warning" size="small" @click="retryOfferEmail(row)">重试</el-button>
            </template>
            <span v-if="!row.emails.length" class="comment">候选人无邮箱，不可发送（REQ-018.3）</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="160">
          <template #default="{ row }">
            <el-button v-if="row.status === 'ISSUED'" link type="primary" size="small" @click="openRecordResult(row)">记录结果</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-else-if="detail.currentStage !== 'OFFER'" description="暂无 Offer" />
    </el-card>

    <el-card class="card">
      <template #header>校准记录（简历库手动编辑/校准 AI 提取信息，全程留痕）</template>
      <el-timeline class="audit" v-if="detail.fieldLogs && detail.fieldLogs.length">
        <el-timeline-item v-for="l in detail.fieldLogs" :key="l.id" :timestamp="fmt(l.createdAt)">
          <b>{{ l.fieldName }}</b>：{{ l.operator?.name || '系统' }}
          <span v-if="l.beforeValue !== l.afterValue">
            <span class="diff-old">{{ l.beforeValue || '空' }}</span> → <span class="diff-new">{{ l.afterValue || '空' }}</span>
          </span>
        </el-timeline-item>
      </el-timeline>
      <el-empty v-else description="暂无校准记录（AI 提取后待人工校准）" />
    </el-card>

    <el-dialog v-model="calibration.visible" title="编辑并校准 AI 提取字段" width="720px">
      <el-form label-width="100px">
        <el-form-item label="姓名"><el-input v-model="calibration.form.name" /></el-form-item>
        <el-form-item label="邮箱"><el-input v-model="calibration.form.email" placeholder="修改后加密存储，掩码展示" /></el-form-item>
        <el-form-item label="年龄"><el-input-number v-model="calibration.form.age" :min="0" :max="120" /></el-form-item>
        <el-form-item label="最高学历"><el-input v-model="calibration.form.highestEducation" placeholder="仅全日制学历" /></el-form-item>
        <el-form-item label="教育经历">
          <div v-for="(e, i) in calibration.form.educationExperiences" :key="i" class="row-editor">
            <el-input v-model="e.school" placeholder="学校" style="width: 180px" />
            <el-input v-model="e.degree" placeholder="学历" style="width: 110px" />
            <el-input v-model="e.major" placeholder="专业" style="width: 130px" />
            <el-input v-model="e.startDate" placeholder="开始时间" style="width: 110px" />
            <el-input v-model="e.endDate" placeholder="结束时间" style="width: 110px" />
            <el-button link type="danger" @click="calibration.form.educationExperiences.splice(i, 1)">删除</el-button>
          </div>
          <el-button link type="primary" @click="calibration.form.educationExperiences.push({ school: '', degree: '', major: '', startDate: '', endDate: '' })">+ 添加教育经历</el-button>
        </el-form-item>
        <el-form-item label="工作经历">
          <div v-for="(w, i) in calibration.form.workExperiences" :key="i" class="row-editor">
            <el-input v-model="w.company" placeholder="公司" style="width: 160px" />
            <el-input v-model="w.title" placeholder="职位" style="width: 120px" />
            <el-input v-model="w.startDate" placeholder="开始" style="width: 100px" />
            <el-input v-model="w.endDate" placeholder="结束" style="width: 100px" />
            <el-input v-model="w.description" placeholder="职责描述" style="width: 150px" />
            <el-button link type="danger" @click="calibration.form.workExperiences.splice(i, 1)">删除</el-button>
          </div>
          <el-button link type="primary" @click="calibration.form.workExperiences.push({ company: '', title: '', startDate: '', endDate: '', description: '' })">+ 添加工作经历</el-button>
        </el-form-item>
        <div class="form-tip">保存后标记「已校准」，校准记录留痕（操作人/时间/前后值）；手机号请使用补录流程，此处不可编辑。</div>
      </el-form>
      <div class="dialog-footer">
        <el-button @click="calibration.visible = false">取消</el-button>
        <el-button type="primary" @click="saveCalibration">保存校准</el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="assign.visible" title="指定职位（待分配 → 待筛选）" width="420px">
      <el-select v-model="assign.positionId" placeholder="选择发布中职位" style="width: 100%">
        <el-option v-for="p in publishedPositions" :key="p.id" :label="`${p.name}（${p.code}）`" :value="Number(p.id)" />
      </el-select>
      <div class="dialog-footer">
        <el-button @click="assign.visible = false">取消</el-button>
        <el-button type="primary" @click="doAssign">指定并进入待筛选</el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="patch.visible" title="补录手机号（解析失败兜底）" width="420px">
      <el-input v-model="patch.phone" placeholder="11 位大陆手机号" maxlength="11" />
      <div class="form-tip">补录后将按手机号执行去重合并（同一手机号并入既有档案）</div>
      <div class="dialog-footer">
        <el-button @click="patch.visible = false">取消</el-button>
        <el-button type="primary" @click="doPatch">确认补录</el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="offer.visible" title="发放 Offer" width="420px">
      <el-form label-width="90px">
        <el-form-item label="薪酬范围"><el-input v-model="offer.salaryRange" placeholder="如 20k-25k" /></el-form-item>
      </el-form>
      <div class="dialog-footer">
        <el-button @click="offer.visible = false">取消</el-button>
        <el-button type="primary" @click="doIssueOffer">发放</el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="result.visible" title="记录 Offer 结果" width="420px">
      <el-form label-width="90px">
        <el-form-item label="结果">
          <el-radio-group v-model="result.result">
            <el-radio label="ACCEPTED">接受</el-radio>
            <el-radio label="REJECTED">拒绝</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="备注"><el-input v-model="result.remark" /></el-form-item>
      </el-form>
      <div class="dialog-footer">
        <el-button @click="result.visible = false">取消</el-button>
        <el-button type="primary" @click="doRecordResult">保存</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { candidateApi, offerApi, positionApi, resumeApi } from '../api';
import { useUserStore } from '../store/user';
import { STAGE_LABELS, CHANNEL_LABELS, INTERVIEW_MODE_LABELS } from '../utils/roleMenus';

const route = useRoute();
const store = useUserStore();
const isAdmin = computed(() => store.isAdmin);
const detail = ref(null);
const publishedPositions = ref([]);
const assign = reactive({ visible: false, positionId: null });
const patch = reactive({ visible: false, resumeId: null, phone: '' });
const offer = reactive({ visible: false, salaryRange: '' });
const calibration = reactive({
  visible: false,
  form: { name: '', email: '', age: null, highestEducation: '', educationExperiences: [], workExperiences: [] },
});
const result = reactive({ visible: false, offerId: null, result: 'ACCEPTED', remark: '' });

const canNext = computed(() => {
  const stage = detail.value?.currentStage;
  return ['PENDING_SCREEN', 'INITIAL_SCREEN', 'INTERVIEW', 'OFFER'].includes(stage);
});
const nextStage = computed(() => {
  const map = { PENDING_SCREEN: 'INITIAL_SCREEN', INITIAL_SCREEN: 'INTERVIEW', INTERVIEW: 'OFFER', OFFER: 'ONBOARDED' };
  return map[detail.value?.currentStage];
});

const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');
const stageType = (s) => (['REJECTED', 'DROPPED'].includes(s) ? 'danger' : s === 'PENDING_ASSIGN' ? 'warning' : s === 'ONBOARDED' ? 'success' : 'primary');

async function load() {
  detail.value = await candidateApi.detail(route.params.id);
}

function openCalibration() {
  const st = detail.value.structured || {};
  calibration.form = {
    name: detail.value.name || st.name || '',
    email: detail.value.emailMasked || st.emailMasked || '',
    age: st.age ?? null,
    highestEducation: st.highestEducation || '',
    educationExperiences: (st.educationExperiences || []).map((e) => ({ ...e })),
    workExperiences: (st.workExperiences || []).map((w) => ({ ...w })),
  };
  calibration.visible = true;
}

async function saveCalibration() {
  const f = calibration.form;
  const payload = {
    name: f.name,
    email: f.email,
    age: f.age,
    highestEducation: f.highestEducation,
    educationExperiences: f.educationExperiences,
    workExperiences: f.workExperiences,
  };
  await candidateApi.updateProfile(detail.value.id, payload);
  ElMessage.success('已保存并标记「已校准」');
  calibration.visible = false;
  load();
}
async function transition(toStage) {
  const label = STAGE_LABELS[toStage];
  const tip =
    toStage === 'OFFER' && detail.value.currentStage === 'INTERVIEW'
      ? '流转 Offer 需要全部面试轮次评分达标'
      : toStage === 'ONBOARDED'
        ? '流转入职需要存在已接受的 Offer'
        : '';
  if (tip) await ElMessageBox.confirm(`${tip}，确认流转至「${label}」？`, '提示');
  else await ElMessageBox.confirm(`确认将候选人流转至「${label}」？`, '提示');
  await candidateApi.transition(detail.value.id, toStage, `流转至${label}`);
  ElMessage.success('流转成功');
  load();
}
function openAssign() {
  assign.visible = true;
  assign.positionId = null;
}
async function doAssign() {
  if (!assign.positionId) return ElMessage.warning('请选择发布中职位');
  await candidateApi.assignPosition(detail.value.id, assign.positionId);
  ElMessage.success('已指定职位，进入待筛选');
  assign.visible = false;
  load();
}
function openPatchPhone(row) {
  patch.visible = true;
  patch.resumeId = row.id;
  patch.phone = '';
}
async function doPatch() {
  await resumeApi.patchPhone(patch.resumeId, patch.phone);
  ElMessage.success('手机号补录成功（已执行去重合并）');
  patch.visible = false;
  load();
}
async function reparse(row) {
  await resumeApi.reparse(row.id);
  ElMessage.success('已触发重新解析');
  load();
}
async function revertFeedback(row) {
  await ElMessageBox.confirm('确认回退该轮面试反馈？面试将恢复待反馈，操作会写入审计。', '提示', { type: 'warning' });
  await interviewRevert(row.id);
}
async function interviewRevert(id) {
  const { interviewApi } = await import('../api');
  await interviewApi.revert(id, '管理员回退反馈');
  ElMessage.success('已回退');
  load();
}
function openIssueOffer() {
  offer.visible = true;
  offer.salaryRange = '';
}
async function doIssueOffer() {
  await offerApi.issue({ candidateId: detail.value.id, salaryRange: offer.salaryRange });
  ElMessage.success('Offer 已发放');
  offer.visible = false;
  load();
}
function openRecordResult(row) {
  result.visible = true;
  result.offerId = row.id;
  result.result = 'ACCEPTED';
  result.remark = '';
}
async function doRecordResult() {
  await offerApi.recordResult(result.offerId, { result: result.result, remark: result.remark });
  ElMessage.success('结果已记录');
  result.visible = false;
  load();
}
async function sendOfferEmail(row) {
  await offerApi.sendEmail(row.id);
  ElMessage.success('发送完成');
  load();
}
async function retryOfferEmail(row) {
  await offerApi.retryEmail(row.id);
  ElMessage.success('重试完成');
  load();
}
onMounted(async () => {
  await load();
  publishedPositions.value = (await positionApi.list('PUBLISHED')) || [];
});
</script>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.title { font-size: 18px; font-weight: 600; }
.pos { color: #606266; }
.card { margin-bottom: 16px; }
.stage-ops { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
.audit { max-height: 260px; overflow-y: auto; }
.comment { font-size: 12px; color: #909399; margin-top: 2px; }
.form-tip { font-size: 12px; color: #909399; margin-top: 4px; }
h4 { margin: 16px 0 8px; color: #606266; }
</style>

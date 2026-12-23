<template>
  <div>
    <h3>用户管理（管理员调整角色；首次飞书登录默认员工）</h3>
    <el-table :data="rows" border stripe style="margin-top: 16px">
      <el-table-column prop="name" label="姓名" width="160" />
      <el-table-column label="当前角色" width="120">
        <template #default="{ row }"><el-tag>{{ roleLabel(row.role) }}</el-tag></template>
      </el-table-column>
      <el-table-column label="调整角色" min-width="180">
        <template #default="{ row }">
          <el-select :model-value="row.role" size="small" @change="(v) => changeRole(row, v)">
            <el-option label="管理员" value="ADMIN" />
            <el-option label="HR" value="HR" />
            <el-option label="面试官" value="INTERVIEWER" />
            <el-option label="员工" value="EMPLOYEE" />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 1 ? 'success' : 'danger'">{{ row.status === 1 ? '启用' : '停用' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="createdAt" label="注册时间" width="170">
        <template #default="{ row }">{{ fmt(row.createdAt) }}</template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { userApi } from '../api';

const rows = ref([]);
const roleLabel = (r) => ({ ADMIN: '管理员', HR: 'HR', INTERVIEWER: '面试官', EMPLOYEE: '员工' }[r] || r);
const fmt = (v) => (v ? new Date(v).toLocaleString() : '-');

async function load() {
  rows.value = await userApi.list();
}
async function changeRole(row, role) {
  await userApi.updateRole(row.id, role);
  ElMessage.success(`已将 ${row.name} 调整为「${roleLabel(role)}」`);
  load();
}
onMounted(load);
</script>

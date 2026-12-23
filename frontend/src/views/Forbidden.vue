<template>
  <div class="forbidden">
    <el-result icon="warning" title="无权限访问" sub-title="当前角色无权访问该页面，请联系管理员。">
      <el-button type="primary" @click="$router.push('/')">返回工作台</el-button>
    </el-result>
  </div>
</template>
<style scoped>
.forbidden { height: 100vh; display: flex; align-items: center; justify-content: center; }
</style>

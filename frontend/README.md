# OA 前端（招聘流程管理）

Vue 3 + Vite + Element Plus + Pinia + Vue Router + Axios 单页应用。

## 开发

```bash
npm install
npm run dev        # http://localhost:5173，/api 代理到 http://localhost:3000
```

## 构建 / 测试

```bash
npm run build      # vite build
npm run test       # vitest（工具函数最小单测）
```

## 目录

- `src/views/`：登录、职位管理、简历库、候选人详情、待分配、面试安排、我的面试、Offer、邮件拉取记录、员工内推、用户管理、无权限页
- `src/router/index.js`：路由 + 角色菜单守卫（服务端为最终安全边界）
- `src/store/user.js`：Pinia 用户态（角色菜单来自 `/api/auth/me`）
- `src/api/`：axios 封装 + 接口
- `src/utils/`：掩码展示、角色菜单常量（对齐原型 ROLE_MENUS）

> i18n：中文单语言，不引入 i18n 框架；埋点：本期不做统计口径/看板，无业务埋点。

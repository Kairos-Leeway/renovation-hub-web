# Renovation Hub Web（装修管理平台前端）

Vue 3 + Vite 6 前端仓库，配套后端仓库：
`https://github.com/Kairos-Leeway/renovation-hub-api.git`

完整部署与数据恢复指南（含 Docker / MySQL / MinIO / 后端启动）请见后端仓库的 **`DEPLOY.md`**。

## 快速启动（后端已启动在 `127.0.0.1:8088` 时）

```powershell
pnpm install
pnpm run dev
```

访问：`http://127.0.0.1:5173`（`vite.config.js` 已配置 `/api` 代理到 `http://127.0.0.1:8088`）。

## 生产构建

```powershell
pnpm run build
```

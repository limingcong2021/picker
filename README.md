# picker — 点名抽卡选择页

已部署：<https://limingcong2021.github.io/picker/>

两个独立的点名抽卡项目，共用同一份班级名单和照片：

- `case/` — CS2 开箱风格
- `genshin/` — 原神祈愿风格
- `index.html` — 选择界面

> 部署后如果开箱/祈愿卡只显示姓名首字母，是因为 `roster.json` 只有姓名，没有照片。请在「点名册」里填照片基础 URL/私有 GitHub，或上传照片；本地截图里的图案是演示头像，不是学生照片。

## 本地预览

根目录启动任意静态服务器：

```bash
npx serve .
# 或
python -m http.server 8080
```

打开 `http://localhost:8080/`，从选择页进入两个项目。

## 自动部署

### GitHub Pages

仓库已包含 `.github/workflows/pages.yml`：

- push 到 `main` 后自动部署
- 首次需要在仓库 Settings → Pages → Build and deployment → Source 选择 **GitHub Actions**
- 部署地址：`https://limingcong2021.github.io/picker/`

### Cloudflare Pages

仓库包含 `.github/workflows/cloudflare-pages.yml` 和 `wrangler` 配置：

- 在 GitHub Secrets 配置 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`
- 在 Actions 里手动运行 **Deploy Cloudflare Pages**（已改为手动，避免缺 Secrets 时每次 push 失败）
- Cloudflare Pages 支持根目录 `functions/api/github/[[path]].js` 私有仓库代理；GitHub Pages 不支持 Functions，私有照片建议用公开镜像或 Cloudflare Pages。

也可以手动部署：

```bash
./scripts/deploy-cloudflare.sh
# Windows
./scripts/deploy-cloudflare.ps1
```

## 私有 GitHub 照片

两个项目默认请求 `/api/github/`。Cloudflare Pages 中配置环境变量：

- `GITHUB_OWNER`
- `GITHUB_REPO`
- `GITHUB_BRANCH`
- `GITHUB_TOKEN`

Token 只在服务端，不进入前端。

## 本地推送

```bash
./scripts/deploy.sh "chore: update"
# Windows
./scripts/deploy.ps1 "chore: update"
```

脚本会提交并 push 到 `main`，然后由 workflow 自动部署。

## 目录

```
.
├─ index.html                 选择界面
├─ case/                      CS2 开箱
├─ genshin/                   原神祈愿
├─ functions/api/github/…     私有仓库代理（Cloudflare Pages）
├─ .github/workflows/         Pages / Cloudflare 自动部署
└─ scripts/                   本地部署脚本
```

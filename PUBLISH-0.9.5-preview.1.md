# 发布 0.9.5-preview.1 到 GitHub（本机需先安装 Git 与 GitHub CLI）

本文件是可直接执行的发布步骤。执行环境里没有 `git` / `gh`，所以这些步骤标记为 NOT RUN，需要你在装好工具后运行。

## 0. 准备
```powershell
git --version
gh --version
gh auth login          # 选择 GitHub.com → HTTPS → 浏览器登录
```

## 1. 初始化仓库并提交
```powershell
cd weiran-094
git init
git branch -M main
git add .
git commit -m "未然 0.9.5-preview.1：日历式课表、天气与特效修订、AI 使用声明"
git remote add origin https://github.com/wangyuboya/weiran.git
git push -u origin main
```
> 注意：`app/build/`、`local.properties`、个人课表预载文件都不应提交。仓库内 `.gitignore` 已覆盖构建产物；个人预载包只在本机，不要上传。

## 2. 创建预览版 Release 并上传安装包
```powershell
gh release create v0.9.5-preview.1 `
  "app/build/outputs/apk/debug/app-debug.apk#weiran-0.9.5-preview.1.apk" `
  "..\weiran-0.9.5-preview.1-source.zip#weiran-0.9.5-preview.1-source.zip" `
  --repo wangyuboya/weiran `
  --title "未然 0.9.5-preview.1（预览版）" `
  --notes-file RELEASE-0.9.5-preview.1.md `
  --prerelease
```
- `--prerelease` 表示预览版；应用内更新检查会把它识别为正式版本号比较，如需只提示正式版，发布时去掉 `--prerelease` 或改版本号。
- 个人预载版包含你的课表，**不要**上传到公开 Release。

## 3. 校验
```powershell
gh release view v0.9.5-preview.1 --repo wangyuboya/weiran
gh release download v0.9.5-preview.1 --repo wangyuboya/weiran -p "*source.zip"
```

## 4. 应用内更新通道
- `app/src/main/assets/config.js` 中 `repository` 已固定为 `wangyuboya/weiran`，设置页只提供「查看 GitHub Releases」，不再支持自定义地址。
- 更新检查只提示，不自动下载或安装。
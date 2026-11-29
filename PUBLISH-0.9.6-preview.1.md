# 发布 0.9.6-preview.1 到 GitHub

本机没有安装 `git` 与 `gh`（已核实：Get-Command 均未找到），以下命令需要在装好工具后执行。

## 0. 准备
```powershell
git --version
gh --version
gh auth login
```

## 1. 提交并推送
```powershell
cd weiran-094
git init
git branch -M main
git add .
git commit -m "未然 0.9.6-preview.1：内置 xls 解析、日历化课表、小组件与主题优化"
git remote add origin https://github.com/wangyuboya/weiran.git
git push -u origin main
```

## 2. 创建 Release 并上传安装包
```powershell
gh release create v0.9.6-preview.1 `
  "app/build/outputs/apk/debug/app-debug.apk#weiran-0.9.6-preview.1.apk" `
  "..\weiran-0.9.6-preview.1-source.zip#weiran-0.9.6-preview.1-source.zip" `
  --repo wangyuboya/weiran `
  --title "未然 0.9.6-preview.1（预览版）" `
  --notes-file RELEASE-0.9.6-preview.1.md `
  --prerelease
```

## 3. 校验
```powershell
gh release view v0.9.6-preview.1 --repo wangyuboya/weiran
```

注意：个人预载版包含你的课表，不要上传到公开 Release。

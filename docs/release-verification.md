# 正式 APK：安装前离线核验

**先建立信任，再下载 APK。** 从已认证、独立于本次下载的维护者渠道获得并保存正式签名证书 SHA-256（64 位十六进制，无冒号）。例如，通过以前留存的维护者公钥核验其签署的指纹公告。尚无可信指纹就先暂停安装；同一下载页提供的指纹、校验报告、哈希以及 APK 自己显示的「官方」字样都不能建立首次信任。核验脚本也应来自预先信任的仓库副本，不要执行镜像提供的脚本。

1. 在可信电脑预先安装 Python 3、JDK 17（`java` 在 PATH）及 Android SDK Build Tools（例如 SDK Manager 安装 `build-tools;35.0.0`）。
2. 下载同一版本的 `hmu-pocket.apk` 和 `SHA256SUMS`，放入自己控制的目录。断网后在可信仓库根目录运行（替换引号内的指纹与 jar 路径；Windows 可用 `py -3` 代替 `python3`）：

   ```sh
   python3 tools/verify_release.py hmu-pocket.apk --sums SHA256SUMS --trusted-cert "预先保存的64位证书指纹" --apksigner-jar "/可信SDK/build-tools/35.0.0/lib/apksigner.jar"
   ```

3. 只有退出码 0、输出 `OK: signature verified` 才表示三项同时通过：签名覆盖 APK（要求 v2 或 v3）、唯一签名者证书与预存指纹匹配、整文件 SHA-256 与清单匹配。其余结果均先停止安装，包括工具缺失、签名损坏、指纹不符或清单异常。校验后安装同一文件，不再从镜像重新下载。

`VERIFICATION.txt` 是发布时的核验记录，不是信任锚。身份通过不保证 APK 没有缺陷，也不证明这是最新版本：旧的同密钥签名包及其旧清单仍可能通过。要锁定特定版本，请另外核对从可信渠道取得的对应版本文件哈希。客户端自校验可随重打包一起替换，本流程在 APK 外执行。

## 维护者配置

- 在可信离线环境用 `keytool -printcert -file release-cert.der` 读取已确认的**公开发布证书**，取结果中的 `SHA256`（不是 APK 哈希或公钥摘要），去掉冒号。在 GitHub 的 `release` Environment 添加变量 `ANDROID_RELEASE_CERT_SHA256`。这个固定值独立于签名 secrets；不要从本次构建的 APK 动态填入。用独立渠道向用户确认相同指纹。
- 开启 Environment 审批、正式标签保护与发布工作流变更审查；能同时更换 pin 和工作流的账户仍然必须受信。密钥轮换需先独立认证新指纹并告知用户，再切换配置；工具不会自动采信新密钥。
- tag 工作流先在未签名 APK 上运行一次性测试密钥的集成用例，再签署正式包。指纹为空、无效或不匹配时发布失败。核验成功后上传 APK、`SHA256SUMS` 和 `VERIFICATION.txt`。
- 本地回归（`keytool`、`java` 在 PATH）：`python3 tests/release_verification.py /path/to/apksigner.jar /path/to/app-release-unsigned.apk`。测试密钥仅在临时目录内生成，无需正式私钥。

# 启动与系统栏验收

离线回归：`node --test tests/splash-insets.test.js`。这是资源和调用契约检查，不是截图测试。

启动闪屏回归（不清理应用数据）：

```sh
adb shell am force-stop org.hmustudent.pocket
adb shell am start -W -n org.hmustudent.pocket/org.hmustudent.pocket.MainActivity
adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity'
```

Android Studio Profiler / Perfetto 录制从启动器点图标到 WebView 首页出现的画面，分别执行进程冷启动（force-stop 后启动）与 native 冷启动（重启设备后首次启动），每种各测 5 次。Android 12–16 检查浅色及深色模式下系统 splash 与首页底色连续、启动图标只呈现一次且退出淡出不闪白；API 24–30 检查旧式窗口背景至首页连续。需在实体设备或模拟器上目视逐帧确认，`am start -W` 仅记录 Activity 启动时序，不单独证明无闪帧。

设备验收建议使用已安装的 debug APK，分别在 API 24/29、31 和 35 执行：

1. 在启动器冷启动（先 `adb shell am force-stop org.hmustudent.pocket`，再点图标），切换系统昼夜后各重复一次。API 31+ 只应出现一次系统启动屏，杏课图标完整；24/29 应见居中的旧版启动图，无多余等待。热返回不应重播启动动画。
2. API 35 在手势/三键导航下依次进入主页、设备诊断、AI 研习室、服务浏览器及校园卡快照。旋转到横屏并模拟侧边刘海；标题、关闭按钮、底部导航和表单均不应被挡。反复旋转或切换后台后不应逐层增加留白。
3. 在研习室多行输入框、浏览器网页输入框及主页表单展开/收起键盘。底部可滚动至可见，收起键盘后留白只占系统栏高度。API 24/29 由旧系统 decor 自行避让，无二次补边。

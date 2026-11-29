# 校园服务入口核验

0.4.0 默认使用应用内独立网页窗口（Android 9+），新增 https://www.zhihuishu.com/，学习通更新为 https://www.chaoxing.com/，雨课堂更新为 https://www.yuketang.cn/web 。这些地址由用户指定，下表为旧版探测记录。Android 7–8.1 保留手动外部打开选项。

2026-11-25（北京时间）从当前网络使用 PowerShell `Invoke-WebRequest -NoProxy` 发起未登录 HTTPS GET。每个请求独立，不附带凭据，不跟随重定向。下表仅保留公开地址、状态码与页面标题；未保存响应头、Cookie、原始正文或任何个人数据。页面可达并不代表校内账号可用、食堂上线或活动开放。

| 服务 | 实际请求的公开页面 | HTTP | 页面标题 |
|---|---|---:|---|
| 教务系统 | [学校教务管理系统](https://jwweb.hrbmu.edu.cn/) | 200 | 哈尔滨医科大学教务管理系统 |
| 校园食堂 | [淘宝首页](https://www.taobao.com/) | 200 | 淘宝 |
| 雨课堂 | [平台官网](https://www.yuketang.cn/) | 200 | 雨课堂 - 免费的智慧教学解决方案 |
| 学习通 | [学习通官网](https://app.chaoxing.com/) | 200 | 学习通 |
| 到梦空间 | [平台官网](https://www.5idream.net/) | 200 | 到梦空间 — 助力大学生实现梦想 |
| 学校服务号 | [校信息化教育与管理中心使用说明](https://xjzx.hrbmu.edu.cn/info/1084/1781.htm) | 200 | 哈尔滨医科大学一卡通系统使用说明-信息化教育与管理中心 |

**教务入口归属。** [教务处重修报名通知](https://www.hrbmu.edu.cn/jwc/info/1093/1802.htm) 同样返回 200，正文列有 `jwweb.hrbmu.edu.cn`，与 UI 采用的主机一致。观察中对这份通知、教务系统与一卡通说明的首次 curl 请求超时，未收到 HTTP 状态；表格为随后使用 PowerShell 获取到的结果，不是连续可用性监测。

**手机端操作与核验范围**

- **淘宝闪购：**[阿里巴巴季度业绩公告](https://data.alibabagroup.com/ecms-files/1532295521/3a67450d-a037-4181-909c-73629e20a7ed/%E9%98%BF%E9%87%8C%E5%B7%B4%E5%B7%B4%E9%9B%86%E5%9B%A2%E5%85%AC%E5%B8%832025%E5%B9%B46%E6%9C%88%E4%BB%BD%E5%AD%A3%E5%BA%A6%E4%B8%9A%E7%BB%A9.pdf)说明服务位于淘宝 App。进入闪购后手选校区并搜索“校园食堂”或档口名称；未核实本校各校区入驻情况，没有固定店铺链接或实时菜单数据。
- **雨课堂：**在微信内搜索“雨课堂”并筛选小程序，或按[雨课堂官方帮助](https://www.yuketang.cn/help?detail=42)使用教师提供的课堂二维码加入。未使用小程序会话，未验证当前班级、AppID 或直达链接。
- **学习通、到梦空间：**在上表各自官网获取客户端；课程加入方式以教师通知为准，活动、报名资格以校团委和学生端显示为准。未查询任何个人课程或活动记录。
- **学校服务号：**上述学校使用说明明确列出微信搜索“哈尔滨医科大学服务号”及“一卡通”菜单。UI 链接指向校方说明，不是公众号登录页；绑卡和支付只在微信内操作。

## 复查

在 PowerShell 7 中，将 `$url` 换成表内任一公开地址，观察当前状态及标题。超时和非 200 响应应按实际结果记录，不解释为服务永久下线。

```powershell
$url = 'https://jwweb.hrbmu.edu.cn/'
$r = Invoke-WebRequest -Uri $url -Method Get -NoProxy -MaximumRedirection 0 -TimeoutSec 15 -SkipHttpErrorCheck
$title = [regex]::Match([string]$r.Content, '(?is)<title[^>]*>(.*?)</title>').Groups[1].Value.Trim()
'{0} | {1}' -f $r.StatusCode, $title
```

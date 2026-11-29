(() => {
  function mount(root) {
    const el = (tag, text, parent = root) => {
      const node = document.createElement(tag);
      if (text !== undefined) node.textContent = text;
      parent.append(node);
      return node;
    };
    const card = (title, body) => {
      const section = el('section');
      el('h2', title, section);
      el('p', body, section);
      return section;
    };
    const username = String(window.CAMPUS.githubUsername || '').trim();
    const validUsername = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(username);
    const profile = validUsername ? `https://github.com/${username}` : '';
    const heading = card('未然 · 校园手册', '从今天的课程、教室到下一场考试，把在校需要的事情放在一处。');
    el('small', `独立学生工具　/　开发版 ${window.CAMPUS.version}`, heading);
    card('本版更新 · v0.9.6-preview.1',
      '课表导入改用内置 xls 解析，不再依赖外部库；本地导入与 AI 导入各只保留一个入口；AI 可附加任意文件；'
      + '今日与我的课表合并为日历，删除旧表格与顶部卡片；小组件无课自动翻到最近有课的一天，并不再显示空堂；'
      + '雪花换成六臂雪花，Linux / Windows 命令行主题重做；新增自动权限申请与若干隐藏彩蛋。');
    card('功能概览', '用周课表安排课程，在桌面查看全天节次；用倒数提醒准备考试，从校园服务进入教务与一卡通。天气按所选地点展示，AI 研习室仅在你确认后发送学习材料。');
    card('免费使用 · 禁止倒卖', '未然免费提供。禁止将本软件作为商品收费转售、捆绑加价或冒充官方收费。第三方组件遵循各自许可，AI 等外部服务可能另行计费。');
    const developer = card('作者与开发者', window.CAMPUS.author+'。本项目由独立贡献者维护，与学校及所列服务平台无隶属关系。');
    if (validUsername) {
      const avatar = el('img', undefined, developer);
      avatar.src = 'developer-avatar.png';
      avatar.alt = `${username} 的 GitHub 头像`;
      avatar.width = 72; avatar.height = 72; avatar.loading = 'lazy';
      const link = el('a', username, developer);
      link.href = profile; link.target = '_blank'; link.rel = 'noopener noreferrer';
    }
    let taps = 0, timer = 0;
    developer.tabIndex = 0; developer.setAttribute('role', 'button'); developer.setAttribute('aria-label', '开发者彩蛋');
    const contact = card('联系开发者', ''); contact.hidden = true;
    if (profile) {
      const link = el('a', 'GitHub 主页', contact);
      link.href = profile; link.target = '_blank'; link.rel = 'noopener noreferrer';
    } else el('p', '当前开发版尚未公布联系渠道。', contact);
    function easter() {
      if (++taps < 5) return;
      taps = 0; contact.hidden = false; clearTimeout(timer);
      const note = document.createElement('section'); note.className = 'dev-note';
      const quote = document.createElement('blockquote'); quote.textContent = '在代码里多留一盏灯，也为夜归的人照路。';
      const close = document.createElement('button'); close.textContent = '收下'; close.onclick = () => note.remove();
      note.append(quote, close); developer.after(note); timer = setTimeout(() => note.remove(), 12000);
    }
    developer.addEventListener('click', easter);
    developer.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); easter(); } });
    card('开发寄语', '愿你少花一分钟找教室，多留一分钟看窗外的雪。');
    const sponsor = card('为爱发电', '未然一直免费，也没有广告和会员。如果你愿意请我喝一杯热饮，扫下面的赞赏码就好；不赞助也完全不影响使用，你的每一次打开，都是我最开心的支持。');
    const qr = el('img', undefined, sponsor);
    qr.src = 'sponsor-qr.png'; qr.alt = '永不呼号的猫头鹰 的赞赏码'; qr.width = 220; qr.height = 220; qr.loading = 'lazy';
    qr.className = 'sponsor-qr';
    el('p', '这是「永不呼号的猫头鹰」的赞赏码，纯属自愿，金额随意，心意收下就好。', sponsor);
    card('特别感谢', '特别鸣谢：Deepseek harness；鹤鹤；清欣；四公寓中转站；以及支持开发的所有人。');
    card('AI 使用声明','本应用在设计与开发过程中使用了 AI 辅助工具（包括 DeepSeek Harness 等），用于代码编写、文档整理与测试建议；功能取舍、数据校验与最终发布均由作者本人确认，AI 输出不作为最终依据。应用运行时不会在未经你确认的情况下，把你的课表、备忘或文件发送给任何 AI 服务；「AI 研习室」只在你主动选择并确认后，把该内容发送给你自己配置的服务商。应用不使用你的数据训练任何模型。');
    card('新功能速览','今日课程进度条会按当前时间显示进行到哪一节；课程日历点任意日期即可查看当天课表；底部页签支持左右滑动切换；「我的课表」可一键复制本周课表文本，方便发给同学。以上都在本机完成，不上传数据。');
    card('数据与权限', '课表、备忘和倒数保存在本机。天气查询会向 Open-Meteo 发送所选地点坐标；AI 仅在确认后向所选服务商发送输入的材料。不要在 AI 材料中填写患者、账号或付款信息。');
    card('免责声明', '课表、倒数和天气仅供参考。调课、考试、假期与业务状态以校方和服务平台通知为准；系统省电策略可能延迟提醒。一卡通静态快照不是付款凭证。AI 可能生成错误内容，不作为诊疗依据。');
    const components = card('开放组件与反馈', '表格解析：SheetJS（Apache-2.0）。天气数据：Open-Meteo。反馈前请移除姓名、课表、个人链接和密钥。');
    const repository = String(window.CAMPUS.repository || '');
    if (/^[\w-]+\/[\w.-]+$/.test(repository)) {
      const link = el('a', '查看项目与反馈', components);
      link.href = `https://github.com/${repository}`;
    }
    const back = el('button', '返回设置'); back.onclick = () => window.show('settings');
  }
  window.About = { mount };
})();

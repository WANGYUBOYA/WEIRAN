(function () {
  'use strict';
  var services = [
    ['哈尔滨医科大学教务系统', '在学校网站登录后可查课表、选课或办理教务事项。校外访问失败时，请查看教务处通知。', 'https://jwweb.hrbmu.edu.cn/'],
    ['淘宝闪购校园食堂', '在手机淘宝选择校区地址，搜索“校园食堂”，下单前核对档口和取餐点。', 'https://www.taobao.com/', '打开淘宝'],
    ['雨课堂', '在雨课堂网站登录后查看课程。使用小程序时，请打开微信搜索“雨课堂”，或扫描老师提供的班级二维码。', 'https://www.yuketang.cn/web', '打开微信'],
    ['超星学习通', '在超星网站使用学校指定方式登录，核对课程；若缺课，可向老师索取班级邀请码。', 'https://www.chaoxing.com/', '打开学习通'],
    ['知到智慧树', '在智慧树网站登录后查看所选课程，也可使用知到客户端学习。', 'https://www.zhihuishu.com/', '打开知到'],
    ['到梦空间', '按校团委通知登录，报名前核对活动主办方、地点和截止时间。', 'https://www.5idream.net/', '打开到梦空间'],
    ['校园一卡通', '在校方页面登录。请勿转发带个人登录参数的地址。', 'https://ydfw.hrbmu.edu.cn/plat/login'],
  ];

  function mount(element) {
    var doc = element.ownerDocument;
    function node(tag, text) {
      var item = doc.createElement(tag);
      item.textContent = text;
      return item;
    }
    var fragment = doc.createDocumentFragment();
    fragment.appendChild(node('h2', '校园服务'));
    fragment.appendChild(node('p', '默认打开官方网页。登录状态由各平台管理，未然不会读取账号、密码或课程数据。网页和客户端的登录状态可能不同。'));
    services.forEach(function (service) {
      var card = doc.createElement('section');
      card.className = 'card'; if(card.dataset)card.dataset.serviceKey=service[0];
      card.appendChild(node('h3', service[0]));
      card.appendChild(node('p', service[1]));
      var web = node('a', '打开官方网页');
      web.href = service[2];
      web.rel = 'noreferrer noopener';
      card.appendChild(web);
      if (service[0] === '校园一卡通') {
        var offline = node('a', '查看已保存的离线快照');
        offline.className = 'snapshot-link'; offline.href = 'xingke:card-snapshot';
        card.appendChild(offline);
      }
      if (service[3]) {
        var client = node('a', service[3]);
        client.href = service[2] + '#client';
        client.className = 'client-link';
        card.appendChild(client);
      }
      fragment.appendChild(card);
    });
    element.textContent = '';
    element.appendChild(fragment);
  }
  window.Services = { mount: mount };
})();

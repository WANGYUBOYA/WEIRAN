const test=require('node:test'),assert=require('node:assert/strict');const {fromGrid}=require('../app/src/main/assets/grid.js');const c=(text,rs=1,cs=1)=>({text,rs,cs});
test('横向星期与纵向合并单元格不使后一列串位',()=>{assert.equal(fromGrid([[c('节次'),c('星期一'),c('星期二')],[c('第1节'),c('病理学\n主楼',2),c('')],[c('第2节'),c('内科学\n201')]]),'病理学\t周一\t1-2\t主楼\n内科学\t周二\t2-2\t201')});
test('非周课表交给明细解析器',()=>assert.equal(fromGrid([[c('课程'),c('地点')]]),null));

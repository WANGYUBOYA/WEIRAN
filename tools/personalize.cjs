// node tools/personalize.cjs calendar.xls ABSOLUTE_EXTERNAL_OVERLAY_DIRECTORY
'use strict';
const fs = require('node:fs'), path = require('node:path');
const repo = fs.realpathSync(path.join(__dirname, '..'));
const calendar = require('../app/src/main/assets/calendar');
const xlsx = require('../app/src/main/assets/vendor/xlsx-0.20.3.full.min.js');
function external(dir) {
  const rel = path.relative(repo, dir);
  if (!(rel.startsWith('..' + path.sep) || rel === '..' || path.isAbsolute(rel))) throw Error('Choose an overlay directory outside the repository.');
}
function personalize(input, overlay) {
  if (!input || !overlay || !path.isAbsolute(overlay)) throw Error('Usage: node tools/personalize.cjs calendar.xls ABSOLUTE_EXTERNAL_OVERLAY_DIRECTORY');
  const target = path.resolve(overlay);
  // Resolve the existing portion before mkdir, including junctions/symlinks.
  let base = target;
  while (!fs.existsSync(base)) base = path.dirname(base);
  external(path.resolve(fs.realpathSync(base), path.relative(base, target)));
  if (fs.statSync(input).size > calendar.MAX_BYTES) throw Error('Workbook too large.');
  const {courses,summaries} = calendar.read(fs.readFileSync(input), xlsx);
  const unique = [...new Map(courses.map(c => [JSON.stringify(c),c])).values()];
  const json = JSON.stringify(unique).replace(/[<\u2028\u2029]/g, c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  fs.mkdirSync(target, {recursive:true,mode:0o700});
  const out = path.join(fs.realpathSync(target),'personal-preload.js'); external(path.dirname(out));
  // Never overwrite (including existing symlinks or hardlinks back into source).
  fs.writeFileSync(out, 'window.XingkePersonalCalendar='+json+';\n', {flag:'wx',mode:0o600});
  return {summaries,occurrences:courses.length,unique:unique.length};
}
if (require.main === module) {
  try { console.log(JSON.stringify(personalize(...process.argv.slice(2)))); }
  catch (error) { console.error(error.code || error.message); process.exitCode=1; }
}
module.exports = personalize;

// Offline source-contract checks; see docs/study-ai.md for device acceptance tests.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../app/src/main/java/org/hmustudent/pocket/StudyAiActivity.java'), 'utf8');

test('preset URLs stay fixed; custom URLs use parsed HTTPS authority and no redirects', () => {
  assert.deepEqual(Array.from(src.matchAll(/"(https?:\/\/[^"\s]+)"/g), m => m[1]), [
    'https://api.openai.com/v1/chat/completions',
    'https://api.deepseek.com/chat/completions',
    'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
  ]);
  for (const check of ['new URI(raw).parseServerAuthority()', '"https".equalsIgnoreCase(uri.getScheme())',
    'uri.getHost() == null', 'uri.getRawUserInfo() != null', 'uri.getRawQuery() != null', 'uri.getRawFragment() != null',
    'return uri.toURL()', 'target = checkedEndpoint(custom ? customEndpoint.getText().toString() : p.endpoint)']) assert.ok(src.includes(check), check);
  assert.equal((src.match(/\.openConnection\(/g) || []).length, 1);
  assert.ok(src.includes('(HttpsURLConnection)target.openConnection()'));
  for (const call of ['setUseCaches(false)', 'setInstanceFollowRedirects(false)']) assert.ok(src.includes(call));
  assert.doesNotMatch(src, /setHostnameVerifier|setSSLSocketFactory/);
});

test('no host keys, application data, web bridge, logging, or persistence APIs', () => {
  assert.doesNotMatch(src, /System\.(?:getenv|getProperty|out|err)|BuildConfig\.|SharedPreferences|android\.webkit|android\.util\.Log|\bLog\.|getIntent\(|getPrimaryClip\(|printStackTrace\(|File(?:Output|Input)Stream|openFile(?:Output|Input)|SQLite/);
  assert.match(src, /ACTION_OPEN_DOCUMENT/);
  assert.match(src, /read\(uri, 8 \* 1024 \* 1024\)/);
  assert.match(src, /openInputStream\(uri\)/);
  assert.doesNotMatch(src, /listFiles|delete\(|renameTo\(/);
  for (const text of ['TYPE_TEXT_VARIATION_PASSWORD', 'setSaveFromParentEnabled(false)', 'IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS', 'key.getText().clear()', 'FLAG_SECURE']) assert.ok(src.includes(text));
});

test('one explicit confirmation dispatch; token only in auth header, not JSON', () => {
  assert.equal((src.match(/\bstart\(p, target, m, token, task, input\)/g) || []).length, 1);
  assert.match(src, /setNegativeButton\(R\.string\.nav_cancel, null\)\.setPositiveButton\(R\.string\.ai_send, \(d, w\) -> start\(p, target, m, token, task, input\)\)/);
  const body = src.slice(src.indexOf('JSONArray messages ='), src.indexOf('HttpsURLConnection c = (HttpsURLConnection)'));
  assert.match(body, /put\("model", m\)\.put\("messages", messages\)/);
  assert.match(body, /put\("content", INSTRUCTIONS\[task\]\)/);
  assert.match(body, /put\("content", input\)/);
  assert.doesNotMatch(body, /token|key\b/);
  assert.match(src, /setRequestProperty\("Authorization", "Bearer " \+ token\)/);
});

test('provider and target edits discard both keys; only the visible credential is read', () => {
  assert.match(src, /void select\(Provider p\)[\s\S]*?selected = p;\s*clearKeys\(\)/);
  assert.match(src, /void clearKeys\(\)\s*\{\s*key\.getText\(\)\.clear\(\);\s*customKey\.getText\(\)\.clear\(\);/);
  assert.match(src, /void onTextChanged\([^)]*\) \{ clearKeys\(\); \}/);
  for (const field of ['model', 'customEndpoint']) assert.ok(src.includes(`${field}.addTextChangedListener(targetEdited)`));
  assert.ok(src.includes('EditText credential = custom ? customKey : key;'));
  assert.ok(src.includes('.setMessage(getString(R.string.ai_confirm_body, target.toExternalForm(), m, getString(TASKS[task]), input.length())'));
  assert.ok(src.includes('answer = request(target, m, token, task, input)'));
});

test('transport limits and deliberate result copy', () => {
  for (const item of ['setConnectTimeout(15000)', 'setReadTimeout(45000)', 'bytes.size() + n > MAX_RESPONSE', 'copy.setOnClickListener', 'ClipData.newPlainText(getString(R.string.ai_clip), result.getText())']) assert.ok(src.includes(item));
  assert.doesNotMatch(src, /getErrorStream\(/); // Raw server error bodies may echo sensitive data.
});

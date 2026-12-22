import fs from 'node:fs';
import vm from 'node:vm';

for (const [filename, name, appId] of [
  ['YangJiBao.plugin', '养基宝去广告', 'id1597754877'],
  ['WeiboEnhanced.plugin', '微博助手功能增强', 'id350962117'],
  ['WeiboAds.plugin', '微博去广告', 'id350962117'],
  ['WeiboCombined.plugin', '微博助手合并版', 'id350962117']
]) {
  const content = fs.readFileSync(filename, 'utf8');
  const checks = [
    '#!name=' + name,
    '#!author=ddgksf2013',
    '#!openUrl=https://apps.apple.com/cn/app/' + appId,
    '#!icon=https://raw.githubusercontent.com/andykeppel/loon-plugins/main/icons/'
  ];
  for (const x of checks) if (!content.includes(x)) throw new Error(filename + ' missing ' + x);
}

// Check YangJiBao rewrite scope so upstream syncing cannot restore the old,
// too-narrow ad matcher or the unrelated-host vip_info matcher.
const yjb = fs.readFileSync('YangJiBao.plugin', 'utf8');
const rewriteLines = yjb.split('\n').filter(line => line.includes('response-body-json-jq '));
if (rewriteLines.length !== 2) throw new Error('Unexpected YangJiBao rewrite rule count: ' + rewriteLines.length);
const findRewrite = token => {
  const line = rewriteLines.find(line => line.includes(token));
  if (!line) throw new Error('Missing YangJiBao rewrite: ' + token);
  return new RegExp(line.split(' response-body-json-jq ')[0]);
};
const adRegex = findRewrite('unify_ad');
const accountRegex = findRewrite('vip_info');
const expectMatch = (re, url, expected) => {
  if (re.test(url) !== expected) throw new Error('YangJiBao matcher mistake: ' + url + ' (' + re + ')');
};
[
  'https://api.yangjibao.com/unify_ad',
  'https://api.yangjibao.com/api/unify_ad',
  'https://a.b.yangjibao.com/v2/unify_ad?client=ios',
  'https://yangjibao.com/unify_ad',
].forEach(url => expectMatch(adRegex, url, true));
[
  'https://api.notyangjibao.com/unify_ad',
  'https://other.example.com/unify_ad',
  'https://api.yangjibao.com/unify_ads',
].forEach(url => expectMatch(adRegex, url, false));
[
  'https://api.yangjibao.com/wxapi/account',
  'https://api.yangjibao.com/vip_info',
].forEach(url => expectMatch(accountRegex, url, true));
[
  'https://someapp.example.com/vip_info',
  'https://api.yangjibao.com/vip_information',
].forEach(url => expectMatch(accountRegex, url, false));
if (!yjb.includes('hostname = yangjibao.com, *.yangjibao.com')) {
  throw new Error('YangJiBao apex hostname missing from MITM');
}

const plugin = fs.readFileSync('WeiboEnhanced.plugin', 'utf8');
const mirrored = 'script-path=https://raw.githubusercontent.com/andykeppel/loon-plugins/main/scripts/weibo_json.js';
const occurrences = plugin.split(mirrored).length - 1;
if (occurrences < 3 || plugin.includes('script-path=https://ddgksf2013.top/')) {
  throw new Error('Weibo script URLs not properly self-hosted: ' + occurrences);
}

if (plugin.includes('自定义功能') || plugin.includes('weibo_message_ads')) throw new Error('Original Weibo assistant still contains custom ad patch');
const ads = fs.readFileSync('WeiboAds.plugin','utf8');
if (!ads.includes('[Script]') || !ads.includes('[MITM]')) throw new Error('Separate Weibo ad plugin is incomplete');
if (!ads.includes('friends')) throw new Error('Separate Weibo ad plugin is missing timeline coverage');

const source = fs.readFileSync('scripts/weibo_json.js', 'utf8');
if (source.length < 30000) throw new Error('Weibo script is unexpectedly small');
let output;
const sandbox = {
  module: {exports: {}},
  console: {log() {}, warn() {}, error() {}},
  setTimeout, clearTimeout, URL, URLSearchParams, TextEncoder, TextDecoder,
  $loon: {},
  $persistentStore: {read() {return null;}, write() {return true;}},
  $request: {url: 'https://api.weibo.cn/__qx_weibo_settings__/',method:'GET',headers:{}},
  $done(value) {output=value;}
};
vm.runInNewContext(source, sandbox, {timeout: 8000});
if (output?.response?.status !== 200 || !output?.response?.body?.includes('<html')) {
  throw new Error('Weibo Loon settings page did not return HTTP 200 HTML');
}
console.log('PASS: names, author, official App Store URLs, GitHub mirror and Loon settings HTML response');

const originalAds = fs.readFileSync('scripts/weibo_ads_original.js','utf8');
const adsPlugin = fs.readFileSync('WeiboAds.plugin','utf8');
const combinedPlugin = fs.readFileSync('WeiboCombined.plugin','utf8');
if (originalAds.includes('createSettingsHandler')) throw new Error('Ads-only script includes assistant');
if (!adsPlugin.includes('scripts/weibo_ads_original.js') || adsPlugin.includes('scripts/weibo_json.js')) throw new Error('Ads plugin uses assistant script');
if (!combinedPlugin.includes('tag=weibo_message_ads, enable={custom}') || !combinedPlugin.includes('tag=自定义功能')) throw new Error('Combined switch missing');
if (fs.readFileSync('WeiboEnhanced.plugin','utf8').includes('tag=自定义功能')) throw new Error('Original assistant has custom switch');

// The combined plugin must bind the message-activity cleaner to the endpoint
// whose JSON response contains the messages[] collection.
const activityRules = combinedPlugin.split('\n').filter(line => line.includes('scripts/weibo_activity_clean.js'));
if (activityRules.length !== 1) throw new Error('Expected exactly one Weibo message-activity cleaner rule');
const activityRule = activityRules[0];
const activityMatch = activityRule.match(/^http-response\s+(\S+)\s+script-path=(\S+)/);
if (!activityMatch) throw new Error('Malformed Weibo activity response rule');
const activityEndpoint = new RegExp(activityMatch[1]);
if (!activityEndpoint.test('https://api.weibo.cn/2/messageflow/notice')) throw new Error('Activity rule misses /2/messageflow/notice');
if (!activityEndpoint.test('https://api.weibo.cn/2/messageflow/notice?since_id=123')) throw new Error('Activity rule misses query-string requests');
for (const url of [
  'https://api.weibo.cn/2/statuses/friends_timeline',
  'https://api.weibo.com/2/messageflow/notice',
  'https://api.weibo.cn/2/messageflow/notice/extra'
]) {
  if (activityEndpoint.test(url)) throw new Error('Activity rule is too broad: ' + url);
}
if (!activityRule.includes('enable={custom}')) throw new Error('Weibo activity rule is not controlled by the custom switch');
if (!combinedPlugin.includes('api.weibo.cn')) throw new Error('Weibo activity API host is missing from MITM');
if (/scripts\/weibo_activity_clean\.js[^\n]*friends/.test(combinedPlugin)) throw new Error('Stale friends_timeline cleaner rule remains');

// Execute the cleaner against a fixture matching the previously captured
// promoted-message fields; verify normal messages and unrelated fields survive.
const activityCleaner = fs.readFileSync('scripts/weibo_activity_clean.js', 'utf8');
const runActivityCleaner = body => {
  let result;
  const sandbox = {
    $response: {body},
    $done(value) { result = value; }
  };
  vm.runInNewContext(activityCleaner, sandbox, {timeout: 1000});
  return result;
};
const activityFixture = {
  ok: 1,
  total_number: 4,
  messages: [
    {id: 'promoted', type: 47, sub_type: 65, isrecommend: true, title: '推广内容'},
    {id: 'normal', type: 1, text: '普通动态'},
    {id: 'not-recommended', type: 47, sub_type: 65, isrecommend: false},
    {id: 'other-subtype', type: 47, sub_type: 64, isrecommend: true}
  ]
};
const activityResult = runActivityCleaner(JSON.stringify(activityFixture));
if (typeof activityResult?.body !== 'string') throw new Error('Cleaner did not return a filtered response body');
const activityCleaned = JSON.parse(activityResult.body);
if (activityCleaned.messages.length !== 3 || activityCleaned.messages.some(message => message.id === 'promoted')) {
  throw new Error('Cleaner did not remove the confirmed promoted message');
}
if (activityCleaned.messages.map(message => message.id).join(',') !== 'normal,not-recommended,other-subtype') {
  throw new Error('Cleaner removed or reordered a non-ad message');
}
if (activityCleaned.ok !== activityFixture.ok || activityCleaned.total_number !== activityFixture.total_number) {
  throw new Error('Cleaner modified unrelated response fields');
}
const noAdResult = runActivityCleaner(JSON.stringify({messages: [{id:'normal', type:1}]}));
if (!noAdResult || Object.keys(noAdResult).length !== 0) throw new Error('Cleaner should leave non-ad responses untouched');
const malformedResult = runActivityCleaner('{invalid-json');
if (!malformedResult || Object.keys(malformedResult).length !== 0) throw new Error('Cleaner must fail open on malformed JSON');
console.log('PASS: Weibo messageflow endpoint binding and promoted-message JSON filter');


// Verify the supplement, including exact routing, exclusion of existing assistant
// hooks, preserved SDK framing, and fail-open behavior for unrecognized responses.
const {patchWeiboSplash} = await import('./weibo-splash.mjs');
const base = 'https://raw.githubusercontent.com/andykeppel/loon-plugins/main';
if (patchWeiboSplash(combinedPlugin, base) !== combinedPlugin) throw new Error('Weibo splash patch is not idempotent');
const lines = combinedPlugin.split('\n');
const routes = lines.flatMap(line => {
  const s = line.match(/^http-response\s+(\S+)\s+script-path=([^,\s]+)/);
  if (s) return [{regex: new RegExp(s[1]), destination: s[2].split('/').pop()}];
  const r = line.match(/^(\^\S+)\s+-\s+(reject(?:-\w+)?)$/);
  if (r) return [{regex: new RegExp(r[1]), destination: r[2]}];
  return [];
});
const checkRoute = (url, want) => {
  const matched = routes.filter(route => route.regex.test(url)).map(route => route.destination);
  if (matched.join(',') !== (want || '')) throw new Error('Unexpected Weibo splash routing for ' + url + ': ' + matched);
};
const cases = [
  ['https://api.weibo.cn/2/ad/preload?x=1', 'reject-dict'],
  ['https://api.weibo.cn/10/ad/preload', 'reject-dict'],
  ['https://sdkapp.uve.weibo.com/interface/sdk/sdkconfig.php?x=1', 'reject'],
  ['https://boot.biz.weibo.com/v3/ad/realtime', 'reject-200'],
  ['https://bootrealtime.uve.weibo.com/v12/ad/realtime?x=1', 'reject-200'],
  ['https://boot.biz.weibo.com/v2/ad/preload', 'weibo_splash_clean.js'],
  ['https://bootpreload.uve.weibo.com/v12/ad/preload?x=1', 'weibo_splash_clean.js'],
  ['https://sdkapp.uve.weibo.com/interface/sdk/sdkad.php?x=1', 'weibo_splash_clean.js'],
  ['https://wbapp.uve.weibo.com/interface/sdk/sdkad.php', 'weibo_splash_clean.js'],
  ['https://sdkapp.uve.weibo.com/wbapplua/wbpullad.lua', 'weibo_splash_clean.js'],
  ['https://bootpreload.uve.weibo.com/v2/ad/preload?x=1', 'weibo_json.js'],
  ['https://bootrealtime.uve.weibo.com/v3/ad/realtime?x=1', 'weibo_json.js'],
  ['https://wbapp.uve.weibo.com/wbapplua/wbpullad.lua?x=1', 'weibo_json.js'],
  ['https://api.weibo.cn/2/statuses/container_timeline', 'weibo_json.js'],
  ['https://api.weibo.cn/2/messageflow/notice', 'weibo_activity_clean.js'],
  ['https://api.weibo.cn/2/ad/preload_extra', ''],
  ['https://sdkapp.uve.weibo.com/interface/sdk/sdkad.php-extra', ''],
  ['https://sdkapp.uve.weibo.com/interface/sdk/sdkconfig.php/extra', ''],
  ['https://boot.biz.weibo.com/v3/ad/realtime_extra', ''],
  ['https://notweibo.com/v2/ad/preload', ''],
  ['https://bootpreload.uve.weibo.com.evil.example/v4/ad/preload', ''],
  ['https://sdkapp.uve.weibo.com/interface/sdk/normal.php', ''],
  ['https://api.weibo.cn/2/account/login', ''],
  ['https://wx1.sinaimg.cn/some-image.jpg', '']
];
for (const [url, destination] of cases) checkRoute(url, destination);
if (lines.filter(line => line === 'DOMAIN,adstrategy.biz.weibo.com,REJECT').length !== 1) throw new Error('Ad strategy domain rule missing or duplicated');
const mitmHosts = lines.find(line => line.startsWith('hostname = ')).split('=')[1].split(',').map(host => host.trim());
for (const host of ['boot.biz.weibo.com','sdkapp.uve.weibo.com','bootpreload.uve.weibo.com','bootrealtime.uve.weibo.com','wbapp.uve.weibo.com']) {
  if (mitmHosts.filter(x => x === host).length !== 1) throw new Error('Missing or duplicate splash MITM hostname: ' + host);
}
if (plugin.includes('weibo_splash_clean.js') || adsPlugin.includes('weibo_splash_clean.js')) throw new Error('Local supplement must be exclusive to combined plugin');
const splashCleaner = fs.readFileSync('scripts/weibo_splash_clean.js', 'utf8');
function runSplash(url, body) {
  let result, count = 0;
  vm.runInNewContext(splashCleaner, {
    $request: {url}, $response: {body},
    $done(value) { result = value; count++; }
  }, {timeout: 1000});
  if (count !== 1) throw new Error('Splash cleaner called $done ' + count + ' times');
  return result;
}
const preloadUrl = 'https://boot.biz.weibo.com/v2/ad/preload';
const sdkUrl = 'https://sdkapp.uve.weibo.com/interface/sdk/sdkad.php?x=1';
const luaUrl = 'https://sdkapp.uve.weibo.com/wbapplua/wbpullad.lua';
const eq = (actual, expected, label) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('Splash fixture failed: ' + label);
};
eq(JSON.parse(runSplash(preloadUrl, '{"ads":[{"id":1}],"last_ad_show_interval":5,"code":0,"other":42}').body),
  {ads:[],last_ad_show_interval:86400,code:0,other:42}, 'preload preserves unrelated fields');
eq(JSON.parse(runSplash(preloadUrl, '{"ads":[1],"last_ad_show_interval":100000}').body),
  {ads:[],last_ad_show_interval:100000}, 'longer preload interval unchanged');
const sdkResult = runSplash(sdkUrl, ' \n{"ads":[1],"show_push_splash_ad":true,"other":"ok"}\nOK\r\n').body;
if (!sdkResult.startsWith(' \n') || !sdkResult.endsWith('\nOK\r\n')) throw new Error('SDK response framing changed');
eq(JSON.parse(sdkResult.trim().replace(/OK$/, '').trim()), {ads:[],show_push_splash_ad:false,other:'ok'}, 'SDK suppresses advertisements');
eq(JSON.parse(runSplash(luaUrl, '{"cached_ad":{"ads":[1],"timestamp":123},"other":true}').body),
  {cached_ad:{ads:[],timestamp:123},other:true}, 'Lua only modifies cached ads');
for (const body of ['not JSON','{invalid-json}','{"ads":null}', '{"ads":[]}', '{"other":true}', '{"ads":[1]}unexpected']) {
  eq(runSplash(preloadUrl, body), {}, 'fail open/unchanged: ' + body);
}
eq(runSplash('https://bootpreload.uve.weibo.com/v2/ad/preload', '{"ads":[1]}'), {}, 'preserve original v2 hook');
eq(runSplash('https://api.weibo.cn/2/statuses/container_timeline', '{"ads":[1]}'), {}, 'unrelated response');
console.log('PASS: Weibo splash routing, exact domains, future-version fallback, SDK framing, JSON safety and original hook isolation');

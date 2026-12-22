// Additional splash routes from the independently mirrored WeiboAds plugin.
// Preserve the official assistant's v2 preload, v3 realtime and wbapp Lua hooks.
const rules = ['DOMAIN,adstrategy.biz.weibo.com,REJECT'];
const rewrites = [
  String.raw`^https?://api\.weibo\.cn/\d+/ad/preload(?=[?#]|$) - reject-dict`,
  String.raw`^https?://sdkapp\.uve\.weibo\.com/interface/sdk/sdkconfig\.php(?=[?#]|$) - reject`,
  String.raw`^https?://(?:boot\.biz\.weibo\.com/v\d+|bootrealtime\.uve\.weibo\.com/v(?!3/)\d+)/ad/realtime(?=[?#]|$) - reject-200`,
];
const scripts = [
  [String.raw`^https?://(?:boot\.biz\.weibo\.com/v\d+|bootpreload\.uve\.weibo\.com/v(?!2/)\d+)/ad/preload(?=[?#]|$)`, 'weibo_splash_preload'],
  [String.raw`^https?://(?:sdk|wb)app\.uve\.weibo\.com/interface/sdk/sdkad\.php(?=[?#]|$)`, 'weibo_splash_sdk'],
  [String.raw`^https?://sdkapp\.uve\.weibo\.com/wbapplua/wbpullad\.lua(?=[?#]|$)`, 'weibo_splash_lua'],
];
const requiredHosts = ['boot.biz.weibo.com', 'sdkapp.uve.weibo.com'];

// Add a marked block exactly once, without changing upstream section order.
function addBlock(plugin, section, lines) {
  const marker = `# 本仓库开屏补充 (${section})`;
  const block = [marker, ...lines].join('\n');
  if (plugin.includes(block)) return plugin;
  if (plugin.includes(marker)) throw new Error(`Unexpected existing Weibo splash block: ${section}`);
  const header = `[${section}]\n`;
  if (plugin.includes(header)) return plugin.replace(header, `${header}${block}\n\n`);
  if (!plugin.includes('[Script]\n')) throw new Error('Weibo [Script] section missing');
  return plugin.replace('[Script]\n', `${header}${block}\n\n[Script]\n`);
}

export function patchWeiboSplash(plugin, base) {
  plugin = addBlock(plugin, 'Rule', rules);
  plugin = addBlock(plugin, 'Rewrite', rewrites);
  plugin = addBlock(plugin, 'Script', scripts.map(([pattern, tag]) =>
    `http-response ${pattern} script-path=${base}/scripts/weibo_splash_clean.js, requires-body=true, timeout=10, tag=${tag}`));
  let found = false;
  plugin = plugin.replace(/^(hostname\s*=\s*)(.*)$/mi, (_line, prefix, value) => {
    found = true;
    const hosts = value.split(',').map(host => host.trim()).filter(Boolean);
    for (const host of requiredHosts) if (!hosts.includes(host)) hosts.push(host);
    return prefix + hosts.join(', ');
  });
  if (!found) throw new Error('Weibo hostname entry missing');
  return plugin;
}

// Local splash-ad supplement. Known endpoint and response schemas are based on
// the independent WeiboAds mirror (ddgksf2013); the original assistant is unchanged.
// Only these explicitly ad-related responses are modified. Unknown formats fail open.
(function () {
  try {
    const url = $request.url;
    const preload = /^https?:\/\/(?:boot\.biz\.weibo\.com\/v\d+|bootpreload\.uve\.weibo\.com\/v(?!2\/)\d+)\/ad\/preload(?=[?#]|$)/.test(url);
    const sdk = /^https?:\/\/(?:sdk|wb)app\.uve\.weibo\.com\/interface\/sdk\/sdkad\.php(?=[?#]|$)/.test(url);
    const lua = /^https?:\/\/sdkapp\.uve\.weibo\.com\/wbapplua\/wbpullad\.lua(?=[?#]|$)/.test(url);
    if (!preload && !sdk && !lua) return $done({});
    if (typeof $response.body !== 'string') return $done({});
    // SDK responses may append the literal OK after their JSON payload.
    // Keep any original framing; do not guess how to parse other encodings.
    const match = /^(\s*)(\{[\s\S]*\})(\s*(?:OK)?\s*)$/.exec($response.body);
    if (!match) return $done({});
    const data = JSON.parse(match[2]);
    let changed = false;
    const target = lua ? data.cached_ad : data;
    if (!target || !Array.isArray(target.ads)) return $done({});
    if (target.ads.length > 0) {
      target.ads = [];
      changed = true;
    }
    if (sdk && Object.prototype.hasOwnProperty.call(data, 'show_push_splash_ad') && data.show_push_splash_ad !== false) {
      data.show_push_splash_ad = false;
      changed = true;
    }
    if (preload && typeof data.last_ad_show_interval === 'number' && data.last_ad_show_interval < 86400) {
      data.last_ad_show_interval = 86400;
      changed = true;
    }
    if (!changed) return $done({});
    return $done({body: match[1] + JSON.stringify(data) + match[3]});
  } catch (_) {
    return $done({});
  }
}());

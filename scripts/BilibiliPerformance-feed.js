// BilibiliPerformance v2.1.0; adapted from Biliverse/ADBlock v0.7.5 (Apache-2.0).
// https://github.com/Biliverse/ADBlock/tree/v0.7.5
// No network fetch, persistent storage or supplementary feed request.
function transform(url,body){
 const path=String(url).replace(/^https?:\/\/[^/]+/i,"").split(/[?#]/)[0];
 const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const ad=x=>obj(x)&&((typeof x.card_type==="string"&&x.card_type.startsWith("cm_"))||(typeof x.card_goto==="string"&&x.card_goto.startsWith("ad_"))||x.goto==="ad"||x.is_ad===true||(x.card_type==="small_cover_v10"&&x.card_goto==="game"));
 if(!obj(body)||!obj(body.data))return false;
 let changed=false;
 if(/^\/x\/v2\/splash\/(brand\/list|event\/list2|list|show)$/.test(path)){
 for(const k of ["account","event_list","preload","show"])if(Object.prototype.hasOwnProperty.call(body.data,k)){delete body.data[k];changed=true;}
 }else if(/^\/x\/v2\/feed\/index(?:\/(?:relate\/)?story)?$/.test(path)&&body.code===0&&Array.isArray(body.data.items)){
 const story=path.endsWith("/story");
 const items=body.data.items;
 body.data.items=items.filter(x=>!ad(x)&&!(story&&obj(x)&&["vertical_ad_av","vertical_ad_picture","vertical_ad_live"].includes(x.card_goto)));
 changed=body.data.items.length!==items.length;
 for(const x of body.data.items){
 if(!obj(x))continue;
 if(!story&&["banner_v8","banner_ipad_v8"].includes(x.card_type)&&x.card_goto==="banner"&&Array.isArray(x.banner_item)){
 const old=x.banner_item;x.banner_item=old.filter(y=>!obj(y)||!["ad","ad_inline"].includes(y.type));if(x.banner_item.length!==old.length)changed=true;
 }
 if(story&&Array.isArray(x.share_bottom_button)){
 const old=x.share_bottom_button;x.share_bottom_button=old.filter(b=>!obj(b)||b.type!==20||!Array.isArray(b.button_metas)||!b.button_metas.some(m=>obj(m)&&(m.text==="助TA必火"||/^https?:\/\/cm\.bilibili\.com\/fly-h5(?:[?#]|$)/i.test(String(m.link||"")))));if(x.share_bottom_button.length!==old.length)changed=true;
 }
 }
 }
 return changed;
}
try {
  const body = JSON.parse($response.body);
  if (transform($request.url, body)) { console.log('[BilibiliPerformance] filtered ' + $request.url.split('?')[0]); $done({body:JSON.stringify(body)}); }
  else $done({});
} catch (e) { console.log('[BilibiliPerformance] pass-through: ' + String(e)); $done({}); }

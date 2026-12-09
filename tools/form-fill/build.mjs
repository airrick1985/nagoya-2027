#!/usr/bin/env node
// Builds 票券預約/吉卜力填表.html from 票券預約/填表資料.json: a local page holding a bookmarklet with the family's details,
// a practice form to try it on, and the values to copy by hand. Both files hold personal details and stay in the git-ignored folder.
//   node tools/form-fill/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const data = JSON.parse(readFileSync(path.join(root, '票券預約', '填表資料.json'), 'utf8'));
// shown in the bookmarklet's panel, so an old bookmark left in the bar is easy to spot
const built = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  .format(new Date()).replace(/\s+/g, ' ');
const src = readFileSync(path.join(here, 'fill.js'), 'utf8')
  .split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.trim()).join('\n')
  .replace('__DATA__', JSON.stringify({ ...data, built }));
new Function(src); // syntax check
const href = 'javascript:' + encodeURIComponent(src).replace(/'/g, '%27');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const missing = [];
if (!data.contact.email) missing.push('購買人 Email');
data.people.forEach((p, i) => {
  if (i === (data.buyer || 0) && !p.passport) missing.push(`${p.label} 護照號碼（購買人必填）`);
  if (!p.birth) missing.push(`${p.label} 生日`);
});

const cc = String(data.contact.phoneCountry || '').replace(/\D/g, '');
const nat = String(data.contact.phone || '').replace(/\D/g, '').replace(/^0+/, '');
const rows = [['Email', data.contact.email], ['電話（Lawson 格式）', cc + nat], ['電話（另有國碼欄時）', nat], ['國籍', data.contact.nationality], ['日本地址（住宿）', data.contact.address], ['登入密碼（4 碼）', data.contact.loginPassword]];
const people = data.people.map((p, i) => `<tr><td>${esc(p.label)}${i === (data.buyer || 0) ? '（購買人）' : ''}</td><td>${esc(p.last)}</td><td>${esc(p.first)}</td><td>${esc(p.birth) || '<em>缺</em>'}</td><td>${esc(p.passport) || (i === (data.buyer || 0) ? '<em>缺</em>' : '')}</td></tr>`).join('');

const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>吉卜力填表</title>
<style>
body{margin:0;font:15px/1.7 -apple-system,"PingFang TC","Microsoft JhengHei",sans-serif;color:#1d2a1d;background:#f4f7f2}
main{max-width:860px;margin:0 auto;padding:24px 18px 60px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:28px 0 8px}
.card{background:#fff;border-radius:16px;padding:16px 20px;box-shadow:0 2px 10px rgba(0,0,0,.06)}
.bm{display:inline-block;font-weight:800;font-size:17px;padding:12px 20px;border-radius:999px;background:#2e7d32;color:#fff;text-decoration:none;cursor:grab}
ol{padding-left:1.3em;margin:6px 0}li{margin:3px 0}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:6px 10px;border-bottom:1px solid #e3e9e0;vertical-align:top}th{color:#5b6b5b;font-size:13px}
em{color:#c62828;font-style:normal;font-weight:700}
.warn{background:#fff3e0;border-radius:12px;padding:10px 14px;margin-top:10px}
textarea{width:100%;height:70px;font:12px ui-monospace,Menlo,monospace}
.practice label{display:block;margin:8px 0 2px;font-weight:700}.practice input,.practice select{width:100%;max-width:420px;padding:8px;font:inherit;border:1px solid #bbb;border-radius:8px}
</style></head><body><main>
<div data-ngy-ignore>
<h1>吉卜力填表</h1>
<p>點一下書籤，就把購買人與 4 位家人的資料填進 LAWSON TICKET 海外版或 Klook 的表單。只在這台電腦上用，資料不會傳到任何地方。</p>
${missing.length ? `<div class="warn"><b>還缺：</b>${missing.map(esc).join('、')}。補進 票券預約/填表資料.json 後重新產生這頁，或直接告訴 Claude。</div>` : ''}

<h2>1. 安裝（電腦版 Chrome / Edge）</h2>
<div class="card"><ol>
<li>按 <b>Cmd＋Shift＋B</b>（Windows：Ctrl＋Shift＋B）打開書籤列。</li>
<li>把下面綠色按鈕<b>拖到書籤列</b>。</li>
<li><b>這頁重新產生過，就要先刪掉書籤列上的舊「吉卜力填表」，再拖一次</b>：書籤是一份複本，不會跟著更新。點書籤後，面板標題旁的版本要是 <b>${esc(built)} 版</b>。</li>
</ol>
<p><a class="bm" href="${esc(href)}" onclick="return false">吉卜力填表</a></p>
<p class="small">拖不了的話：新增任一書籤 → 編輯 → 網址欄貼上下面整段文字。</p>
<textarea readonly onclick="this.select()">${esc(href)}</textarea></div>

<h2>2. 先在這頁練習</h2>
<p>點書籤列上的「吉卜力填表」，下面的練習表單會被填好（綠框），沒資料的欄位是紅框，右上角會出現可以一鍵複製的資料面板。</p>
</div>
<form class="card practice" onsubmit="return false">
<b>練習表單（照 LAWSON TICKET 海外版的付款頁，Edge 翻成中文後的樣子）</b>
<table><tbody>
<tr><th>我的頁面登入密碼</th><td><input type="text" name="PWD" maxlength="4"></td></tr>
<tr><th>我的頁面登入密碼（確認）</th><td><input type="text" name="PWD_CNF" maxlength="4"></td></tr>
<tr><th><label for="aplctname">申請人姓名（組長）</label></th><td><div><span>名字</span></div><input type="text" name="APLCT_FIRST_NAME" maxlength="9"><div><span>姓氏</span></div><input type="text" name="APLCT_LAST_NAME" maxlength="10"></td></tr>
</tbody></table>
<dl>
<dt>1. (1)* 輸入組長在日本的住宿地址。</dt><dd><input type="text" name="q_1" maxlength="200"></dd>
<dt>2. (2)* 輸入組長的護照號碼。（公園工作人員將檢查組長的護照以確認其身分。此處輸入的資訊僅用於確認隊長進入公園時的身份。）</dt><dd><input type="text" name="q_2" maxlength="15"></dd>
<dt>3. (3)* 輸入組長的原籍國。</dt><dd><input type="text" name="q_3" maxlength="200"></dd>
<dt>4. (4) 購買「（D）成人」或「（D）兒童」時，請在您的殘障證明上輸入識別號碼（適用於您團體中每位持有殘障證明的成員）。</dt><dd><input type="text" name="q_4" maxlength="200"></dd>
</dl>
<p class="small">正確結果：前 7 格綠框；第 4 題（殘障證明）不填、也不標紅。</p>
</form>
<div data-ngy-ignore>
<h2>3. 開賣當天怎麼用</h2>
<div class="card"><ol>
<li>排隊、選日期 2/6（六）、大倉庫時段 10:00、票數（成人 2、兒童 2）照網站流程走。</li>
<li>出現要填資料的畫面時，<b>點書籤列的「吉卜力填表」</b>。LAWSON 付款頁只問代表人（購買人）的資料：登入密碼、英文名與姓、日本住宿地址、護照號碼、原籍國，其他家人不用填。付款方式只有信用卡，網站會自己選好。</li>
<li>綠框是已填好的（含 4 碼登入密碼），<b>紅框自己填</b>；圖片驗證和信用卡也自己來，卡片用 Chrome 存好的自動填入。</li>
<li>核對姓名拼法與護照一致，再自己勾同意、按送出。這個工具不會替你送出。</li>
<li>每一頁表單都要再點一次書籤（換頁後不會自動填）。</li>
</ol>
<div class="warn">Email 和電話欄禁止貼上時，書籤一樣填得進去；若送出時網站說格式不對或兩次不一致，就照面板上的值手動打一次。</div></div>

<h2>4. 書籤裡的資料</h2>
<div class="card"><table><tbody>${rows.map(r => `<tr><th>${esc(r[0])}</th><td>${esc(r[1]) || '<em>缺</em>'}</td></tr>`).join('')}</tbody></table>
<table style="margin-top:12px"><thead><tr><th></th><th>姓</th><th>名</th><th>生日</th><th>護照號碼</th></tr></thead><tbody>${people}</tbody></table></div>
</div>
</main></body></html>`;
writeFileSync(path.join(root, '票券預約', '吉卜力填表.html'), html);
console.log(`票券預約/吉卜力填表.html（書籤 ${(href.length / 1024).toFixed(1)} KB）` + (missing.length ? '\n還缺：' + missing.join('、') : ''));

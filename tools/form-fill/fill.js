// Bookmarklet body: fills a ticket order form with the family's details, then shows a panel to copy anything it could not fill.
// It never fills card, captcha or coupon fields, nor any password but the site's own 4-character login password; it never ticks boxes
// and never submits: you check the page and press the button yourself.
// tools/form-fill/build.mjs wraps this with the data from 票券預約/填表資料.json (git-ignored).
(function (D) {
  var norm = function (s) { return String(s == null ? '' : s).replace(/[\s　]+/g, ' ').trim(); };
  var lc = function (s) { return norm(s).toLowerCase(); };
  var pad = function (n) { n = String(n); return n.length < 2 ? '0' + n : n; };
  var each = function (l, f) { Array.prototype.forEach.call(l, f); };
  var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  var P = D.people || [], C = D.contact || {};
  var B = P[D.buyer || 0] || {};
  // when a form repeats name fields, they are filled in this order: the purchaser first, then everyone else
  var ORDER = [B].concat(P.filter(function (p) { return p !== B; }));
  var cc = String(C.phoneCountry || '').replace(/\D/g, '');
  var national = String(C.phone || '').replace(/\D/g, '').replace(/^0+/, '');
  var PHONE = { intl: cc + national, national: national, local: String(C.phone || '').replace(/\D/g, '') };
  var NAT = [C.nationality, 'Taiwan', 'TAIWAN', '台湾', '臺灣', '台灣', 'Taiwan (ROC)', 'Republic of China', 'TWN', 'TW'];
  var PERSON = { lastName: 1, firstName: 1, fullName: 1, passport: 1, birth: 1, gender: 1 };

  // SKIP: yours to type (left red); LEAVE: optional boxes that stay empty and unmarked (coupon, search, disability certificate)
  var SKIP = /card|カード|信用卡|卡號|cvc|cvv|security.?code|セキュリティ|有効期限|expir|password|passwd|パスワード|密碼|暗証|pin\b|captcha|認証コード|驗證碼|otp/i;
  var LEAVE = /coupon|クーポン|優惠|promo|search|検索|搜尋|disab|障害|障がい|障礙|殘障|残障|身障|身心/i;
  var RULES = [
    ['emailConfirm', /(mail|メール|郵件|電郵|信箱).*(confirm|確認|again|再|re-?type|re-?enter)|(confirm|確認|再入力|again|再次|re-?type|re-?enter).*(mail|メール|郵件|電郵|信箱)/i],
    ['email', /e-?mail|メール|郵件|電郵|信箱/i],
    ['phoneConfirm', /((^|[^a-z])tel([^a-z]|$)|phone|mobile|電話|手機|携帯).*(confirm|確認|again|再|re-?type|re-?enter)|(confirm|確認|再入力|again|再次|re-?type|re-?enter).*((^|[^a-z])tel([^a-z]|$)|phone|mobile|電話|手機|携帯)/i],
    ['phoneCode', /country.?code|calling.?code|dial|国番号|國碼|國際區號|區號|区号|国際番号|(國家|地區|country).*(代碼|code)/i],
    ['phone', /(^|[^a-z])tel([^a-z]|$)|phone|mobile|電話|携帯|手機|行動/i],
    ['birth', /birth|dob|生年月日|誕生日|出生|生日/i],
    ['zip', /zip|postal|post.?code|郵便番号|郵遞/i],
    ['address', /address|住所|地址/i],
    // only "passport number" style labels; "surname (as on passport)" is a name field
    ['passport', /passport.?(no|num|number|#|id)|^passport$|(^|[_\-])passport($|[_\-])|旅券番号|パスポート(番号|no)|護照(號碼|號|編號|号码)/i],
    // LAWSON asks the group leader's "country of origin" (原籍國 when the page is machine-translated)
    ['nationality', /nationality|citizenship|国籍|國籍|country|国・地域|國家|地區|居住国|原籍|出身国|出身國/i],
    ['gender', /gender|^sex$|(^|[_\-\[.])sex($|[_\-\].])|性別|title|稱謂/i],
    ['lastName', /last.?name|family.?name|surname|(^|[^a-z])lname|姓氏|^姓([\s（(:：*※]|$)|[（(]姓[)）]|(^|[_\-\[.])sei($|[_\-\].])/i],
    ['firstName', /first.?name|given.?name|(^|[^a-z])fname|名字|^名([\s（(:：*※]|$)|[（(]名[)）]|(^|[_\-\[.])mei($|[_\-\].])/i],
    ['fullName', /full.?name|^name$|氏名|姓名|お名前|名前|applicant|申込者|申購人|代表者|holder|traveller|traveler|旅客/i]
  ];

  function txt(n) { return n ? norm(n.textContent) : ''; }
  function short(s) { return s && s.length <= 40 ? s : ''; }
  // a row heading or question written for this one field: keep its first sentence, which is the question itself
  // ("2. (2)* Enter the group leader's passport number. (Staff will check…)" → up to "number.")
  function lead(s) { s = norm(s).replace(/^(.*?[^\d\s][。.?？!！])(?=\s|[（(]|$).*$/, '$1'); return s.slice(0, 120); }
  function isCtrl(n) { return n.nodeType === 1 && (/^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) || n.querySelector('input,select,textarea')); }
  function labelText(l) {
    var c = l.cloneNode(true);
    each(c.querySelectorAll('input,select,textarea,option'), function (x) { x.remove(); });
    return norm(c.textContent);
  }
  // what the page says about a field: its own attributes and label first, then nearby headings
  function ownParts(el) {
    var p = [el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('autocomplete'), el.getAttribute('title')];
    if (el.type === 'email' || el.type === 'tel') p.push('type:' + el.type);
    if (el.labels) each(el.labels, function (l) { p.push(labelText(l)); });
    var lb = el.getAttribute('aria-labelledby');
    if (lb) lb.split(/\s+/).forEach(function (id) { p.push(txt(el.ownerDocument.getElementById(id))); });
    var wrap = el.closest('label'); if (wrap) p.push(labelText(wrap));
    var ps = el.previousSibling;
    while (ps && ps.nodeType === 3 && !norm(ps.textContent)) ps = ps.previousSibling;
    if (ps && (ps.nodeType === 3 || (ps.nodeType === 1 && !isCtrl(ps)))) p.push(short(txt(ps)));
    var td = el.closest('td');
    if (td && td.parentElement) { var th = td.parentElement.querySelector('th'); if (th) p.push(lead(txt(th))); }
    var dd = el.closest('dd');
    if (dd && dd.previousElementSibling && dd.previousElementSibling.tagName === 'DT') p.push(lead(txt(dd.previousElementSibling)));
    return p.map(norm).filter(Boolean);
  }
  function nearParts(el, root) {
    var p = [], n = el;
    for (var i = 0; i < 4 && n && n !== root; i++) {
      var s = n.previousElementSibling;
      if (s && !isCtrl(s)) p.push(short(txt(s)));
      n = n.parentElement;
    }
    var fs = el.closest('fieldset');
    if (fs) { var lg = fs.querySelector('legend'); if (lg) p.push(short(txt(lg))); }
    return p.filter(Boolean);
  }
  // the site's own 4-character login password; card PINs and anything else secret are never touched
  var PWD = /password|passwd|パスワード|密碼|(^|[^a-z])pass([^a-z]|$)/i, CARDISH = /card|カード|信用卡|卡號|cvc|cvv|security|セキュリティ|暗証|3-?d|otp|驗證|認証/i;
  var LOGIN = /4|four|login|log in|ログイン|my ?page|マイページ|登入/i;
  function isLoginPw(el, parts) {
    if (!C.loginPassword || !parts.some(function (s) { return PWD.test(s); }) || parts.some(function (s) { return CARDISH.test(s); })) return false;
    var ml = +el.getAttribute('maxlength') || 0;
    return (ml > 0 && ml <= 8) || parts.some(function (s) { return LOGIN.test(s); });
  }
  function classify(el, root) {
    var own = ownParts(el);
    if (isLoginPw(el, own)) return 'loginPassword';
    var tiers = [own, nearParts(el, root)];
    for (var t = 0; t < tiers.length; t++) {
      var parts = tiers[t];
      if (parts.some(function (s) { return SKIP.test(s); })) return 'skip';
      if (parts.some(function (s) { return LEAVE.test(s); })) return 'leave';
      for (var r = 0; r < RULES.length; r++) {
        var re = RULES[r][1];
        if (parts.some(function (s) { return re.test(s); })) return RULES[r][0];
      }
    }
    return '';
  }
  // a birth date split into year / month / day boxes
  function ymd(el) {
    var s = [el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('autocomplete'),
      el.options && el.options[0] ? el.options[0].text : ''].join(' ');
    var ns = el.nextSibling;
    while (ns && ns.nodeType === 3 && !norm(ns.textContent)) ns = ns.nextSibling;
    if (ns && (ns.nodeType === 3 || !isCtrl(ns))) s += ' ' + txt(ns).slice(0, 4);
    s = s.replace(/birth[_\-]?(day|date)?|date of birth|bday|生年月日|誕生日|出生日期|出生|生日|dob/gi, ' ');
    if (/year|yyyy|年|(^|[\s_\-\[])y($|[\s_\-\]])/i.test(s)) return 'Y';
    if (/month|月|(^|[\s_\-\[])mm?($|[\s_\-\]])/i.test(s)) return 'M';
    if (/day|日|(^|[\s_\-\[])dd?($|[\s_\-\]])/i.test(s)) return 'D';
    return '';
  }
  function birthValue(p, el, sub) {
    var b = String(p.birth || '').split('-');
    var y = b[0], m = b[1] ? String(+b[1]) : '', d = b[2] ? String(+b[2]) : '';
    if (!y || !m || !d) return null;
    if (sub === 'Y') return { c: [y, y + '年'] };
    if (sub === 'M') return { c: [m, pad(m), m + '月', MONTHS[m - 1], MONTHS[m - 1].slice(0, 3)] };
    if (sub === 'D') return { c: [d, pad(d), d + '日'] };
    if (el.type === 'date') return { v: y + '-' + pad(m) + '-' + pad(d) };
    var ph = norm(el.getAttribute('placeholder'));
    var sep = /-/.test(ph) ? '-' : (/^y{4}m{2}d{2}$/i.test(ph) || /^\d{8}$/.test(ph)) ? '' : '/';
    if (/^d{2}[\/\-.]m{2}/i.test(ph)) return { v: pad(d) + sep + pad(m) + sep + y };
    return { v: y + sep + pad(m) + sep + pad(d) };
  }
  function genderWords(p) {
    return p.gender === 'M' ? ['male', 'man', 'mr', 'mr.', 'mstr', '男', '男性', 'm'] : p.gender === 'F' ? ['female', 'woman', 'ms', 'ms.', 'miss', 'mrs', '女', '女性', 'f'] : [];
  }
  function valueFor(key, el, sub, p, hasCode) {
    var one = function (v) { return v ? { v: v, c: [v] } : null; };
    switch (key) {
      case 'email': case 'emailConfirm': return one(C.email);
      case 'phone': case 'phoneConfirm':
        var ph = hasCode ? PHONE.national : PHONE.intl;
        if (/\+/.test(el.getAttribute('placeholder') || '') && !hasCode) ph = '+' + ph;
        return national ? { v: ph } : null;
      case 'phoneCode': return cc ? { v: /\+/.test(el.getAttribute('placeholder') || '') ? '+' + cc : cc, c: ['+' + cc, cc, 'Taiwan', '台灣', '臺灣', '台湾'] } : null;
      case 'address': return one(C.address);
      case 'loginPassword': return one(C.loginPassword);
      case 'zip': return one(C.zip);
      case 'nationality': return C.nationality ? { v: C.nationality, c: NAT } : null;
    }
    if (!p) return null;
    switch (key) {
      case 'lastName': return one(p.last);
      case 'firstName': return one(p.first);
      case 'fullName': return p.last && p.first ? one(p.last + ' ' + p.first) : null;
      case 'passport': return one(p.passport);
      case 'birth': return birthValue(p, el, sub);
      case 'gender': var g = genderWords(p); return g.length ? { c: g } : null;
    }
    return null;
  }
  // best option for a list: same text or value, then same number, then a whole word inside the text
  function pick(opts, cands) {
    var C2 = cands.filter(function (x) { return x != null && String(x) !== ''; }).map(lc), i, j;
    for (i = 0; i < C2.length; i++) for (j = 0; j < opts.length; j++)
      if (lc(opts[j].text) === C2[i] || lc(opts[j].value) === C2[i]) return opts[j];
    for (i = 0; i < C2.length; i++) {
      if (!/^\+?\d+$/.test(C2[i])) continue;
      var n = String(+C2[i].replace('+', ''));
      for (j = 0; j < opts.length; j++) {
        var dt = String(opts[j].text).replace(/\D/g, ''), dv = String(opts[j].value).replace(/\D/g, '');
        if ((dt && String(+dt) === n) || (dv && String(+dv) === n)) return opts[j];
      }
    }
    for (i = 0; i < C2.length; i++) {
      if (C2[i].length < 2 || /^\+?\d+$/.test(C2[i])) continue;
      var re = new RegExp('(^|[^a-z])' + C2[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z])', 'i');
      for (j = 0; j < opts.length; j++) if (re.test(lc(opts[j].text))) return opts[j];
    }
    return null;
  }
  // set the value the way typing would, so pages built with React and similar frameworks notice it
  function setVal(el, v) {
    var w = el.ownerDocument.defaultView;
    var proto = el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    try { el.focus({ preventScroll: true }); } catch (e) {}
    if (desc && desc.set) desc.set.call(el, v); else el.value = v;
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
    try { el.blur(); } catch (e) {}
  }
  function isEmpty(el) {
    if (el.tagName === 'SELECT') {
      var o = el.options[el.selectedIndex];
      return !o || o.value === '' || (el.selectedIndex === 0 && /選択|選擇|select|please|請|--|ー{2}|^-$/i.test(o.text));
    }
    return !norm(el.value);
  }
  function mark(el, ok) {
    el.style.outline = ok ? '3px solid #1e8e3e' : '3px solid #d93025';
    el.style.outlineOffset = '1px';
    if (ok && el.tagName !== 'LABEL') { el.style.backgroundColor = '#fff7c2'; el.style.color = '#111'; }
  }
  function radioText(r) {
    if (r.labels && r.labels.length) return labelText(r.labels[0]);
    if (r.closest('label')) return labelText(r.closest('label'));
    return r.nextSibling ? txt(r.nextSibling) : '';
  }

  function fill() {
    var docs = [document];
    for (var f = 0; f < window.frames.length; f++) { try { if (window.frames[f].document) docs.push(window.frames[f].document); } catch (e) {} }
    var BAD = /^(hidden|submit|button|reset|image|file|checkbox|range|color|search)$/i;
    var filled = 0, todo = [], had = 0;
    docs.forEach(function (doc) {
      var fields = [], radiosSeen = {};
      each(doc.querySelectorAll('input,select,textarea'), function (el) {
        if (el.closest('[data-ngy-ignore]')) return;
        var type = String(el.getAttribute('type') || el.type || '').toLowerCase();
        if (el.tagName === 'INPUT' && BAD.test(type)) return;
        if (el.disabled || el.readOnly) return;
        var isRadio = type === 'radio';
        if (isRadio) { if (!el.name || radiosSeen[el.name]) return; radiosSeen[el.name] = 1; }
        else if (!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)) return;
        var key = classify(el, doc.body);
        if (type === 'password' && key !== 'loginPassword') return;
        // a radio group whose choices read Male / Female or Mr / Ms is a gender question, whatever its heading says
        if (isRadio && key !== 'gender') {
          var opts = Array.prototype.filter.call(doc.getElementsByName(el.name), function (r) { return r.type === 'radio'; }).map(radioText);
          if (opts.filter(function (t) { return /^(male|female|man|woman|mr\.?|ms\.?|mrs\.?|miss|mstr|男|女|男性|女性)$/i.test(norm(t)); }).length >= 2) key = 'gender';
        }
        if (isRadio && key !== 'gender') return;
        fields.push({ el: el, key: key, radio: isRadio, sub: key === 'birth' ? ymd(el) : '' });
      });
      var hasCode = fields.some(function (x) { return x.key === 'phoneCode'; });
      // one more box than people = purchaser + every visitor, so the purchaser comes twice; counted per kind of box
      var total = {}, count = {};
      fields.forEach(function (x) { if (PERSON[x.key]) total[x.key + x.sub] = (total[x.key + x.sub] || 0) + 1; });
      fields.forEach(function (x) {
        var el = x.el, key = x.key;
        if (key === 'leave') return;
        if (!key || key === 'skip') { if (!x.radio && isEmpty(el)) { todo.push(el); mark(el, false); } return; }
        var p = null;
        if (PERSON[key]) {
          var k = key + x.sub, seq = total[k] === P.length + 1 ? [B].concat(ORDER) : ORDER;
          count[k] = (count[k] || 0) + 1; p = seq[count[k] - 1];
        }
        if (x.radio) {
          var group = Array.prototype.filter.call(el.ownerDocument.getElementsByName(el.name), function (r) { return r.type === 'radio'; });
          if (group.some(function (r) { return r.checked; })) { had++; return; }
          var g = p ? genderWords(p) : [];
          var m = g.length ? pick(group.map(function (r) { return { text: radioText(r), value: r.value, ref: r }; }), g) : null;
          if (m) { m.ref.click(); mark(m.ref.closest('label') || m.ref, true); filled++; }
          else { todo.push(el); mark(el.closest('label') || el, false); }
          return;
        }
        if (!isEmpty(el)) { had++; return; }
        var val = valueFor(key, el, x.sub, p, hasCode);
        if (!val) { todo.push(el); mark(el, false); return; }
        if (el.tagName === 'SELECT') {
          var o = pick(Array.prototype.map.call(el.options, function (op) { return { text: op.text, value: op.value }; }), val.c || [val.v]);
          if (!o) { todo.push(el); mark(el, false); return; }
          setVal(el, o.value);
        } else {
          if (val.v == null || val.v === '') { todo.push(el); mark(el, false); return; }
          setVal(el, val.v);
        }
        filled++; mark(el, true);
      });
    });
    return { filled: filled, todo: todo, had: had };
  }

  // panel: what was done, and every value one tap away for the boxes left in red
  function copy(text, btn) {
    var done = function () { var t = btn.getAttribute('data-t'); btn.textContent = '已複製'; setTimeout(function () { btn.textContent = t; }, 900); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { legacy(); });
    else legacy();
    function legacy() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('data-ngy-ignore', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) {} ta.remove();
    }
  }
  function panel(r) {
    var old = document.querySelector('[data-ngy-panel]'); if (old) old.remove();
    var box = document.createElement('div');
    box.setAttribute('data-ngy-panel', ''); box.setAttribute('data-ngy-ignore', '');
    box.style.cssText = 'position:fixed;top:10px;right:10px;z-index:2147483647;width:290px;max-height:calc(100vh - 20px);overflow:auto;'
      + 'background:#1f2a1f;color:#fff;font:13px/1.5 -apple-system,"PingFang TC","Microsoft JhengHei",sans-serif;border-radius:12px;'
      + 'box-shadow:0 8px 30px rgba(0,0,0,.4);padding:10px 12px 12px';
    var h = function (tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
    var top = h('div', 'display:flex;gap:6px;align-items:center;margin-bottom:6px');
    var ttl = h('b', 'flex:1;font-size:14px', '吉卜力填表');
    if (D.built) ttl.appendChild(h('span', 'font-weight:400;font-size:11px;color:#a9c1a9;margin-left:6px;white-space:nowrap', D.built + ' 版'));
    top.appendChild(ttl);
    var again = h('button', 'border:0;border-radius:6px;padding:4px 8px;background:#3b4d3b;color:#fff;cursor:pointer;font:inherit', '再填一次');
    var mini = h('button', 'border:0;border-radius:6px;padding:4px 8px;background:#3b4d3b;color:#fff;cursor:pointer;font:inherit', '收合');
    var close = h('button', 'border:0;border-radius:6px;padding:4px 8px;background:#3b4d3b;color:#fff;cursor:pointer;font:inherit', '×');
    top.appendChild(again); top.appendChild(mini); top.appendChild(close); box.appendChild(top);
    var sum = h('div', 'white-space:pre-line;margin-bottom:8px', '✅ 已填 ' + r.filled + ' 格（綠框）\n✋ 待手動 ' + r.todo.length + ' 格（紅框）' + (r.had ? '\n原本有值 ' + r.had + ' 格，沒有覆蓋' : '') + '\n卡號、驗證碼、同意勾選與送出請自己來');
    box.appendChild(sum);
    var body = h('div'); box.appendChild(body);
    var rows = [['購買人聯絡資料', [['Email', C.email], ['電話 國碼＋號碼', PHONE.intl], ['電話 不含國碼', PHONE.national], ['電話 0 開頭', PHONE.local], ['國籍', C.nationality], ['日本地址', C.address], ['登入密碼', C.loginPassword], ['郵遞區號', C.zip]]]];
    ORDER.forEach(function (p, i) {
      rows.push([(i === 0 ? '購買人　' : '同行 ' + i + '　') + (p.label || ''), [['姓 Surname', p.last], ['名 Given name', p.first], ['護照號碼', p.passport], ['生日', p.birth]]]);
    });
    rows.forEach(function (sec) {
      var items = sec[1].filter(function (x) { return x[1]; }); if (!items.length) return;
      body.appendChild(h('div', 'margin:8px 0 3px;color:#b8d8b8;font-weight:700', sec[0]));
      items.forEach(function (x) {
        var b = h('button', 'display:flex;width:100%;gap:8px;text-align:left;border:0;border-radius:6px;margin:2px 0;padding:5px 8px;background:#2c3a2c;color:#fff;cursor:pointer;font:inherit');
        var k = h('span', 'flex:none;width:92px;color:#a9c1a9', x[0]), v = h('span', 'flex:1;word-break:break-all;font-weight:700', x[1]);
        v.setAttribute('data-t', x[1]); b.appendChild(k); b.appendChild(v);
        b.onclick = function (e) { e.preventDefault(); copy(String(x[1]), v); };
        body.appendChild(b);
      });
    });
    again.onclick = function (e) { e.preventDefault(); panel(fill()); };
    mini.onclick = function (e) { e.preventDefault(); var hid = body.style.display === 'none'; body.style.display = sum.style.display = hid ? '' : 'none'; mini.textContent = hid ? '收合' : '展開'; };
    close.onclick = function (e) { e.preventDefault(); box.remove(); };
    document.body.appendChild(box);
    if (r.todo[0] && r.todo[0].scrollIntoView) { try { r.todo[0].scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
  }
  panel(fill());
})(__DATA__);

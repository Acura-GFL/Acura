// Phần xử lý nội dung: đọc nguồn tin, kiểm tra tóm tắt, dựng tin nhắn Discord.
export const ICONS = ['patch','hotfix','fix','season','boss','event','reward','class','barbarian','necromancer','sorcerer','druid','rogue','holy','warlock','item','gem','orb','quest','dungeon','buff','nerf','live','test','time','shop','league','system'];
const FALLBACK = { patch:'⚒️',hotfix:'🔥',fix:'⚙️',season:'💀',boss:'👹',event:'🚩',reward:'🎁',class:'⚔️',barbarian:'🪓',necromancer:'💀',sorcerer:'⚡',druid:'🐾',rogue:'🗡️',holy:'🛡️',warlock:'🔯',item:'🗡️',gem:'💎',orb:'🪙',quest:'📜',dungeon:'⛩️',buff:'⬆️',nerf:'⬇️',live:'👁️',test:'🧪',time:'⏳',shop:'💰',league:'🧭',system:'🗿' };

const ENT = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', rsquo:'’', lsquo:'‘', ldquo:'“', rdquo:'”', mdash:'—', ndash:'–', hellip:'…', trade:'™', reg:'®' };
export const decode = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);
const tidy = s => decode(s).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export const htmlToText = h => tidy(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/\r?\n/g, ' ')
  .replace(/<h[1-6][^>]*>/gi, '\n\n## ').replace(/<li[^>]*>/gi, '\n- ').replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|h[1-6]|ul|ol|div|tr|blockquote)>/gi, '\n').replace(/<[^>]+>/g, ''));
export const bbToText = b => tidy(b.replace(/\{STEAM_[^}]*\}\S*/g, '').replace(/\[previewyoutube[\s\S]*?\[\/previewyoutube\]/gi, '')
  .replace(/\[img[^\]]*\][\s\S]*?\[\/img\]/gi, '').replace(/\[h[1-6][^\]]*\]/gi, '\n\n## ').replace(/\[\*\]/g, '\n- ')
  .replace(/\[\/(p|h[1-6]|list|\*)\]/gi, '\n').replace(/\[\/?[a-z][^\]]*\]/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));

export function feedLinks(html) {
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*>/g)) {
    if (!m[0].includes('news-card-link')) continue;
    const u = m[0].match(/href="(\/en-us\/article\/(\d+)\/[^"]+)"/);
    if (u && !out.some(x => x.id === u[2])) out.push({ id: u[2], url: 'https://news.blizzard.com' + u[1] });
  }
  return out;
}
const meta = (h, p) => decode((h.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`)) || [])[1] || '');
export function article(html) {
  const s = html.indexOf('<section class="blog"');
  const body = s < 0 ? '' : html.slice(s, html.indexOf('</section>', s));
  const parts = meta(html, 'og:title').split(' — ');
  return { title: parts[0], product: parts[1] || '', image: meta(html, 'og:image'), body };
}
// Trang patch notes của Blizzard gộp nhiều bản vá: tách từng bản để báo riêng.
export function patchPanels(body) {
  const heads = [...body.matchAll(/<div class="panel-title">([\s\S]*?)<\/div>/g)];
  return heads.map((h, i) => ({ title: htmlToText(h[1]), text: htmlToText(body.slice(h.index + h[0].length, heads[i + 1]?.index ?? body.length)) }));
}
export function rssItems(xml) {
  const tag = (b, t) => ((b.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1] || '').replace(/^<!\[CDATA\[|\]\]>$/g, '');
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => ({
    title: decode(tag(m[1], 'title')), url: tag(m[1], 'link'), text: htmlToText(tag(m[1], 'description')).replace(/Read More\.?$/, '').trim(), date: Date.parse(tag(m[1], 'pubDate')) }));
}
export const norm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '');

const TZ = { PT:'America/Los_Angeles', PST:'America/Los_Angeles', PDT:'America/Los_Angeles', ET:'America/New_York', EST:'America/New_York', EDT:'America/New_York', UTC:'UTC', GMT:'UTC', CET:'Europe/Paris', CEST:'Europe/Paris', NZT:'Pacific/Auckland', NZST:'Pacific/Auckland', NZDT:'Pacific/Auckland' };
export function toUnix(local, tz) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(local || ''), zone = TZ[(tz || '').toUpperCase()];
  if (!m || !zone) return null;
  const want = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year:'numeric', month:'numeric', day:'numeric', hour:'numeric', minute:'numeric' }).formatToParts(t).map(x => [x.type, +x.value]));
    t += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return Number.isFinite(t) ? t / 1000 : null;
}

// Bỏ dòng có con số không xuất hiện trong bài gốc, để AI không thể bịa số liệu.
const nums = s => (s.match(/\d+(?:[.,]\d+)*/g) || []).map(n => n.replace(/,/g, '.').replace(/^0+(?=\d)/, ''));
export function verify(sum, source, ref = Date.now()) {
  const have = new Set(nums(source));
  // "December 31" trong bài gốc có thể được viết thành 31/12.
  'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').forEach((m, i) => { if (new RegExp(`\\b${m}[a-z]*\\.? \\d`, 'i').test(source)) have.add(String(i + 1)); });
  const ok = s => nums(s || '').every(n => have.has(n));
  const icon = i => ICONS.includes(i) ? i : 'quest';
  const sections = (sum.sections || []).map(s => ({ icon: icon(s.icon), title: s.title,
    items: (s.items || []).filter(b => b.key && b.text && ok(b.key + ' ' + b.text)).map(b => ({ icon: icon(b.icon), key: b.key, text: b.text })) }))
    .filter(s => s.title && ok(s.title) && s.items.length);
  // Bài không ghi năm: chọn năm gần ngày đăng nhất.
  const year = l => {
    const y = +l.slice(0, 4), at = n => Math.abs(Date.parse(n + l.slice(4, 10)) - ref), b = new Date(ref).getUTCFullYear();
    return have.has(String(y)) ? l : [b - 1, b, b + 1].sort((p, q) => at(p) - at(q))[0] + l.slice(4);
  };
  const times = (sum.times || []).map(t => ({ ...t, local: /^\d{4}-/.test(t.local || '') ? year(t.local) : '' })).filter(t => {
    const m = /^\d{4}-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(t.local || '');
    if (!m || !have.has(String(+m[2]))) return false;
    const h = String((+m[3] % 12) || 12);
    return (have.has(h) || have.has(String(+m[3]))) && new RegExp(`\\b${(t.tz || '').replace(/\W/g, '') || '~'}\\b`, 'i').test(source);
  });
  return { icon: icon(sum.icon), titleVi: ok(sum.titleVi) ? sum.titleVi : '', lead: ok(sum.lead) ? sum.lead : '', sections, times };
}

// Khi không có Gemini: lấy tiêu đề và gạch đầu dòng gốc (tiếng Anh).
export function plainSummary(item) {
  const sections = []; let cur = null;
  for (const line of item.text.split('\n').map(x => x.trim()).filter(Boolean)) {
    if (line.startsWith('## ')) { cur = { icon: guess(line), title: line.slice(3), items: [] }; sections.push(cur); }
    else if (cur && cur.items.length < 3) { const t = line.replace(/^- /, ''); if (t.length > 25) cur.items.push({ icon: guess(t), key: '', text: t.length > 170 ? t.slice(0, 167) + '…' : t }); }
  }
  const lead = item.text.split('\n').find(l => l.trim().length > 30 && !/^(##|- )/.test(l)) || '';
  return { icon: guess(item.title), titleVi: '', lead: lead.length > 280 ? lead.slice(0, 277) + '…' : lead, sections: sections.filter(s => s.items.length).slice(0, 6), times: [] };
}
export function guess(t) {
  const r = [[/hotfix/i,'hotfix'],[/patch|build #/i,'patch'],[/livestream|twitch|stream/i,'live'],[/ptr|test realm|beta/i,'test'],[/barbarian/i,'barbarian'],[/necromancer|witch\b/i,'necromancer'],[/sorcer|wizard/i,'sorcerer'],[/druid/i,'druid'],[/rogue|demon hunter/i,'rogue'],[/paladin|crusader|templar/i,'holy'],[/warlock/i,'warlock'],[/fixed|bug/i,'fix'],[/mystery box|microtransaction|bundle|shop|supporter/i,'shop'],[/free|reward|gift/i,'reward'],[/league|expansion|exilecon/i,'league'],[/season/i,'season'],[/boss|reaper/i,'boss'],[/gem\b/i,'gem'],[/currency|orb/i,'orb'],[/unique|item|weapon|drop/i,'item'],[/dungeon|map/i,'dungeon'],[/quest/i,'quest'],[/class|skill/i,'class'],[/event|darkening|blight/i,'event']];
  return (r.find(([x]) => x.test(t)) || [0, 'quest'])[1];
}

export function buildMessage(item, sum, game, emoji = {}) {
  const e = n => emoji[n] ? `<:gfl_${n}:${emoji[n]}>` : FALLBACK[n];
  const clean = s => String(s).replace(/```/g, '').replace(/@(everyone|here)/g, '@\u200b$1').replace(/\s+/g, ' ').trim();
  const b = s => clean(s).replace(/\*/g, '');
  const head = [
    '```ansi', `\u001b[1;${game.ansi}m◆ ${game.name} ◆\u001b[0m`, `\u001b[1;37m${b(sum.titleVi || item.title).toUpperCase()}\u001b[0m`, '```',
    sum.lead ? `### ${e(sum.icon)} ${b(sum.lead)}` : ''].filter(Boolean).join('\n');
  const times = sum.times.map(t => [t, toUnix(t.local, t.tz)]).filter(x => x[1]).map(([t, u]) => `${e('time')} **${b(t.label)}:** <t:${u}:F> (<t:${u}:R>)`);
  const tail = (times.length ? '\n\n' + times.join('\n') : '') + `\n\n━━━━━━━━━━━━━━━━━━\n${e('quest')} **[ĐỌC BÀI GỐC](${item.url})**`;
  let body = '', cut = false;
  for (const s of sum.sections) {
    let sec = `\n\n## ${e(s.icon)} ${b(s.title).toUpperCase()}`, n = 0;
    for (const i of s.items) {
      const line = `\n> ${e(i.icon)} ${i.key ? `**${b(i.key)}:** ` : ''}${clean(i.text)}`;
      if (head.length + body.length + sec.length + line.length + tail.length > 3900) { cut = true; break; }
      sec += line; n++;
    }
    if (n) body += sec;
    if (cut) break;
  }
  if (cut) body += '\n-# Còn nội dung khác trong bài gốc.';
  return { embeds: [{ color: parseInt(game.color, 16), description: head + body + tail, ...(item.image ? { image: { url: item.image } } : {}),
    footer: { text: `${game.farewell}` }, ...(item.date ? { timestamp: new Date(item.date).toISOString() } : {}) }], allowed_mentions: { parse: [] } };
}

// Asistanın söhbət testi: node --experimental-strip-types scripts/talk-test.mjs
// Hər sətir: [cümlə, gözlənən niyyət]. null = söhbət deyil (serverə getməlidir).
const m = await import(new URL('../lib/talk.ts', import.meta.url));
const c = { name: 'Elxan', user: 'Elxan', styles: ['dost'] };
const T = [
  ['salam', 'hello'], ['Salam!', 'hello'], ['slm', 'hello'], ['salaaam', 'hello'], ['salam aleykum', 'hello'], ['салам', 'hello'], ['privet', 'hello'], ['hey', 'hello'],
  ['necəsən', 'howru'], ['necesen', 'howru'], ['nəcəsən', 'howru'], ['nesesen', 'howru'], ['necesn', 'howru'], ['ncsn', 'howru'], ['нечəсəн', 'howru'], ['necəsən?', 'howru'],
  ['nə var nə yox', 'howru'], ['kefin necədi', 'howru'], ['halın necədir', 'howru'], ['как дела', 'howru'],
  ['salam necəsən', 'howru'], ['Salam, necəsən?', 'howru'],
  ['nə edirsən', 'doing'], ['neynirsən', 'doing'], ['sən neynirsən', 'doing'], ['nə işləyirsən', 'doing'],
  ['nə edə bilərik', 'can'], ['Nə edə bilərik?', 'can'], ['nə edə bilərsən', 'can'], ['nə bacarırsan', 'can'], ['kömək et', 'can'], ['nə edək', 'can'], ['başqa nə var', 'can'], ['menyu', 'can'], ['nə təklif edirsən', 'can'],
  ['yaxşıyam', 'fine'], ['yaxsiyam', 'fine'], ['əlayam', 'fine'], ['pis deyiləm', 'fine'], ['normalam', 'fine'],
  ['sağ ol', 'thanks'], ['sagol', 'thanks'], ['təşəkkür edirəm', 'thanks'], ['tesekkurler', 'thanks'], ['tsk', 'thanks'], ['çox sağ ol', 'thanks'], ['спасибо', 'thanks'],
  ['hələlik', 'bye'], ['görüşənədək', 'bye'], ['getdim', 'bye'],
  ['gecən xeyrə', 'night'], ['yatıram', 'night'], ['sabahın xeyir', 'morning'], ['axşamın xeyir', 'evening'],
  ['sən kimsən', 'whoami'], ['sen kimsen', 'whoami'], ['adın nədir', 'name'],
  ['lətifə de', 'joke'], ['letife', 'joke'], ['zarafat elə', 'joke'], ['məni güldür', 'joke'], ['haha', 'laugh'], ['hahaha', 'laugh'],
  ['kefim yoxdur', 'sad'], ['darıxıram', 'sad'], ['qəmginəm', 'sad'], ['yorulmuşam', 'tired'], ['yorğunam', 'tired'], ['darıxdım', 'bored'],
  ['xəstəyəm', 'sick'], ['başım ağrıyır', 'sick'], ['acmışam', 'hungry'], ['nə bişirim', 'hungry'],
  ['motivasiya ver', 'motiv'], ['bacarmıram', 'motiv'], ['məsləhət ver', 'advice'],
  ['səni sevirəm', 'love'], ['sən əlasan', 'praise'], ['afərin', 'praise'], ['axmaq', 'insult'], ['bağışla', 'sorry'],
  ['haradasan', 'where'], ['dostum ol', 'friend'], ['nə sevirsən', 'likes'], ['gözlə', 'wait'],
  ['saat neçədir', 'time'], ['bu gün hansı gündür', 'date'], ['ad günüm', 'birthday'],
  ['adminə yazmaq istəyirəm', 'admin'], ['admine yazmaq isdeyrem', 'admin'], ['rəhbərliklə əlaqə', 'admin'],
  ['hə', 'yes'], ['ok', 'yes'], ['yox', 'no'],
  // xidmət sualları — söhbət sayılmamalıdır (null = serverə)
  ['elektrik lazımdır', null], ['işıqçı lazımdır', null], ['kombi ustası', null], ['su yoxdur', null], ['işıq var?', null], ['aptek hardadır', null],
  ['tibb bacısı lazımdır', null], ['karqomat hardadır', null], ['lift xarabdır', null], ['kondisioner ustası lazımdır', null], ['market', null],
  ['qaz kəsilib', null], ['santexnik nömrəsi', null], ['usta lazımdır', null],
  // salam + əsl müraciət — salam kimi yox, müraciət kimi (serverə)
  ['Salam, mənə usta lazımdır', null], ['salam usta lazimdi', null], ['slm su yoxdu', null], ['Salam, lift işləmir', null],
  ['salam aptek hardadir', null], ['Salam! Kombi ustası lazımdır', null], ['privet нужен электрик', null], ['salam isiq yoxdur', null],
  ['salam qaz kesilib', null], ['salam, elektrik lazımdır', null],
  // yazı səhvləri / qısa salam variantları — yenə salam
  ['salam dostum', 'hello'], ['salam elxan', 'hello'], ['salam qardaş', 'hello'], ['salam əzizim', 'hello'],
];
let ok = 0; const bad = [];
for (const [q, want] of T) {
  const r = m.talk(q, c);
  const got = r ? r.k : null;
  if (got === want) ok++; else bad.push(`  ✗ «${q}» → ${got} (gözlənən: ${want})`);
}
console.log(`${ok}/${T.length} düz`);
if (bad.length) { console.log(bad.join('\n')); process.exitCode = 1; }

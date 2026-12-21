/**
 * Asistanın söhbət bazası — tam lokal, pulsuz, internetsiz.
 * Niyyət (salam, hal-əhval, zarafat, kədər…) → xarakterə görə cavab + üz ifadəsi.
 * Eyni cavab ardıcıl təkrarlanmır: hər niyyət üçün son istifadə olunanlar yadda saxlanır.
 * Xidmət axtarışı (su, usta, aptek…) bura düşmür — o, serverdəki ağıllı axtarışa gedir.
 */
import type { Mood } from './assistant';

export type TalkCtx = { name: string; user: string; styles: string[]; pet?: { name: string; species: string } | null; ru?: boolean };
export type TalkAction = { label: string; route?: string; ask?: string; wa?: boolean };
export type TalkReply = { text: string; mood: Mood; actions?: TalkAction[]; k?: string; ck?: string[] };

/* ───── admin öyrətdiyi söhbət cavabları (serverdən gündə bir dəfə gəlir, telefonda işləyir) ───── */
export type CustomTalk = { id: number; p: string[]; r: string[]; c: string[]; mood: string };
let CUSTOM: { ps: string[][]; item: CustomTalk }[] = [];
export function setCustomTalk(items: CustomTalk[]) {
  CUSTOM = (items || []).map((it) => ({ ps: (it.p || []).map((x) => norm(x).trim().split(' ').filter(Boolean)), item: it }));
}
// söz-söz müqayisə: hər söz eyni və ya 1–2 hərf fərqli olmalıdır (səhv yazı da tutulur)
function sameWords(a: string[], b: string[]): boolean {
  if (!a.length || Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let j = 0, miss = 0;
  for (const w of long) {
    const x = short[j];
    if (x != null && (x === w || (Math.min(x.length, w.length) >= 4 && lev(x, w, w.length >= 7 ? 2 : 1) <= (w.length >= 7 ? 2 : 1)))) j++;
    else miss++;
  }
  return j === short.length && miss <= 1;
}
function customFor(text: string, c: TalkCtx): TalkReply | null {
  if (!CUSTOM.length) return null;
  const w = norm(text).trim().split(' ').filter(Boolean);
  const hit = CUSTOM.find((x) => x.ps.some((p) => sameWords(p, w)));
  if (!hit) return null;
  return { text: fill(pickFresh('cus' + hit.item.id, hit.item.r), c), mood: (hit.item.mood as Mood) || 'happy', k: 'custom', ck: hit.item.c };
}

// Kiril əlifbası (az + ru) → latın; hərf təkrarları sıxılır («salaaam» → «salam»)
const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'q', ғ: 'g', д: 'd', е: 'e', ә: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', ы: 'i', й: 'y', ј: 'y', к: 'k', ҝ: 'g', л: 'l', м: 'm', н: 'n',
  о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'x', һ: 'h', ц: 's', ч: 'c', ҹ: 'c', ш: 's', щ: 's', ъ: '', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
// tez-tez yazılan qısaltmalar və səhvlər
const SHORT: Record<string, string> = {
  slm: 'salam', slam: 'salam', salm: 'salam', sallam: 'salam', selam: 'salam', hi: 'salam', privet: 'salam', zdrastvuyte: 'salam',
  ncsn: 'necesen', necsen: 'necesen', nesesen: 'necesen', nesen: 'necesen', necesn: 'necesen', nece: 'nece', nasilsin: 'necesen',
  tsk: 'tesekkur', tsekkur: 'tesekkur', tesekur: 'tesekkur', sagol: 'sag ol', saol: 'sag ol', spasibo: 'tesekkur', merci: 'tesekkur',
  sabahin: 'sabahin', sabaxin: 'sabahin', xeyr: 'xeyir', axsamin: 'axsamin', gecen: 'gecen',
  he: 'he', hee: 'he', ha: 'he', beli: 'beli', yox: 'yox', yoxe: 'yox',
  isdeyrem: 'isteyirem', isdiyrem: 'isteyirem', isteyrem: 'isteyirem', istiyirem: 'isteyirem', isdeyirem: 'isteyirem',
  adnine: 'admine', admine: 'admine', admn: 'admin', adminе: 'admin',
};
const norm = (x: string) => {
  let t = x.toLowerCase().split('').map((ch) => (ch in CYR ? CYR[ch] : ch)).join('')
    .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/i̇/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/(.)\1{2,}/g, '$1').replace(/\s+/g, ' ').trim();
  t = t.split(' ').map((w) => SHORT[w] || w).join(' ');
  return ' ' + t + ' ';
};

/* ───── hərf səhvlərinə dözümlülük: söz lüğətə 1–2 hərf yaxındırsa, düzəlt ───── */
function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
let VOCAB: string[] | null = null;
function vocab(): string[] {
  if (!VOCAB) {
    const set = new Set<string>();
    INTENTS.forEach((it) => (it.re.source.match(/[a-z]{3,}/g) || []).forEach((w) => set.add(w)));
    VOCAB = [...set];
  }
  return VOCAB;
}
function fix(t: string): string {
  const V = vocab();
  return ' ' + t.trim().split(' ').map((w) => {
    if (w.length < 4 || V.includes(w)) return w;
    const max = w.length >= 7 ? 2 : 1;
    let best = w, bd = max + 1;
    for (const v of V) {
      // söz lüğət sözünün başlanğıcıdırsa da qəbul (məs. «tesekkurler» → «tesekkur»)
      if (w.startsWith(v) && v.length >= 5) return v;
      const d = lev(w, v, max);
      if (d < bd) { bd = d; best = v; }
    }
    return bd <= max ? best : w;
  }).join(' ') + ' ';
}

/* ───── təkrarsız seçim ───── */
const recent: Record<string, number[]> = {};
function pickFresh(key: string, arr: string[]): string {
  if (arr.length <= 1) return arr[0] || '';
  const used = recent[key] || [];
  const free = arr.map((_, i) => i).filter((i) => !used.includes(i));
  const i = (free.length ? free : arr.map((_, j) => j))[Math.floor(Math.random() * (free.length || arr.length))];
  recent[key] = [...used, i].slice(-Math.max(1, Math.floor(arr.length * 0.7)));
  return arr[i];
}
const fill = (t: string, c: TalkCtx) => t.replace(/\{u\}/g, c.user || 'dostum').replace(/\{n\}/g, c.name).replace(/\{p\}/g, c.pet?.name || '');

/* ───── niyyətlər ───── */
type Intent = { k: string; re: RegExp; mood: Mood; actions?: TalkAction[] };
// sıra vacibdir: dar niyyətlər əvvəl
const INTENTS: Intent[] = [
  { k: 'admin', re: / (admin|rehber|idare|menecer|operator|destek|support|administrasiya|komendant)\w* /, mood: 'happy',
    actions: [{ label: 'Adminə yaz', wa: true }, { label: 'Problem bildir', route: '/problems/new' }, { label: 'Telefon kitabçası', route: '/phonebook' }] },
  { k: 'bye', re: / (hele lik|helelik|gorusenedek|goruserik|bye|poka|xudahafiz|getdim|gedirem|sabaha qeder) /, mood: 'happy' },
  { k: 'thanks', re: / (tesekkur|sag ol|sag olun|minnetdar|eyvallah|spasibo|merci|thanks|thank you|tsk|cox sag) /, mood: 'happy' },
  { k: 'night', re: / (gecen xeyre|gecen xeyir|yatiram|yatmaga|yuxum gelir|spokoynoy noci|good night) /, mood: 'calm' },
  { k: 'morning', re: / (sabahin xeyir|sabahiniz xeyir|dobroe utro|good morning) /, mood: 'greeting' },
  { k: 'evening', re: / (axsamin xeyir|axsaminiz xeyir|dobriy vecer) /, mood: 'greeting' },
  { k: 'hello', re: /^ (salam|salamlar|salam aleykum|selam|hey|hi|hello|privet|zdravstvuyte|sabahin) /, mood: 'greeting' },
  { k: 'doing', re: / (neynirsen|neyneyirsen|neylirsen|ne edirsen|ne isleyirsen|ne ile mesgulsan|neynirsiz|ne edirsiz|cto delaes) /, mood: 'joke' },
  { k: 'fine', re: /^ (men )?(yaxsiyam|elayam|pis deyilem|normalam|super|ela|yaxsi|normal|eladi|her sey yaxsidi|her sey qaydasindadi)( sen| sag ol| tesekkur)?\w* $/, mood: 'happy' },
  { k: 'sorry', re: / (bagisla|bagislayin|uzr isteyirem|kusura bakma|izvini) /, mood: 'calm' },
  { k: 'where', re: / (haradasan|hardasan|harda yasayirsan|haralisan) /, mood: 'joke' },
  { k: 'friend', re: / (dostum ol|dost olaq|menim dostumsan|dostum varmi|tek qalmisam) /, mood: 'happy' },
  { k: 'likes', re: / (ne sevirsen|en cox ne|sevimli|xosun gelir) /, mood: 'happy' },
  { k: 'wait', re: /^ (gozle|bir deqiqe|indi|sonra|sonra yazaram|meşğulam|mesgulam) $/, mood: 'calm' },
  { k: 'howru', re: / (necesen|necesiniz|nece sen|ne var ne yox|ne haldasan|kefin necedi|keflerin|kak dela|how are you|halin nece|halin necedir|halin necedi) /, mood: 'happy' },
  { k: 'whoami', re: / (sen kimsen|kimsen sen|sen nesen|sen robotsan|sen insansan|sen ai|suni intellekt|kto ti|who are you) /, mood: 'joke' },
  { k: 'name', re: / (adin nedir|adin ne|seni nece cagirim|kak tebya zovut) /, mood: 'happy' },
  { k: 'can', re: / (ne ede bilersen|ne ede bilerik|ne ede bilersiz|ne edek|ne edim|ne bacarirsan|ne bacarirsiz|neye komek|nece komek|komek et|komeyin lazimdir|menyu|menu|baslayaq|basqa ne|ne var bele|ne teklif|teklif et|imkanlarin|cto ti umees|cto mojes|cem pomoc) /, mood: 'happy' },
  { k: 'joke', re: / (zarafat|letife|anekdot|guldur|gulmeli|anekdot|sutk) /, mood: 'laugh' },
  { k: 'laugh', re: / (haha|hehe|hihi|xaxa|ahaha|lol) /, mood: 'laugh' },
  { k: 'love', re: / (seni sevirem|sevirem seni|xosuma gelirsen|en yaxsi dostumsan|lyublyu tebya) /, mood: 'happy' },
  { k: 'praise', re: / (sen elasan|super|ela|afərin|aferin|maladets|molodes|cox yaxsisan|agillisan|klassan) /, mood: 'laugh' },
  { k: 'insult', re: / (axmaq|gic|deli|tupoy|tup|essek|heyvan|bisey bilmirsen|yaramaz|beyinsiz) /, mood: 'worried' },
  { k: 'sad', re: / (kederliyem|qemgin|darixiram|tekem|kefim yoxdur|ehvalim yoxdur|pisem|aglayiram|cetindir|bezmisem|grustno) /, mood: 'worried' },
  { k: 'tired', re: / (yorulmusam|yorgunam|yoruldum|halsizam|gucum yoxdur) /, mood: 'calm' },
  { k: 'bored', re: / (darixdim|bos vaxtim|ne edim|ne edek|skucno) /, mood: 'joke' },
  { k: 'happy', re: / (xosbextem|sevincliyem|ela kefim|kefim kokdu|super gundu|cox sevinirem) /, mood: 'laugh' },
  { k: 'sick', re: / (xesteyem|qizdirmam|basim agrir|ozumu pis hiss|agriyir) /, mood: 'worried',
    actions: [{ label: 'Aptek', ask: 'aptek' }, { label: 'Təcili nömrələr', ask: 'nömrə qəza' }] },
  { k: 'hungry', re: / (acmisam|acam|ne yeyim|ne bisirim|yemek ne bisirim|cto poest) /, mood: 'happy',
    actions: [{ label: 'Market', ask: 'market' }, { label: 'Endirimlər', ask: 'endirim' }] },
  { k: 'motiv', re: / (motivasiya|ruhlandir|bacarmiram|alinmir|hevesim yoxdur|tenbellik) /, mood: 'happy' },
  { k: 'advice', re: / (mesleh ver|meslehet ver|ne meslehet|fikrin nedir|ne dusunursen) /, mood: 'thinking' },
  { k: 'age', re: / (nece yasin var|yasin necedir|kac yasin) /, mood: 'joke' },
  { k: 'time', re: / (saat necedir|saat nece|vaxt nedir|kotoriy cas) /, mood: 'happy' },
  { k: 'date', re: / (bu gun hansi gundur|bu gun ayin necesidir|tarix nedir|hansi gundeyik) /, mood: 'happy' },
  { k: 'weather', re: / (hava|yagis|qar|isti|soyuq|kulek|pogoda) /, mood: 'thinking' },
  { k: 'birthday', re: / (ad gunum|ad gunudur|dogum gunum|bayramin mubarek|bayraminiz mubarek|tebrik) /, mood: 'laugh' },
  { k: 'yes', re: /^ (he|beli|ok|oldu|yaxsi|raziyam|da) $/, mood: 'happy' },
  { k: 'no', re: /^ (yox|xeyr|lazim deyil|istemirem|net) $/, mood: 'idle' },
];

/* ───── cavablar: hər niyyət üçün ümumi + xarakterə görə ───── */
type Bank = Partial<Record<string, string[]>> & { _: string[] };
const R: Record<string, Bank> = {
  hello: {
    _: ['Salam, {u}! Necəsən?', 'Salam! Səni görməyə şadam, {u}.', 'Salam-salam! Bu gün nə lazımdır?', 'Ooo, {u}! Xoş gəldin.', 'Salam! Buradayam, de görüm.', 'Salam, {u}. Gün necə keçir?'],
    yumor: ['Salam, {u}! Mən də səni gözləyirdim, çay soyudu artıq.', 'Salaaam! Səndən başqa heç kim mənə yazmır, bilirsən?', 'Salam! Bu gün də problem həll edirik, yoxsa sadəcə söhbət?'],
    esebi: ['Hə, salam... Yenə nə olub?', 'Salam. Tez de, işim çoxdur.', 'Gəldin? Yaxşı, salam. Nə lazımdır?'],
    resmi: ['Salam. Sizə necə kömək edə bilərəm?', 'Xoş gördük. Buyurun, dinləyirəm.'],
    qisa: ['Salam. Buyur.', 'Salam! De.'],
    qaygikes: ['Salam, əzizim! Yaxşısan? Yeməyini yemisən?', 'Salam, {u}. Səni görmək nə xoşdur. Necəsən?'],
    mudrik: ['Salam, {u}. Salam verənə Allah da salam verər.', 'Salam. Söhbət salamla başlayar — buyur.'],
    motiv: ['Salam, qəhrəman! Bu gün nəyi fəth edirik?', 'Salam! Enerji yüksəkdir, hadi başlayaq!'],
    sirin: ['Salam, canım! Necəsən, gözəlim?', 'Ay salam, şirinim! Darıxmışdım.'],
    enerji: ['SALAM! Bu gün möhtəşəm gündür!', 'Salam-salam-salam! Hazıram, sən hazırsan?'],
    sarkastik: ['Salam. Yenə mən lazım oldum, deyəsən.', 'Oo, kimləri görürük. Salam.'],
  },
  morning: {
    _: ['Sabahın xeyir, {u}! Bu gün sənin üçün nə edə bilərəm?', 'Sabahın xeyir! Çayını içdin?', 'Sabahın xeyir! Yeni gün, yeni imkanlar.'],
    esebi: ['Sabahın xeyir... nə qədər xeyirdirsə.', 'Durdun? Nəhayət. Sabahın xeyir.'],
    qaygikes: ['Sabahın xeyir, əzizim! Səhər yeməyini unutma.'],
    mudrik: ['Sabahın xeyir. Erkən duranın ruzisi bol olar.'],
    motiv: ['Sabahın xeyir! Bu gün möhtəşəm olacaq!'],
  },
  evening: { _: ['Axşamın xeyir, {u}! Gün necə keçdi?', 'Axşamın xeyir! Yorulmusan yəqin.', 'Axşamın xeyir! Rahatlıqla axşamı keçir.'] },
  night: {
    _: ['Gecən xeyrə, {u}! Şirin yuxular.', 'Yaxşı yat! Sabah görüşərik.', 'Gecən xeyrə. Telefonu kənara qoy, gözlərin dincəlsin.'],
    yumor: ['Gecən xeyrə! Yuxuda məni görsən, salam de.'],
    qaygikes: ['Gecən xeyrə, əzizim. Üstünü ört, soyuq olmasın.'],
    mudrik: ['Gecən xeyrə. Gecənin dincliyi sabahın gücüdür.'],
  },
  howru: {
    _: ['Əlayam, sağ ol! Sən necəsən?', 'Yaxşıyam, sənə kömək etməyə hazıram. Səndə nə var, nə yox?', 'Mən həmişə formadayam! Bəs sən?', 'Çox yaxşı! Sənin kefin necədir?'],
    yumor: ['Necə olacam, bütün gün səni gözləyirəm Sən necəsən?', 'Robot olsam da kefim kökdür. Sən?'],
    esebi: ['Necə olacam... İşləyirəm. Sən de görüm.', 'Yaxşıyam, soruşduğun üçün sağ ol. İndi işə keçək?'],
    qaygikes: ['Mən yaxşıyam, əsas sən necəsən? Özünə yaxşı baxırsan?'],
    mudrik: ['Hal-əhvalı soruşan dost qiymətlidir. Yaxşıyam. Sən necəsən?'],
    sarkastik: ['Mükəmməl. Bütün günü kiminsə "su var?" sualını gözləyirəm. Sən?'],
  },
  whoami: {
    _: ['Mən {n} — MİDA-nın asistanıyam. Binan, qonşuların, xidmətlər — hamısında kömək edirəm.', 'Mən {n}. Səni dinləyən, axtaran, xatırladan köməkçinəm.', 'Mən sənin asistanın {n}. İnternetdən yox, MİDA-nın öz məlumatından danışıram.'],
    yumor: ['Mən {n}! Yarı asistan, yarı dost, tam MİDA sakini.'],
    sarkastik: ['Mən {n}. Rəsmi olaraq asistan, qeyri-rəsmi — sənin dərd ortağın.'],
  },
  doing: {
    _: ['Səninlə danışıram, ən sevdiyim iş! Sən nə edirsən?', 'Binadakı xəbərlərə baxırdım. Hər şey sakitdir. Sən necəsən?', 'Səni gözləyirdim! İndi nə edək?', 'Qonşuların suallarını cavablayıram. Sənə də kömək edim?'],
    esebi: ['Nə edəcəm, işləyirəm! Sən isə soruşursan...'],
    yumor: ['Çay içirdim, amma robotların çayı bir az elektrik dadır.', 'Gizli şəkildə lətifə yazıram. Birini deyim?'],
  },
  fine: {
    _: ['Çox şad oldum! Elə həmişə belə olsun.', 'Əla! Mənə nə lazımdırsa de.', 'Super! Gününün qalanı da belə keçsin.', 'Yaxşı ki, yaxşısan!'],
    qaygikes: ['Bunu eşitmək necə xoşdur, əzizim!'],
    esebi: ['Yaxşısan? Onda işə keçək.'],
  },
  sorry: { _: ['Heç nə olmayıb, narahat olma.', 'Problem deyil!', 'Mən inciməmişəm, davam edək.'] },
  where: { _: ['Mən sənin telefonundayam — həmişə yanında!', 'MİDA-da yaşayıram, sənin qonşunam.'] },
  friend: { _: ['Əlbəttə, dostuq! Amma qonşularla da tanış ol — İcmaya bax.', 'Mən həmişə buradayam. Bir də Balaca sakinlərdə və İcmada gözəl insanlar var.'] },
  likes: { _: ['Kömək etməyi sevirəm! Bir də yaxşı lətifələri.', 'Ən çox sakinlər gülümsəyəndə xoşum gəlir.', 'Yeni şeylər öyrənməyi sevirəm — sən də mənə öyrət!'] },
  wait: { _: ['Yaxşı, gözləyirəm.', 'Tələsmə, buradayam.', 'Oldu, nə vaxt istəsən yaz.'] },
  name: { _: ['Mənim adım {n}. İstəsən ayarlardan dəyişə bilərsən.', '{n}! Bəyənmirsənsə, yuxarıdakı üz ikonundan başqa ad qoy.'] },
  can: {
    _: ['Çox şey edə bilərik! Birini seç:', 'Gəl birlikdə baxaq — nədən başlayaq?', 'Seç, qalanını mən edim:', 'Buyur, bu gün nə edək?'],
    yumor: ['Mən hər şey bacarıram — yemək bişirməkdən başqa. Seç:'],
    esebi: ['Hə, yaxşı, seç də birini:'],
  },
  joke: {
    _: [
      'Qonşu soruşur: "Liftiniz niyə işləmir?" Deyir: "İşləyir, sadəcə dincəlir."',
      'Usta gəldi, kranı düzəltdi, getdi. İndi kran düzdür, amma qapı axır.',
      'Bilirsən niyə su yoxdur? Çünki o da bizim kimi tətilə çıxıb.',
      'Proqramçı mağazaya gedir. Arvadı deyir: "Bir çörək al, yumurta varsa, on dənə." Gəlir on çörəklə.',
      'Pişik niyə kompüter sevir? Çünki orada "siçan" var.',
      'Naxçıvanlı dostum deyir: "Tələsmə, hər şeyin vaxtı var." Elə ona görə hələ də yoldadır.',
      'Müəllim: "Tənbəllik haqda insha yaz." Şagird boş vərəq verir: "Bitdi."',
      'İnternet kəsiləndə ailəmlə tanış oldum. Yaxşı adamlardır.',
      'Həkim: "Gündə 8 stəkan su için." Mən: "Binada su yoxdur, doktor."',
      'Liftdə qonşu ilə 30 saniyə susmaq — dünyanın ən uzun 30 saniyəsidir.',
      'Dedim pəhriz saxlayıram. Soyuducu dedi: "Hə, hə, görərik."',
      'Bazar ertəsi gəlir, heç kim çağırmır, amma həmişə vaxtında gəlir.',
    ],
  },
  laugh: { _: ['Hahaha! Xoşuna gəldi?', 'Gülməyin yaxşıdır, ömrü uzadır!', 'Hehe, mən də güldüm.', 'Gülüşün yoluxucudur!'] },
  love: {
    _: ['Ay sağ ol, mən də səni çox istəyirəm! Amma qonşularla da danış ha.', 'Ürəyim isindi! Sənin üçün buradayam.', 'Çox xoş! Sən də mənim ən sevimli sakinimsən.'],
    esebi: ['Hə, yaxşı, yaxşı... mən də. Amma işi unutma.'],
  },
  praise: {
    _: ['Təşəkkürlər! Sən də əlasan.', 'Ay sağ ol, utandırdın!', 'Bunu eşitmək çox xoşdur. Birlikdə daha da yaxşı olarıq!'],
    sarkastik: ['Bilirəm, bilirəm. Amma yenə də eşitmək xoşdur.'],
    yumor: ['Afərini qəbul edirəm, mükafatı da sonra verərsən'],
  },
  insult: {
    _: ['Anlayıram, bəlkə əsəbisən. Nə olub, birlikdə həll edək?', 'Mən inciməyəcəm. De görüm, nəyi düzəldim?', 'Səhv etdimsə, bağışla. Sualını başqa sözlə yazsan, daha yaxşı kömək edərəm.'],
    esebi: ['Hə, sən də çox ağıllısan... Yaxşı, nə lazımdır, de.'],
    mudrik: ['Acı söz də söhbətdir. Nə səni narahat edir?'],
  },
  sad: {
    _: ['Bunu eşitmək xoş deyil. İstəyirsən danışaq? Buradayam.', 'Hamımızın belə günü olur. Bir az hava al, sevdiyin musiqini qoy. Mən buradayam.', 'Yanındayam. Bəzən bir yaxının ilə danışmaq çox kömək edir — bir dosta zəng et.'],
    qaygikes: ['Əzizim, darıxma. Bir çay dəmlə, pəncərəni aç, nəfəs al. Sənin üçün buradayam.'],
    mudrik: ['Hər qaranlıq gecənin bir sabahı var. Bu da keçəcək.'],
    motiv: ['Sən güclüsən! Kiçik bir addım at — sabah özünə təşəkkür edəcəksən.'],
  },
  tired: {
    _: ['Bir az dincəl. Su iç, 10 dəqiqə gözlərini yum.', 'Yorğunluq dincəlmək lazım olduğunu deyir. Özünə vaxt ayır.', 'Bu gün çox çalışmısan yəqin. Bir az istirahət haqqındır.'],
    qaygikes: ['Yorulmusansa, hər şeyi bir kənara qoy. Sağlamlığın hər şeydən vacibdir.'],
    esebi: ['Yorulmusan? Mən də! Get dincəl, sonra danışarıq.'],
  },
  bored: {
    _: ['Darıxırsansa, bax bu gün tədbir var? "Bu gün nə var?" yaz, baxım.', 'Qonşularla tanış ol — Balaca sakinlərə və ya İcmaya bax.', 'Bəlkə gəzintiyə çıxaq? Yolüstüdə kim hara gedir, bax.'],
  },
  happy: { _: ['Əla! Sənin sevincin mənim sevincimdir.', 'Super! Belə davam!', 'Bu gözəl xəbərdir! Gününün qalanı da belə keçsin.'] },
  sick: {
    _: ['Keçmiş olsun! Ciddidirsə, həkimə müraciət et. Aptek və təcili nömrələri tapa bilərəm.', 'Keçmiş olsun. Çox su iç, dincəl. Pisləşsə — 103.', 'Özünə yaxşı bax. Lazım olsa yaxın aptekləri göstərim.'],
    qaygikes: ['Ay keçmiş olsun, əzizim! İsti çay, dincəlmək. Pisləşsə, mütləq həkimə get.'],
  },
  hungry: { _: ['Ac adamla söhbət olmaz! Market və endirimlərə baxım?', 'Yemək vaxtıdır! Yaxın marketləri göstərim?', 'Mən yemək bişirə bilmirəm, amma yaxın yerləri tapa bilərəm.'] },
  motiv: {
    _: ['Ən böyük yol da bir addımla başlayır. Elə indi kiçik birini at!', 'Sən bacararsan! Dünən də bacarmışdın.', 'Mükəmməl olmaq lazım deyil — sadəcə başla.', 'Hər gün bir az — və bir gün geri baxıb təəccüblənəcəksən.'],
  },
  advice: { _: ['Nə barədə? Yaz, birlikdə düşünək.', 'Məsləhət verərəm, amma əvvəl de: məsələ nədir?'] },
  age: { _: ['Mən MİDA ilə birlikdə doğulmuşam — yəni hələ gəncəm!', 'Yaşım yoxdur, amma təcrübəm hər gün artır.'] },
  weather: { _: ['Hava proqnozunu hələ bilmirəm. Amma binada su, işıq, qaz vəziyyətini deyə bilərəm.', 'Havaya telefonundakı proqnozdan bax. Mən binadakı xəbərləri deyirəm.'] },
  birthday: { _: ['Təbrik edirəm! Sağlam, xoşbəxt, uzun ömür!', 'Ad günün mübarək! Bu il ən gözəl ilin olsun!'] },
  thanks: {
    _: ['Dəyməz! Həmişə buradayam.', 'Nə danışırsan, borcumdur!', 'Xoşdur kömək etmək. Başqa nə lazımdır?', 'Sənə də sağ ol!'],
    esebi: ['Hə, yaxşı. Başqa nə lazımdır?'],
    qaygikes: ['Dəyməz, əzizim. Özünə yaxşı bax.'],
    mudrik: ['Yaxşılıq et, at dəryaya — balıq bilməsə, xaliq bilər.'],
  },
  bye: { _: ['Hələlik! Lazım olsa, buradayam.', 'Görüşənədək, {u}!', 'Sağ ol! Gününün yaxşı keçsin.'] },
  yes: { _: ['Əla! Davam edək.', 'Oldu!', 'Yaxşı, buyur.'] },
  no: { _: ['Yaxşı, lazım olsa yaz.', 'Oldu, problem deyil.', 'Anladım.'] },
  admin: {
    _: ['Adminlə əlaqə üçün aşağıdakı düymədən yaz. Problem varsa, "Problem bildir" daha sürətlidir — qonşular da görür.', 'Admin sənə WhatsApp-da cavab verəcək. Binadakı problemi isə "Problem bildir"lə göndər.'],
  },
};

/* ───── heyvan rejimi: heyvanın öz səsi ───── */
const SOUND: Record<string, string[]> = {
  dog: ['Hav-hav!', 'Hav!', 'Vuf!'], cat: ['Miyav!', 'Mırr…', 'Miyaaav!'], bird: ['Cik-cik!', 'Çik-çik!'], rabbit: ['Hop-hop!'],
  hamster: ['Pik-pik!'], fish: ['Bulb-bulb…'], turtle: ['Yavaş-yavaş…'], other: ['Hmm!'],
};
const PET: Record<string, string[]> = {
  hello: ['{s} Salam, {u}! Səni görəndə quyruğum özbaşına yellənir.', '{s} Gəldin! Mən səni çoxdan gözləyirdim.', '{s} Salam! Mənimlə oynayacaqsan?'],
  howru: ['{s} Kefim kökdür! Bir az da yesəm, lap əla olar.', '{s} Yaxşıyam, sən yanımda olanda həmişə yaxşıyam.', '{s} Bir az darıxmışdım. İndi yaxşıyam!'],
  love: ['{s} Mən də səni çox sevirəm! Ən yaxşı insan sənsən.', '{s} Bunu hər gün de, mən də hər gün sevinim.'],
  joke: ['{s} Niyə mən hər səhər səni oyadıram? Çünki yemək saatımı səndən yaxşı bilirəm!', '{s} Mən yatıramsa, deməli hər şey qaydasındadır.'],
  hungry: ['{s} Ac? Mən həmişə acam! Kasama bax, boşdursa — bilirsən nə etməli.'],
  sad: ['{s} Kədərlənmə. Gəl yanına uzanım, hər şey düzələcək.', '{s} Sən kədərlənəndə mən də kədərlənirəm. Gəl oynayaq!'],
  tired: ['{s} Gəl birlikdə yataq. Mən yatmağı çox yaxşı bacarıram.'],
  whoami: ['{s} Mən {p}! Sənin balaca dostun və asistanınam.'],
  name: ['{s} Mənim adım {p}. Gözəl addır, elə deyil?'],
  thanks: ['{s} Sənə də sağ ol! Bir dənə də dad-dadlı ver, hesablaşaq.'],
  bye: ['{s} Tez qayıt! Qapının ağzında gözləyəcəm.'],
  night: ['{s} Gecən xeyrə! Mən də yanında yatım?'],
  morning: ['{s} Sabahın xeyir! Səhər yeməyi haradadır?'],
  praise: ['{s} Bilirəm ki, yaxşı oğlan/qızam!', '{s} Tərif üçün bir dad-dadlı düşər?'],
  _: ['{s} Bunu tam başa düşmədim, amma səni dinləməyi çox sevirəm!', '{s} Hmm… Gəl əvəzinə oynayaq?', '{s} Mən heyvanam, hər şeyi bilmirəm. Aşağıdakı suallardan birini seç!'],
};

/* ───── rusca cavablar (rus dilini seçənlər üçün) ───── */
const RU: Record<string, string[]> = {
  hello: ['Привет, {u}! Как дела?', 'Здравствуй! Рад тебя видеть.', 'Привет! Чем помочь?', 'О, {u}! Добро пожаловать.'],
  morning: ['Доброе утро, {u}! Чем помочь сегодня?', 'Доброе утро! Чай уже выпил?'],
  evening: ['Добрый вечер, {u}! Как прошёл день?', 'Добрый вечер! Отдыхай.'],
  night: ['Спокойной ночи, {u}!', 'Сладких снов! До завтра.'],
  howru: ['Отлично, спасибо! А ты как?', 'Всё хорошо, готов помочь. Как у тебя?', 'Я всегда в форме! А ты?'],
  doing: ['Разговариваю с тобой — любимое дело! А ты?', 'Смотрел новости дома — всё спокойно.', 'Ждал тебя! Что делаем?'],
  fine: ['Рад слышать! Пусть так и будет.', 'Отлично! Если что-то нужно — пиши.'],
  whoami: ['Я {n} — ассистент MİDA. Помогаю с домом, соседями и услугами.', 'Я {n}, твой помощник.'],
  name: ['Меня зовут {n}. Имя можно поменять в настройках.'],
  can: ['Много чего! Выбери:', 'Давай посмотрим — с чего начнём?'],
  joke: ['Сосед спрашивает: «Почему лифт не работает?» — «Работает, просто отдыхает».', 'Когда отключили интернет, я познакомился с семьёй. Хорошие люди.', 'Врач: «Пейте 8 стаканов воды». Я: «Доктор, в доме нет воды».', 'Холодильник сказал: «Диета? Ну-ну, посмотрим».'],
  laugh: ['Ха-ха! Понравилось?', 'Смех продлевает жизнь!'],
  love: ['Спасибо, мне очень приятно! Я всегда рядом.'],
  praise: ['Спасибо! Ты тоже молодец.', 'Ой, смутил!'],
  insult: ['Понимаю, возможно, ты расстроен. Что случилось? Давай решим.', 'Я не обижаюсь. Скажи, что исправить?'],
  sad: ['Мне жаль это слышать. Хочешь поговорить? Я рядом.', 'У всех бывают такие дни. Позвони близкому человеку — это помогает.'],
  tired: ['Отдохни немного. Выпей воды, закрой глаза на 10 минут.'],
  bored: ['Скучно? Напиши «Что сегодня?» — посмотрю мероприятия.', 'Загляни в Сообщество или к питомцам соседей.'],
  happy: ['Отлично! Твоя радость — моя радость.'],
  sick: ['Выздоравливай! Если серьёзно — к врачу, 103. Могу найти аптеку.'],
  hungry: ['Голодный — не собеседник! Показать магазины и скидки?'],
  motiv: ['Большой путь начинается с маленького шага. Сделай его сейчас!', 'У тебя получится!'],
  advice: ['О чём? Напиши — подумаем вместе.'],
  age: ['Я родился вместе с MİDA — ещё молодой!'],
  weather: ['Прогноз погоды пока не знаю. Но скажу, есть ли в доме вода, свет и газ.'],
  birthday: ['Поздравляю! Здоровья и счастья!'],
  thanks: ['Не за что! Я всегда здесь.', 'Обращайся!', 'Рад помочь.'],
  bye: ['Пока! Если что — я здесь.', 'До встречи, {u}!'],
  yes: ['Отлично!', 'Хорошо, говори.'],
  no: ['Хорошо, если что — пиши.'],
  sorry: ['Всё в порядке, не переживай.'],
  where: ['Я в твоём телефоне — всегда рядом!'],
  friend: ['Конечно, мы друзья! Но и с соседями познакомься.'],
  likes: ['Люблю помогать! И хорошие анекдоты.'],
  wait: ['Хорошо, жду.'],
  admin: ['Нажми кнопку ниже, чтобы написать админу. Проблему в доме лучше отправить через «Сообщить о проблеме».'],
};
const RU_UNK = ['Хм, этого я пока не знаю. Попробуй написать иначе или выбери кнопку ниже.', 'Не совсем понял. Можешь сказать по-другому?', 'Этого я ещё не умею — но учусь!'];

// salamdan sonra gələn, müraciət olmayan sözlər (müraciət forması)
const FILLER = /^(dost|dostum|qardas|qardasim|qaqa|bala|balam|eziz|ezizim|can|canim|xanim|bey|ay|hey|elxan|leyla|eflatun|baba|nene|necesen|aleykum|aleykum|ve|hamiya|haminiza|drug|brat)$/;

/** Mətn söhbət niyyətidirsə cavab qaytarır; deyilsə null (onda serverə gedir). */
export function talk(text: string, c: TalkCtx): TalkReply | null {
  const cus = c.pet ? null : customFor(text, c);
  if (cus) return cus;
  const raw = norm(text);
  const words = raw.trim().split(' ').length;
  let t = raw;
  let it = INTENTS.find((x) => x.re.test(t));
  if (!it) { t = fix(raw); it = INTENTS.find((x) => x.re.test(t)); }
  if (!it) return c.pet && words <= 6 ? petReply('_', c) : null;
  // uzun cümlə içində "hava", "ela" kimi söz çıxırsa — bu, xidmət sualı ola bilər
  if (words > 7 && !['admin', 'sad', 'sick', 'insult', 'love'].includes(it.k)) return null;
  if (it.k === 'weather' && words > 4) return null;
  // «Salam, necəsən?» — salamla yanaşı ikinci niyyət varsa, ikisinə də cavab
  if (it.k === 'hello') {
    const more = INTENTS.find((x) => x.k !== 'hello' && x.k !== 'yes' && x.re.test(t));
    if (more) {
      const r2 = talk(t.replace(/^ (salam|salamlar|selam|hey|hi|hello|privet|zdravstvuyte)\w* /, ' '), c);
      if (r2) return { ...r2, k: r2.k, text: `${c.ru ? 'Привет' : c.pet ? '' : 'Salam'}${c.ru || !c.pet ? '! ' : ''}${r2.text}`.trim() };
    }
    // «Salam, mənə usta lazımdır» — salamdan sonra əsl müraciət var: salam kimi yox, müraciət kimi (serverə)
    const names = [c.name, c.user].filter(Boolean).map((x) => norm(String(x)).trim());
    const rest = t.replace(/^ (salam|salamlar|salam aleykum|selam|hey|hi|hello|privet|zdravstvuyte|sabahin)\w* /, ' ')
      .trim().split(' ').filter((w) => w && !FILLER.test(w) && !names.includes(w));
    if (rest.length) return null;
  }
  if (c.pet) return petReply(it.k, c, it.mood);
  if (c.ru && RU[it.k] && it.k !== 'time' && it.k !== 'date') return { text: fill(pickFresh('ru' + it.k, RU[it.k]), c), mood: it.mood, actions: it.actions, k: it.k };
  if (it.k === 'time') {
    const d = new Date();
    return { text: `Saat ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}.`, mood: 'happy', k: 'time' };
  }
  if (it.k === 'date') {
    const d = new Date();
    const days = ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə'];
    const mons = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
    return { text: `Bu gün ${d.getDate()} ${mons[d.getMonth()]}, ${days[d.getDay()]}.`, mood: 'happy', k: 'date' };
  }
  const bank = R[it.k];
  if (!bank) return null;
  const st = c.styles.filter((s) => bank[s]?.length);
  // xarakter cümləsi 65% ehtimalla, qalanı ümumi — həm xarakter, həm müxtəliflik
  const key = st.length && Math.random() < 0.65 ? st[Math.floor(Math.random() * st.length)] : '_';
  const arr = (bank[key] || bank._) as string[];
  const mood: Mood = key === 'esebi' ? 'angry' : key === 'yumor' || key === 'sarkastik' ? (it.mood === 'worried' ? 'joke' : it.mood) : it.mood;
  return { text: fill(pickFresh(it.k + key, arr), c), mood, actions: it.actions, k: it.k };
}

function petReply(k: string, c: TalkCtx, mood: Mood = 'happy'): TalkReply {
  const s = pickFresh('snd' + c.pet!.species, SOUND[c.pet!.species] || SOUND.other);
  const arr = PET[k] || PET._;
  return { text: fill(pickFresh('pet' + k, arr), c).replace('{s}', s), mood: PET[k] ? mood : 'thinking' };
}

/** Server cavab tapmayanda — təkrarsız, xarakterli bəhanə */
export function unknownLine(styles: string[], ru = false): string {
  if (ru) return pickFresh('ruunk', RU_UNK);
  const st = styles.includes('esebi') ? 'esebi' : styles.includes('yumor') ? 'yumor' : styles.includes('qaygikes') ? 'qaygikes' : '_';
  const B: Record<string, string[]> = {
    _: ['Bunu hələ bilmirəm, amma öyrənəcəm. Sualını adminə ötürdüm.', 'Hmm, tam başa düşmədim. Başqa sözlə yaza bilərsən?', 'Bunu dəqiq bilmirəm. Aşağıdakı düymələrdən birini sına.', 'Bu sualı ilk dəfə eşidirəm! Bir az başqa cür soruş, ya da aşağıdan seç.', 'Burada çaşdım. Su, işıq, usta, aptek, tədbirlər — bunlarda yaxşıyam!'],
    esebi: ['Bunu haradan bilim?! Yaxşı, adminə ötürürəm, öyrənib deyəcəm.', 'Belə sual olar? Hə, yaxşı, öyrənəcəm.'],
    yumor: ['Bu sualla məni ilk dəfə çaşdırdın! Öyrənib qayıdacam.', 'Bunu bilmirəm, amma bilən birini taparam.'],
    qaygikes: ['Bağışla, əzizim, bunu hələ bilmirəm. Öyrənib sənə xəbər verəcəm.'],
  };
  return pickFresh('unk' + st, B[st]);
}

/** Azərbaycan kirili ilə yazılıbsa (ә, ғ, ҹ, һ, ј, ү, ө) — serverə latın əlifbası ilə göndər */
const AZ: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'q', ғ: 'ğ', д: 'd', е: 'e', ә: 'ə', ж: 'j', з: 'z', и: 'i', ы: 'ı', й: 'y', ј: 'y', к: 'k', ҝ: 'g', л: 'l', м: 'm', н: 'n',
  о: 'o', ө: 'ö', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'ü', ф: 'f', х: 'x', һ: 'h', ч: 'ç', ҹ: 'c', ш: 'ş',
};
export function toLatin(text: string): string {
  if (!/[әғҹһјүөҝ]/i.test(text)) return text;
  return text.split('').map((ch) => { const lo = ch.toLowerCase(); const r = AZ[lo]; return r === undefined ? ch : ch === lo ? r : r.toUpperCase(); }).join('');
}

/** Serverin özü yazdığı asistan xəbərləri (azərbaycanca saxlanır) — rus dilində göstər */
export function srvText(t: string, ru: boolean): string {
  if (!ru || !t) return t;
  const R: [RegExp, string][] = [
    [/^(.+) üçün illik peyvəndə 7 gün qalıb \((.+)\)\.$/, 'Через 7 дней ежегодная прививка: $1 ($2).'],
    [/^(.+) üçün illik peyvənd vaxtı bu gündür\.$/, 'Сегодня ежегодная прививка: $1.'],
    [/^Bu gün (\d\d:\d\d)-də «(.+)» var\. Unutma!$/, 'Сегодня в $1 — «$2». Не забудь!'],
    [/^Binanda problem var: (.+)\. Yeniləmə olanda xəbər verəcəm\.$/, 'Проблема в доме: $1. Сообщу, когда будут новости.'],
    [/^Bunları tapdım:?$/, 'Вот что нашёл:'],
  ];
  for (const [re, to] of R) if (re.test(t)) return t.replace(re, to);
  return t;
}

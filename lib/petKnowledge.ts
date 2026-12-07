import type { Species } from './pets';

/** Heyvan rejimi: növə görə hazır suallar və cavablar (API-siz, offline).
 *  Məlumat ümumi baytar tövsiyələrinə əsaslanır; dərman və doza verilmir — ciddi halda baytar. */
export type PetQA = { e: string; q: string; a: string; k: string[] };

const VET = '\n\n🏥 Şübhə olanda baytara müraciət edin — bu məlumat həkim məsləhətini əvəz etmir.';

const COMMON: PetQA[] = [
  { e: '🚨', q: 'Nə vaxt dərhal baytara getməli?', k: ['baytar', 'təcili', 'xəstə', 'həkim', 'qusur', 'qan'],
    a: 'Dərhal baytara: nəfəs almaqda çətinlik, qanaxma, zəhərli bir şey yeyibsə, bayılma/titrəmə, qarın şişib ağrıyırsa, 24 saatdan çox heç nə yemir və ya içmirsə, təkrar qusma və ya qanlı ishal, sidik edə bilmirsə (xüsusən erkək pişiklərdə).' + VET },
  { e: '🧳', q: 'Səfərə gedəndə heyvanı nə edim?', k: ['səfər', 'səyahət', 'tətil', 'gedirəm', 'qalmaq'],
    a: 'Variantlar: etibarlı qonşu və ya dost (gündə ən azı 1-2 dəfə baxsın), heyvan oteli, ev baxıcısı. Yemək, su, dərman və baytarın nömrəsini yazılı qoyun. «Balaca sakinlər → Məsləhət» bölməsində qonşulardan kömək istəyə bilərsiniz.' },
];

export const PET_KB: Record<Species, PetQA[]> = {
  dog: [
    { e: '🍖', q: 'İt gündə neçə dəfə yeməlidir?', k: ['neçə dəfə', 'yemək', 'yem', 'qidalan', 'porsiya'],
      a: 'Bala itlər (6 aya qədər) gündə 3-4 dəfə, yetkin itlər gündə 2 dəfə yeyir — adətən səhər və axşam. Porsiya itin çəkisinə və aktivliyinə görədir; yem paketindəki cədvələ baxın. Süfrə yeməyi və tez-tez «əlavə» kökəlməyə səbəb olur.' },
    { e: '☠️', q: 'İtə nə vermək olmaz?', k: ['zəhər', 'olmaz', 'verməmək', 'təhlükəli', 'şokolad', 'üzüm', 'soğan'],
      a: 'Zəhərlidir: şokolad, üzüm və kişmiş, soğan, sarımsaq, ksilitol (saqqız, bəzi şirniyyatlar), avokado, alkoqol, kofein, makadamiya qozu. Bişmiş sümük qırılıb mədə-bağırsağı zədələyə bilər. Duzlu, yağlı, ədviyyatlı yemək də verməyin.' + VET },
    { e: '❤️', q: 'İtlər nəyi sevir?', k: ['sevir', 'xoşlayır', 'xoşbəxt', 'sevinir'],
      a: 'Gəzinti və qoxulamaq (burnu ilə dünyanı tanıyır), sahibi ilə oyun (top, ip), tərif və diqqət, nizamlı rejim — eyni saatda yemək və gəzinti onu sakitləşdirir. Yeni yerlər və digər itlərlə tanışlıq (sosiallaşma) da vacibdir.' },
    { e: '😣', q: 'İtlər nəyi sevmir?', k: ['sevmir', 'qorxur', 'xoşlamır', 'stress'],
      a: 'Uzun müddət tək qalmaq, qışqırıq və cəza, fişəng və güclü səslər, başına toxunmaq (tanımadığı adamdan), qucaqlanmaq (çox it sevmir), ətirlər və kəskin iylər. Qorxanda quyruğunu qısır, qulaqlarını geri yatırır, dodaqlarını yalayır.' },
    { e: '🦮', q: 'Gündə nə qədər gəzdirməliyəm?', k: ['gəzinti', 'gəzdir', 'nə qədər', 'çölə'],
      a: 'Ən azı gündə 2 dəfə; ümumilikdə təxminən 30 dəqiqədən 2 saata qədər — cinsə, yaşa görə. Enerjili cinslər (çoban itləri, terrierlər, retriverlər) daha çox hərəkət istəyir. İsti havada asfalt pəncəni yandıra bilər — səhər tez və axşam gəzdirin.' },
    { e: '💉', q: 'Hansı peyvəndlər lazımdır?', k: ['peyvənd', 'vaksin', 'quduz'],
      a: 'Əsas peyvəndlər: quduzluq (Azərbaycanda məcburi), çuma (distemper), parvovirus, hepatit. Bala it 6-8 həftəlikdən başlayır, sonra illik təkrar. Qurdlara və gənələrə qarşı müntəzəm dərmanlama da lazımdır — cədvəli baytar müəyyən edir.' + VET },
    { e: '🛁', q: 'İti nə qədər tez-tez çimizdirmək olar?', k: ['çimizdir', 'yuyun', 'çimmək', 'şampun'],
      a: 'Adətən 1-2 ayda bir kifayətdir (çirklənəndə daha tez). Yalnız itlər üçün şampun istifadə edin — insan şampunu dərini qurudur. Tükü müntəzəm daramaq çimməkdən daha vacibdir.' },
    { e: '😟', q: 'It niyə evdə hər şeyi dağıdır?', k: ['dağıdır', 'gəmirir', 'cırır', 'tək qalanda', 'hürür'],
      a: 'Ən çox səbəb: darıxmaq və enerji artıqlığı, tək qalma qorxusu, bala itlərdə diş çıxması. Kömək edir: çıxmazdan əvvəl uzun gəzinti, gəmirmək üçün oyuncaq, tədricən tək qalmağa öyrətmək. Cəza vermək problemi artırır.' },
  ],
  cat: [
    { e: '🐟', q: 'Pişik gündə neçə dəfə yeməlidir?', k: ['neçə dəfə', 'yemək', 'yem', 'qidalan'],
      a: 'Balalar gündə 3-4 dəfə, yetkin pişiklər 2-3 dəfə az-az yeyir. Pişik ət yeyəndir — keyfiyyətli pişik yemi (quru + yaş) əsas olmalıdır. Kasanı hər gün yuyun.' },
    { e: '☠️', q: 'Pişiyə nə vermək olmaz?', k: ['zəhər', 'olmaz', 'süd', 'təhlükəli', 'soğan'],
      a: 'Zəhərlidir: soğan, sarımsaq, şokolad, üzüm/kişmiş, alkoqol, kofein. Çox pişik laktozanı həzm etmir — süd ishal edə bilər. Bitkilərdən zanbaq (lilia) çox təhlükəlidir — hətta tozcuğu böyrəyi zədələyə bilər. Bişmiş sümük verməyin.' + VET },
    { e: '❤️', q: 'Pişiklər nəyi sevir?', k: ['sevir', 'xoşlayır', 'xoşbəxt'],
      a: 'Hündür yerlər (pəncərə önü, şkafın üstü), qutular və gizlənmə yerləri, cızmaq üçün cızıqlıq, ov oyunu (saplı oyuncaq, tük), günəşli yer, nizamlı rejim. Sevəndə yavaş-yavaş göz qırpır — siz də ona yavaş göz qırpın 😽' },
    { e: '😾', q: 'Pişiklər nəyi sevmir?', k: ['sevmir', 'qorxur', 'xoşlamır', 'stress'],
      a: 'Çirkli lotok, güclü iylər (sitrus, ətir), su, qəfil səslər, rejimin dəyişməsi, qarnına toxunmaq (çoxu), məcburi qucaqlanmaq. Quyruğunu sürətlə yelləyirsə — əsəbidir, rahat buraxın.' },
    { e: '🧹', q: 'Lotoku nə qədər tez-tez təmizləməli?', k: ['lotok', 'tualet', 'qum', 'təmizlə'],
      a: 'Topaları gündə 1-2 dəfə götürün, qumu həftədə bir tam dəyişin. Qayda: pişik sayı + 1 lotok. Lotoku yemək və sudan aralı, sakit yerdə qoyun. Pişik lotokdan kənara gedirsə — çox vaxt səbəb çirklilik, stress və ya sağlamlıqdır.' },
    { e: '💧', q: 'Pişik az su içir, nə edim?', k: ['su', 'içmir', 'az içir'],
      a: 'Suyu yeməkdən aralı qoyun, bir neçə yerdə kasa qoyun, hər gün təzələyin. Çox pişik axan suyu sevir — fontan kömək edir. Yaş yem də su qəbulunu artırır. Erkək pişik sidik edə bilmirsə — bu təcili haldır.' + VET },
    { e: '💉', q: 'Pişiyə hansı peyvəndlər lazımdır?', k: ['peyvənd', 'vaksin', 'quduz'],
      a: 'Əsas: panleykopeniya, kalisivirus, rinotraxeit (kompleks peyvənd) və quduzluq. Bala 8-9 həftəlikdən başlayır, sonra illik və ya baytarın dediyi kimi. Evdən çıxmasa da peyvənd lazımdır — virus ayaqqabı ilə də gələ bilər.' + VET },
    { e: '🛋', q: 'Pişik mebeli cızır, nə edim?', k: ['cızır', 'mebel', 'divan', 'dırnaq'],
      a: 'Cızmaq təbii ehtiyacdır — qadağan etmək olmaz. Sevdiyi yerin yanına cızıqlıq qoyun (hündür, möhkəm), üstünə pişik otu (catnip) sürtün, istifadə edəndə tərifləyin. Dırnaqları müntəzəm kəsmək də kömək edir.' },
  ],
  bird: [
    { e: '🌾', q: 'Quşu nə ilə yedirtməli?', k: ['yemək', 'yem', 'dən', 'nə yeyir'],
      a: 'Növünə uyğun dən qarışığı və ya qranul əsasdır; üstəlik hər gün təzə tərəvəz və bir az meyvə (alma, kök, yaşıllıq). Dəni hər gün yoxlayın — qabda qabıq qalır, dolu görünə bilər.' },
    { e: '☠️', q: 'Quşa nə vermək olmaz?', k: ['zəhər', 'olmaz', 'avokado', 'təhlükəli'],
      a: 'Avokado, şokolad, kofein, alkoqol, duzlu və yağlı yemək, alma və albalının toxumu. Teflon tava çox qızanda çıxan buxar quşlar üçün öldürücü ola bilər — qəfəsi mətbəxdən uzaq saxlayın.' + VET },
    { e: '❤️', q: 'Quşlar nəyi sevir?', k: ['sevir', 'xoşlayır', 'xoşbəxt'],
      a: 'Söhbət və diqqət (sürü heyvanıdır — tək qalanda darıxır), oyuncaqlar və güzgü, qəfəsdən kənarda təhlükəsiz uçuş, çimmək üçün su qabı, gündüz işığı. Gecə 10-12 saat qaranlıq və sakit yuxu lazımdır.' },
    { e: '😣', q: 'Quşlar nəyi sevmir?', k: ['sevmir', 'qorxur', 'stress'],
      a: 'Qaralama (cərəyan), siqaret tüstüsü və aerozollar, qəfəsin tez-tez yerinin dəyişməsi, qəfil hərəkətlər, tək qalmaq. Lələklərini yolursa — çox vaxt stress və ya darıxmaqdır.' + VET },
    { e: '🧹', q: 'Qəfəsi nə qədər tez-tez təmizləməli?', k: ['qəfəs', 'təmizlə'],
      a: 'Döşəmə kağızını və su/yem qablarını hər gün, bütün qəfəsi həftədə bir dəfə isti su ilə yuyun. Kimyəvi təmizləyicidən sonra yaxşı yaxalayın.' },
  ],
  fish: [
    { e: '🍤', q: 'Balığı nə qədər yedirtməli?', k: ['yemək', 'yem', 'nə qədər', 'neçə dəfə'],
      a: 'Gündə 1-2 dəfə, 2-3 dəqiqəyə yeyə biləcəyi qədər. Artıq yem dibə çöküb suyu çirkləndirir — balıqların ən çox ölmə səbəbi budur. Həftədə bir gün yemsiz keçmək zərərsizdir.' },
    { e: '🫧', q: 'Akvariumun suyunu nə vaxt dəyişməli?', k: ['su', 'dəyiş', 'akvarium', 'təmizlə'],
      a: 'Həftədə bir dəfə suyun təxminən 20-25%-ni dəyişin — hamısını birdən yox. Kran suyunu bir gün saxlayın və ya xlorsuzlaşdırıcı (kondisioner) əlavə edin; temperatur akvariumla eyni olsun. Filtri akvarium suyu ilə yaxalayın, kran suyu ilə yox.' },
    { e: '😟', q: 'Balıq yuxarıda üzüb hava udur — niyə?', k: ['yuxarı', 'hava', 'nəfəs', 'xəstə'],
      a: 'Çox vaxt suda oksigen azdır və ya su çirklənib (ammonyak). Aerasiyanı yoxlayın, suyun bir hissəsini dəyişin, yemi azaldın, akvariumun həddən artıq dolu olmadığına baxın.' + VET },
    { e: '❤️', q: 'Balıqlar nəyi sevir?', k: ['sevir', 'xoşlayır'],
      a: 'Təmiz və sabit su (temperatur qəfil dəyişməsin), gizlənmək üçün bitki və daşlar, növünə uyğun qonşular, gündə 8-10 saat işıq və qaranlıq gecə. Akvariumu birbaşa günəş altında qoymayın.' },
  ],
  rabbit: [
    { e: '🌿', q: 'Dovşanı nə ilə yedirtməli?', k: ['yemək', 'yem', 'nə yeyir', 'ot', 'kök'],
      a: 'Əsas qida (təxminən 80%) — həmişə əlçatan təzə ot/saman: həm həzm, həm də dişlərin yeyilməsi üçün vacibdir. Üstəlik hər gün yaşıl yarpaqlı tərəvəz və az miqdarda qranul. Kök və meyvə — şəkərlidir, yalnız arabir «şirniyyat» kimi.' },
    { e: '☠️', q: 'Dovşana nə vermək olmaz?', k: ['zəhər', 'olmaz', 'təhlükəli'],
      a: 'Şokolad, avokado, soğan, sarımsaq, kartof, çörək və şirniyyat, aysberq kahısı (ishal edə bilər). Yeni tərəvəzi az-az əlavə edin.' + VET },
    { e: '❤️', q: 'Dovşanlar nəyi sevir?', k: ['sevir', 'xoşlayır', 'xoşbəxt'],
      a: 'Gündə bir neçə saat qəfəsdən kənarda hərəkət, gizlənmək üçün qutu və tunellər, gəmirmək üçün təhlükəsiz taxta, sakit mühit. Sevinəndə havaya tullanıb fırlanır («binky»).' },
    { e: '😣', q: 'Dovşanlar nəyi sevmir?', k: ['sevmir', 'qorxur', 'stress'],
      a: 'Qulaqlarından tutub qaldırılmaq (heç vaxt etməyin!), yuxarıdan tutulmaq, güclü səs, isti hava. Dovşan yırtıcıdan qorxan heyvandır — qucağa alanda arxasını və ayaqlarını dəstəkləyin. 12 saatdan çox heç nə yemirsə — təcili baytar.' + VET },
  ],
  hamster: [
    { e: '🌰', q: 'Hamsteri nə ilə yedirtməli?', k: ['yemək', 'yem', 'nə yeyir'],
      a: 'Hamster qarışığı və ya qranul əsasdır, üstəlik az miqdarda təzə tərəvəz. Axşam verin — gecə heyvanıdır. Yanaqlarında ehtiyat saxlayır və evində gizlədir — bu normaldır, amma xarab olan yeməyi təmizləyin.' },
    { e: '☠️', q: 'Hamsterə nə vermək olmaz?', k: ['zəhər', 'olmaz', 'təhlükəli', 'sitrus'],
      a: 'Sitrus meyvələri, şokolad, soğan, sarımsaq, badam, şirniyyat, yapışqan yeməklər (yanağa yapışır). Ədviyyatlı və duzlu heç nə verməyin.' + VET },
    { e: '❤️', q: 'Hamsterlər nəyi sevir?', k: ['sevir', 'xoşlayır'],
      a: 'Böyük qəfəs, qaçış təkəri (bütöv səthli, aralıqsız), qazmaq üçün qalın döşəmə, gizlənmə evi, gəmirmək üçün taxta. Suriya hamsterləri tək yaşamalıdır — bir yerdə saxlanılanda dalaşırlar.' },
    { e: '😴', q: 'Hamster gündüz yatır, oyatmaq olar?', k: ['yatır', 'oyat', 'gündüz', 'dişləyir'],
      a: 'Oyatmayın — gecə heyvanıdır. Gündüz oyadılan hamster stresə düşür və dişləyə bilər. Onunla axşam, özü oyananda oynayın.' },
  ],
  turtle: [
    { e: '🥬', q: 'Tısbağa nə qədər tez-tez yeməlidir?', k: ['yemək', 'yem', 'neçə dəfə', 'nə yeyir'],
      a: 'Balalar demək olar ki, hər gün, yetkin tısbağalar adətən 2-3 gündə bir yeyir. Quru tısbağası — əsasən yaşıllıq və otlar; su tısbağası — xüsusi yem, bir az yaşıllıq və heyvan zülalı. Növünü dəqiqləşdirin — qidası fərqlidir.' },
    { e: '☀️', q: 'Tısbağaya niyə UV lampa lazımdır?', k: ['uv', 'lampa', 'günəş', 'qabıq', 'isti'],
      a: 'UVB işığı olmadan kalsium mənimsənilmir — qabıq yumşalır, sümüklər zəifləyir. Evdə UVB lampası və isitmə yeri lazımdır; şüşə arxasındakı günəş UV keçirmir. Yayda təhlükəsiz şəkildə birbaşa günəş də faydalıdır.' + VET },
    { e: '❤️', q: 'Tısbağalar nəyi sevir?', k: ['sevir', 'xoşlayır'],
      a: 'İsti və işıqlı guşə, gizlənmək üçün yer, su tısbağaları üçün təmiz su və quruya çıxmaq üçün ada. Sabit rejim və sakitlik.' },
    { e: '⚠️', q: 'Tısbağa ilə nə etmək olmaz?', k: ['olmaz', 'sevmir', 'təhlükəli', 'yer'],
      a: 'Döşəmədə sərbəst gəzdirmək (soyuq və qaralama — xəstələnir), qabığından tutub yellətmək, salmonella riskinə görə əl yumadan yemək. Tısbağa ilə təmasdan sonra əllərinizi mütləq yuyun.' },
  ],
  other: [],
};

export const petQuick = (sp: Species | null | undefined) => [...(PET_KB[sp || 'other'] || []), ...COMMON];

/** Sərbəst sual: açar sözlərə görə ən uyğun cavab */
export function petAnswer(sp: Species | null | undefined, text: string): PetQA | null {
  const t = text.toLocaleLowerCase('az');
  let best: PetQA | null = null;
  let score = 0;
  for (const x of petQuick(sp)) {
    const s = x.k.reduce((n, k) => n + (t.includes(k) ? k.length : 0), 0);
    if (s > score) { score = s; best = x; }
  }
  return score >= 3 ? best : null;
}

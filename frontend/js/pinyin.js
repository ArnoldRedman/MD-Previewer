(function(M) {
  // 中文汉字拼音与首字母匹配：依托系统 Intl.Collator('zh-CN') 音节边界表，零后端大表开销
  var SYLLABLE_BOUNDS_PACKED = '吖a哎ai安an肮ang凹ao丷ba挀bai扳ban邦bang勹bao卑bei奔ben伻beng屄bi边bian灬biao憋bie汃bin冫bing癶bo峬bu嚓ca偲cai参can仓cang撡cao冊ce嵾cen曽ceng叉cha芆chai辿chan伥chang抄chao车che抻chen阷cheng吃chi充chong抽chou出chu歘chua揣chuai巛chuan刅chuang吹chui旾chun逴chuo呲ci匆cong凑cou粗cu汆cuan崔cui邨cun搓cuo咑da呆dai丹dan当dang刀dao嘚de扥den灯deng氐di嗲dia敁dian刁diao爹die丁ding丟diu东dong吺dou厾du耑duan垖dui吨dun多duo妸e诶ei奀en鞥eng儿er发fa帆fan匚fang飞fei分fen丰feng覅fiao仏fo紑fou夫fu旮ga侅gai甘gan冈gang皋gao戈ge给gei根gen刯geng工gong勾gou估gu瓜gua乖guai关guan光guang归gui丨gun呙guo哈ha咍hai佄han夯hang茠hao诃he黒hei拫hen亨heng噷hm叿hong齁hou乎hu花hua怀huai欢huan巟huang灰hui昏hun吙huo丌ji加jia戋jian江jiang艽jiao阶jie巾jin坕jing冂jiong丩jiu凥ju姢juan噘jue军jun咔ka开kai刊kan忼kang尻kao匼ke剋kei肎ken劥keng空kong抠kou扝ku夸kua蒯kuai宽kuan匡kuang亏kui坤kun扩kuo垃la来lai兰lan啷lang捞lao仂le勒lei崚leng哩li俩lia奁lian良liang撩liao毟lie拎lin伶ling溜liu囖lo龙long瞜lou噜lu驴lv娈luan掠lve抡lun啰luo呣m妈ma埋mai嫚man牤mang猫mao嚒me呅mei椚men擝meng咪mi宀mian喵miao乜mie民min名ming谬miu摸mo哞mou毪mu拏na腉nai囡nan囔nang孬nao疒ne娞nei恁nen能neng嗯ng妮ni拈nian娘niang鸟niao捏nie囜nin宁ning妞niu农nong羺nou奴nu女nv奻nuan疟nve黁nun郍nuo喔o讴ou妑pa拍pai眅pan乓pang抛pao呸pei喷pen匉peng丕pi囨pian剽piao氕pie姘pin乒ping钋po剖pou仆pu七qi掐qia千qian呛qiang悄qiao苆qie亲qin靑qing卭qiong丘qiu区qu奍quan炔que夋qun呥ran穣rang娆rao惹re人ren扔reng日ri戎rong厹rou邚ru挼rua堧ruan婑rui瞤run捼ruo仨sa毢sai三san桒sang掻sao閪se森sen僧seng杀sha筛shai山shan伤shang弰shao奢she谁shei申shen升sheng尸shi収shou书shu刷shua衰shuai闩shuan双shuang脽shui吮shun说shuo厶si忪song凁sou苏su狻suan夊sui孙sun唆suo他ta囼tai坍tan汤tang夲tao忑te熥teng剔ti天tian旫tiao帖tie厅ting囲tong偷tou凸tu湍tuan推tui吞tun乇tuo屲wa歪wai弯wan尢wang危wei昷wen翁weng挝wo乌wu夕xi呷xia仙xian乡xiang灱xiao些xie心xin星xing凶xiong休xiu吁xu吅xuan削xue坃xun丫ya恹yan央yang幺yao倻ye一yi囙yin应ying哟yo佣yong优you込yu囦yuan曰yue晕yun帀za災zai兂zan匨zang傮zao则ze贼zei怎zen増zeng扎zha夈zhai枬zhan张zhang佋zhao蜇zhe贞zhen凧zheng之zhi中zhong州zhou朱zhu抓zhua跩zhuai专zhuan妆zhuang隹zhui宒zhun拙zhuo乲zi宗zong邹zou租zu钻zuan厜zui尊zun嘬zuo';

  // 高频多音字补表：优先保留默认序并补充常见次要读音，兼顾文档命名与日常用词
  var POLYPHONES = {
    '长': ['chang'], '重': ['chong'], '行': ['hang'], '乐': ['yue'], '调': ['tiao'],
    '藏': ['zang'], '传': ['zhuan'], '单': ['shan'], '解': ['xie'], '朝': ['zhao'],
    '厦': ['xia'], '率': ['shuai'], '省': ['xing'], '参': ['shen'], '差': ['chai', 'ci'],
    '还': ['huan'], '觉': ['jiao'], '校': ['jiao'], '便': ['pian'], '曾': ['zeng'],
    '着': ['zhuo', 'zhao'], '宿': ['xiu'], '称': ['chen'], '折': ['she'], '弹': ['tan'],
    '奇': ['ji'], '盛': ['cheng'], '嗯': ['en'], '地': ['di'], '得': ['dei'],
    '给': ['ji'], '和': ['huo'], '会': ['kuai'], '数': ['shuo'], '泊': ['bo'],
    '角': ['jue'], '降': ['xiang'], '查': ['zha'], '卡': ['qia'], '都': ['du'],
    '说': ['shui'], '种': ['chong'], '系': ['ji'], '秘': ['bi'], '否': ['pi'],
    '模': ['mu'], '度': ['duo'], '读': ['dou'], '区': ['ou'], '仇': ['qiu'],
    '朴': ['piao'], '繁': ['po'], '拾': ['she'], '万': ['mo'], '句': ['gou'],
    '石': ['dan'], '伯': ['bai'], '殷': ['yan'], '盖': ['ge']
  };

  var collator = null;
  var supported = false;
  var bounds = null;
  var charCache = Object.create(null);
  var textCache = Object.create(null);
  var textCacheKeys = [];
  var MAX_TEXT_CACHE = 1000;
  var MAX_VARIANTS = 8;

  try {
    if (typeof Intl !== 'undefined' && Intl.Collator) {
      collator = new Intl.Collator('zh-CN', { sensitivity: 'base' });
      supported = collator.compare('啊', '八') < 0 && collator.compare('八', '擦') < 0;
    }
  } catch (_) {
    supported = false;
  }

  function ensureBounds() {
    if (bounds) return bounds;
    bounds = [];
    if (!supported) return bounds;
    var re = /([\u4e00-\u9fff])([a-z]+)/g;
    var m;
    while ((m = re.exec(SYLLABLE_BOUNDS_PACKED)) !== null) {
      bounds.push({ ch: m[1], syl: m[2] });
    }
    return bounds;
  }

  function lookupPrimarySyllable(ch) {
    if (ch === '〇') return 'ling';
    var code = ch.charCodeAt(0);
    if (code < 0x4e00 || code > 0x9fff) return '';
    var list = ensureBounds();
    if (!list.length) return '';
    if (collator.compare(ch, list[0].ch) < 0) return list[0].syl;
    var lo = 0;
    var hi = list.length - 1;
    var idx = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (collator.compare(ch, list[mid].ch) >= 0) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return list[idx].syl;
  }

  function getCharReadings(ch) {
    if (Object.prototype.hasOwnProperty.call(charCache, ch)) {
      return charCache[ch];
    }
    var primary = lookupPrimarySyllable(ch);
    if (!primary) {
      charCache[ch] = null;
      return null;
    }
    var readings = [];
    function addReading(s) {
      if (readings.indexOf(s) < 0) readings.push(s);
      if (s.indexOf('v') >= 0) {
        var u = s.replace(/v/g, 'u');
        if (readings.indexOf(u) < 0) readings.push(u);
      }
    }
    addReading(primary);
    if (Object.prototype.hasOwnProperty.call(POLYPHONES, ch)) {
      var extras = POLYPHONES[ch];
      for (var i = 0; i < extras.length; i++) addReading(extras[i]);
    }
    charCache[ch] = readings;
    return readings;
  }

  function getTextVariants(text) {
    var key = String(text || '');
    if (Object.prototype.hasOwnProperty.call(textCache, key)) {
      return textCache[key];
    }
    var variants = [{ full: '', initials: '' }];
    var hasHanzi = false;
    for (var i = 0; i < key.length; i++) {
      var ch = key.charAt(i);
      var readings = getCharReadings(ch);
      if (!readings) {
        var lower = ch.toLowerCase();
        for (var v = 0; v < variants.length; v++) {
          variants[v].full += lower;
          variants[v].initials += lower;
        }
        continue;
      }
      hasHanzi = true;
      if (readings.length === 1 || variants.length >= MAX_VARIANTS) {
        var first = readings[0];
        for (var v1 = 0; v1 < variants.length; v1++) {
          variants[v1].full += first;
          variants[v1].initials += first.charAt(0);
        }
        continue;
      }
      var next = [];
      for (var v2 = 0; v2 < variants.length && next.length < MAX_VARIANTS; v2++) {
        for (var r = 0; r < readings.length && next.length < MAX_VARIANTS; r++) {
          next.push({
            full: variants[v2].full + readings[r],
            initials: variants[v2].initials + readings[r].charAt(0)
          });
        }
      }
      variants = next;
    }
    var result = hasHanzi ? variants : null;
    if (textCacheKeys.length >= MAX_TEXT_CACHE) {
      var oldest = textCacheKeys.shift();
      delete textCache[oldest];
    }
    textCacheKeys.push(key);
    textCache[key] = result;
    return result;
  }

  function isSubsequence(needle, haystack) {
    var ni = 0;
    for (var hi = 0; hi < haystack.length && ni < needle.length; hi++) {
      if (haystack.charCodeAt(hi) === needle.charCodeAt(ni)) ni++;
    }
    return ni === needle.length;
  }

  function scoreSingleVariant(q, full, initials) {
    if (initials === q) return 3600;
    if (initials.indexOf(q) === 0) return 3400 - initials.length;
    if (full === q) return 3300;
    if (full.indexOf(q) === 0) return 3100 - full.length;
    var initSub = initials.indexOf(q);
    if (initSub > 0) return 2800 - initSub * 10 - initials.length;
    var fullSub = full.indexOf(q);
    if (fullSub > 0) return 2600 - fullSub * 5 - full.length;
    if (isSubsequence(q, initials)) return 2200 - initials.length;
    if (isSubsequence(q, full)) return 1800 - full.length;
    return 0;
  }

  function pinyinMatchScore(text, rawQuery) {
    if (!supported || !text) return 0;
    var q = String(rawQuery || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!q || !/[a-z]/.test(q)) return 0;
    var variants = getTextVariants(text);
    if (!variants) return 0;
    var best = 0;
    for (var i = 0; i < variants.length; i++) {
      var s1 = scoreSingleVariant(q, variants[i].full, variants[i].initials);
      if (s1 > best) best = s1;
      // 同时去掉常见文件名分隔符再试一次，确保 "架构-设计.md" 能命中 jgsj
      var compactFull = variants[i].full.replace(/[-_.\s]+/g, '');
      var compactInit = variants[i].initials.replace(/[-_.\s]+/g, '');
      if (compactInit !== variants[i].initials) {
        var s2 = scoreSingleVariant(q, compactFull, compactInit);
        if (s2 > best) best = s2;
      }
    }
    return best;
  }

  M.pinyinMatchScore = pinyinMatchScore;
  M.matchesPinyinFilter = function(text, rawQuery) {
    return pinyinMatchScore(text, rawQuery) > 0;
  };
})(window.__mdp);

/* Companion Language row for the native Unity Settings popup in verified 082. */
(() => {
  'use strict';
  const KEY = 'merge-town.operations.locale.v1';
  const EVENT = 'merge-town-language-changed';
  const COPY = Object.freeze({
    en: { language: "Language", manual: "Applies to the whole game, not just activities.", host: "Follows the AHA app language. Change it here to switch the whole game.", failed: "Language could not be saved in this browser." },
    fr: { language: "Langue", manual: "S'applique à tout le jeu, pas seulement aux activités.", host: "Suit la langue de l'app AHA. Changez-la ici pour tout le jeu.", failed: "Enregistrement impossible." },
    zh: { language: "语言", manual: "作用于整个游戏，不只是活动。", host: "跟随 AHA 应用语言，可在此切换整个游戏。", failed: "语言保存失败。" },
    ar: { language: "اللغة", manual: "ينطبق على اللعبة كلها، ليس الأنشطة فقط.", host: "يتبع لغة تطبيق AHA. غيّرها هنا لتبديل اللعبة كلها.", failed: "تعذر حفظ اللغة." },
    hi: { language: "भाषा", manual: "पूरे गेम पर लागू होता है, सिर्फ़ गतिविधियों पर नहीं।", host: "AHA ऐप की भाषा मानता है। पूरा गेम बदलने के लिए यहाँ बदलें।", failed: "भाषा सहेजी नहीं जा सकी।" },
    ur: { language: "زبان", manual: "پورے گیم پر لاگو ہوتا ہے، صرف سرگرمیوں پر نہیں۔", host: "AHA ایپ کی زبان کے مطابق۔ پورے گیم کے لیے یہاں بدلیں۔", failed: "زبان محفوظ نہیں ہو سکی۔" },
    bn: { language: "ভাষা", manual: "পুরো গেমে প্রযোজ্য, শুধু অ্যাক্টিভিটিতে নয়।", host: "AHA অ্যাপের ভাষা অনুসরণ করে। পুরো গেম বদলাতে এখানে পরিবর্তন করুন।", failed: "ভাষা সংরক্ষণ করা যায়নি।" },
    sw: { language: "Lugha", manual: "Inatumika kwa mchezo mzima, si shughuli tu.", host: "Inafuata lugha ya programu ya AHA. Badilisha hapa mchezo mzima.", failed: "Lugha haikuweza kuhifadhiwa." },
    am: { language: "ቋንቋ", manual: "ለሙሉ ጨዋታው ይሰራል፣ ለእንቅስቃሴዎች ብቻ አይደለም።", host: "የAHA መተግበሪያ ቋንቋ ይከተላል። ሙሉ ጨዋታውን ለመቀየር እዚህ ቀይር።", failed: "ቋንቋው መቀመጥ አልቻለም።" },
    ha: { language: "Harshe", manual: "Yana aiki a dukan wasan, ba ayyukan kawai ba.", host: "Yana bin harshen app na AHA. Canza nan don dukan wasan.", failed: "Ba a iya adana harshe ba." },
    id: { language: "Bahasa", manual: "Berlaku untuk seluruh game, bukan hanya aktivitas.", host: "Mengikuti bahasa aplikasi AHA. Ubah di sini untuk seluruh game.", failed: "Bahasa gagal disimpan." },
    fil: { language: "Wika", manual: "Nalalapat sa buong laro, hindi lang sa mga activity.", host: "Sumusunod sa wika ng AHA app. Baguhin dito para sa buong laro.", failed: "Nabigong i-save ang wika." },
    pt: { language: "Idioma", manual: "Vale para o jogo inteiro, não só as atividades.", host: "Segue o idioma do app AHA. Altere aqui para o jogo inteiro.", failed: "Falha ao salvar o idioma." },
  });
  const names = { en: "English", fr: "Français", ar: "العربية", hi: "हिन्दी", ur: "اردو", bn: "বাংলা", sw: "Kiswahili", am: "አማርኛ", ha: "Hausa", id: "Bahasa Indonesia", fil: "Filipino", pt: "Português", zh: "中文" };
  const root = document.createElement('section');
  root.id = 'merge-town-settings-language';
  root.hidden = true;
  root.setAttribute('aria-labelledby', 'merge-town-language-label');
  const row = document.createElement('div');
  row.className = 'mt-settings-language-row';
  const label = document.createElement('label');
  label.id = 'merge-town-language-label';
  label.htmlFor = 'merge-town-language-select';
  const picker = document.createElement('select');
  picker.id = label.htmlFor;
  picker.setAttribute('aria-describedby', 'merge-town-language-scope');
  for (const [code, text] of Object.entries(names)) {
    const option = new Option(text, code);
    option.lang = code;
    picker.append(option);
  }
  const hint = document.createElement('p');
  hint.id = 'merge-town-language-scope';
  hint.setAttribute('aria-live', 'polite');
  row.append(label, picker);
  root.append(row, hint);
  document.body.append(root);

  let locale = 'en';
  let hostManaged = false;
  let copy;
  let nativeOpen = false;
  let timer = 0;
  let saveFailed = false;
  let canvas;
  const readPreference = () => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  };

  function draw() {
    const text = COPY[locale] || COPY.en;
    root.lang = locale;
    root.dir = locale === 'ur' || locale === 'ar' ? 'rtl' : 'ltr';
    label.textContent = text.language;
    picker.value = locale;
    picker.disabled = hostManaged;
    hint.textContent = saveFailed ? text.failed : text[hostManaged ? 'host' : 'manual'];
    fitLabel();
  }

  // Never clip or ellipsise: shrink the font until the text fits its own box.
  function measure(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  }

  function fitLabel() {
    if (root.hidden) return;
    label.style.fontSize = '';
    const base = parseFloat(getComputedStyle(label).fontSize);
    const avail = label.clientWidth;
    if (!(base > 0) || !(avail > 0)) return;
    let size = base;
    for (let pass = 0; pass < 10; pass += 1) {
      const width = measure(label).width;
      if (width <= avail + 1) break;
      const next = Math.max(base * 0.45, size * Math.min(avail / width, 0.94));
      if (next >= size - 0.05) break;
      size = next;
      label.style.fontSize = size + 'px';
    }
  }

  function fitPicker() {
    if (root.hidden) return;
    picker.style.fontSize = '';
    const base = parseFloat(getComputedStyle(picker).fontSize);
    if (!(base > 0)) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;left:-9999px;top:0;';
    probe.style.font = getComputedStyle(picker).font;
    probe.textContent = names[locale] || picker.value;
    document.body.append(probe);
    const need = probe.getBoundingClientRect().width;
    probe.remove();
    const avail = picker.clientWidth - 24;
    if (!(avail > 0) || need <= avail) return;
    picker.style.fontSize = Math.max(base * 0.5, base * (avail / need)) + 'px';
  }

  function commit(value, source, notify = true) {
    const managed = source === 'host';
    const changed = hostManaged !== managed || locale !== value;
    hostManaged = managed;
    locale = value;
    draw();
    if (changed && notify) {
      const detail = Object.freeze({ locale, source, hostManaged });
      window.dispatchEvent(new CustomEvent(EVENT, { detail }));
    }
  }

  function refreshHost() {
    if (!copy || document.hidden) return false;
    let result;
    try {
      const host = window.parent;
      if (host === window || typeof host.a_bridge?.call !== 'function') return false;
      result = copy.readAhaLanguage(host.bridgeCore);
    } catch { return false; }
    // Missing field, malformed JSON, or temporary exception must not cause fallback flashes.
    if (result?.status !== 'available') return false;
    saveFailed = false;
    // A syntactically present but unsupported AHA language follows 082's English fallback.
    commit(result.locale || 'en', 'host');
    return true;
  }

  function position() {
    if (!nativeOpen || !canvas) return;
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      root.hidden = true;
      return;
    }
    // Native centered panel follows the portrait design width, capped by usable viewport height.
    const contentWidth = Math.min(r.width, r.height * 390 / 600);
    // Native rows are 105 reference units tall and ~.105 of the content width apart; the
    // revealed third row centre is +.141. Match its height so the row band covers it exactly.
    const rowHeight = 105 * (r.width / 1080);
    // `top` from the style is the band's top edge, so centre it on the native row centre.
    const top = Math.min(r.top + r.height / 2 + contentWidth * .141, r.bottom - 88) - rowHeight / 2;
    root.style.height = `${rowHeight}px`;
    root.style.left = `${r.left + r.width / 2}px`;
    root.style.top = `${top}px`;
    root.style.width = `${Math.min(contentWidth * .85, r.width - 16, 470)}px`;
    root.hidden = false;
    fitLabel();
    fitPicker();
  }

  function sample() {
    if (document.hidden) return;
    if (!copy && window.MergeTownOpsLocale) {
      copy = window.MergeTownOpsLocale;
      commit(copy.normalizeLocale(readPreference()) || 'en', 'manual', false);
      refreshHost();
    }
    const signal = window.unityInstance?.Module?.asm?.merge_settings_visible;
    const open = Boolean(copy && signal instanceof WebAssembly.Global && signal.value === 1);
    if (nativeOpen === open) return;
    nativeOpen = open;
    if (open) {
      canvas = document.getElementById('canvas');
      if (!hostManaged) commit(copy.normalizeLocale(readPreference()) || locale, 'manual', false);
      refreshHost();
      position();
    } else {
      root.hidden = true;
    }
  }

  function wake() {
    if (document.hidden) {
      window.clearInterval(timer);
      timer = 0;
      return;
    }
    sample();
    if (nativeOpen) { refreshHost(); position(); }
    if (!timer) timer = window.setInterval(sample, 50);
  }

  picker.addEventListener('change', () => {
    if (!nativeOpen || !copy) return;
    if (hostManaged || refreshHost()) { draw(); return; }
    const value = copy.normalizeLocale(picker.value);
    if (!value) { draw(); return; }
    try {
      localStorage.setItem(KEY,value);
      saveFailed = false;
    } catch {
      saveFailed = true;
      draw();
      return;
    }
    commit(value,'manual');
  });
  window.addEventListener(EVENT, ({detail}) => {
    if (!copy || hostManaged || detail?.source !== 'manual' || detail.hostManaged !== false) return;
    const value = copy.normalizeLocale(detail.locale);
    if (value && copy.normalizeLocale(readPreference()) === value && value !== locale) {
      saveFailed = false;
      commit(value,'manual',false);
    }
  });
  window.addEventListener('storage', (event) => {
    if (copy && !hostManaged && (event.key === KEY || event.key === null)) {
      saveFailed = false;
      commit(copy.normalizeLocale(readPreference()) || 'en','manual');
    }
  });
  window.addEventListener('focus',wake);
  window.addEventListener('pageshow',wake);
  document.addEventListener('visibilitychange',wake);
  window.addEventListener('pagehide', () => {
    window.clearInterval(timer);
    timer = 0;
  });
  window.addEventListener('resize',position,{passive:true});
  window.visualViewport?.addEventListener('resize',position,{passive:true});
  draw();
  wake();
})();

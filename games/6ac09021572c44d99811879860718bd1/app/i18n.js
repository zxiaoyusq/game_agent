// Single source of truth for player-facing text. 15 locales, semantic keys, full sentences.
// Pure data + pure functions: importable from the shell, from the in-game patches and from node tests.
// No web fonts are referenced anywhere: every locale renders with platform fonts for its script.

export const LOCALES = [
  {code: "en", name: "English", dir: "ltr", script: "latin"},
  {code: "de", name: "Deutsch", dir: "ltr", script: "latin"},
  {code: "es", name: "Español", dir: "ltr", script: "latin"},
  {code: "fr", name: "Français", dir: "ltr", script: "latin"},
  {code: "it", name: "Italiano", dir: "ltr", script: "latin"},
  {code: "pt", name: "Português", dir: "ltr", script: "latin"},
  {code: "tr", name: "Türkçe", dir: "ltr", script: "latin"},
  {code: "id", name: "Bahasa Indonesia", dir: "ltr", script: "latin"},
  {code: "ru", name: "Русский", dir: "ltr", script: "cyrillic"},
  {code: "hi", name: "हिन्दी", dir: "ltr", script: "devanagari"},
  {code: "bn", name: "বাংলা", dir: "ltr", script: "bengali"},
  {code: "th", name: "ไทย", dir: "ltr", script: "thai"},
  {code: "zh", name: "中文", dir: "ltr", script: "han"},
  {code: "ar", name: "العربية", dir: "rtl", script: "arabic"},
  {code: "ur", name: "اردو", dir: "rtl", script: "arabic"}
];

// Keys are semantic and identical for every locale; a missing key falls back to English, never to a raw key.
export const MESSAGES = {
  en: {
    "nav.contracts": "CONTRACTS", "nav.daily": "DAILY", "nav.tasks": "TASKS", "nav.explore": "RANGE MAP", "nav.collection": "CABINET",
    "ui.close": "CLOSE", "ui.language": "LANGUAGE", "ui.start": "PLAY", "ui.locked": "LOCKED", "ui.ready": "READY", "ui.done": "CLEARED",
    "contracts.stars": "{stars}/{total} STARS",
    "guide.title": "NEXT STAR", "guide.body": "Reach {target}% on {mission}", "guide.missing": "{gap} more stars to unlock", "guide.none": "Every star collected",
    "daily.title": "DAILY CONTRACT", "daily.today": "Today's contract", "daily.cleared": "Cleared today", "daily.period": "Day {period}",
    "playtime.label": "{minutes} min played today", "playtime.next": "Next medal at {seconds}s",
    "tasks.title": "RANGE TASK", "tasks.body": "First hit on {map} counts", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} ranges visited",
    "collect.medals": "{count} medals", "collect.next": "{count} medals unlock {name}",
    "ach.progress": "{count}/{total} unlocked",
    "free.badge": "FREE · NO ADS",
    "ad.confirm": "Tap again for {item} x{count}", "ad.none": "NO BONUS", "ad.ready": "BONUS READY",
    "result.starGap": "{current}/{required} STARS · {missing} MORE",
    "result.next": "NEXT · {mission}", "result.soon": "SOON", "result.complete": "COMPLETE", "result.retry": "RETRY · GOAL {target}%",
    "result.goal": "GOAL {target}%", "result.grade": "GRADE {grade}"
  },
  de: {
    "nav.contracts": "AUFTRÄGE", "nav.daily": "TÄGLICH", "nav.tasks": "AUFGABEN", "nav.explore": "KARTE", "nav.collection": "VITRINE",
    "ui.close": "ZURÜCK", "ui.language": "SPRACHE", "ui.start": "SPIELEN", "ui.locked": "GESPERRT", "ui.ready": "BEREIT", "ui.done": "GESCHAFFT",
    "contracts.stars": "{stars}/{total} STERNE",
    "guide.title": "NÄCHSTER STERN", "guide.body": "Erreiche {target}% bei {mission}", "guide.missing": "Noch {gap} Sterne zum Freischalten", "guide.none": "Alle Sterne gesammelt",
    "daily.title": "TAGESAUFTRAG", "daily.today": "Auftrag von heute", "daily.cleared": "Heute geschafft", "daily.period": "Tag {period}",
    "playtime.label": "Heute {minutes} Min. gespielt", "playtime.next": "Nächste Medaille bei {seconds}s",
    "tasks.title": "PLATZAUFGABE", "tasks.body": "Der erste Treffer auf {map} zählt", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} Plätze besucht",
    "collect.medals": "{count} Medaillen", "collect.next": "{count} Medaillen schalten {name} frei",
    "ach.progress": "{count}/{total} freigeschaltet",
    "free.badge": "GRATIS · KEINE WERBUNG",
    "ad.confirm": "Nochmal tippen für {item} x{count}", "ad.none": "KEIN BONUS", "ad.ready": "BONUS BEREIT",
    "result.starGap": "{current}/{required} STERNE · {missing} FEHLEN",
    "result.next": "WEITER · {mission}", "result.soon": "BALD", "result.complete": "FERTIG", "result.retry": "NOCHMAL · ZIEL {target}%",
    "result.goal": "ZIEL {target}%", "result.grade": "NOTE {grade}"
  },
  es: {
    "nav.contracts": "CONTRATOS", "nav.daily": "DIARIO", "nav.tasks": "TAREAS", "nav.explore": "MAPA", "nav.collection": "VITRINA",
    "ui.close": "CERRAR", "ui.language": "IDIOMA", "ui.start": "JUGAR", "ui.locked": "BLOQUEADO", "ui.ready": "LISTO", "ui.done": "SUPERADO",
    "contracts.stars": "{stars}/{total} ESTRELLAS",
    "guide.title": "SIGUIENTE ESTRELLA", "guide.body": "Llega al {target}% en {mission}", "guide.missing": "Faltan {gap} estrellas para abrir", "guide.none": "Todas las estrellas reunidas",
    "daily.title": "CONTRATO DIARIO", "daily.today": "Contrato de hoy", "daily.cleared": "Superado hoy", "daily.period": "Día {period}",
    "playtime.label": "{minutes} min jugados hoy", "playtime.next": "Próxima medalla a los {seconds}s",
    "tasks.title": "TAREA DEL CAMPO", "tasks.body": "Cuenta el primer impacto en {map}", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} campos visitados",
    "collect.medals": "{count} medallas", "collect.next": "{count} medallas abren {name}",
    "ach.progress": "{count}/{total} desbloqueados",
    "free.badge": "GRATIS · SIN ANUNCIOS",
    "ad.confirm": "Toca otra vez para {item} x{count}", "ad.none": "SIN BONUS", "ad.ready": "BONUS LISTO",
    "result.starGap": "{current}/{required} ESTRELLAS · FALTAN {missing}",
    "result.next": "SIGUE · {mission}", "result.soon": "PRONTO", "result.complete": "COMPLETO", "result.retry": "REPETIR · META {target}%",
    "result.goal": "META {target}%", "result.grade": "NOTA {grade}"
  },
  fr: {
    "nav.contracts": "CONTRATS", "nav.daily": "DU JOUR", "nav.tasks": "TÂCHES", "nav.explore": "CARTE", "nav.collection": "VITRINE",
    "ui.close": "FERMER", "ui.language": "LANGUE", "ui.start": "JOUER", "ui.locked": "VERROUILLÉ", "ui.ready": "PRÊT", "ui.done": "RÉUSSI",
    "contracts.stars": "{stars}/{total} ÉTOILES",
    "guide.title": "PROCHAINE ÉTOILE", "guide.body": "Atteins {target}% sur {mission}", "guide.missing": "Encore {gap} étoiles à débloquer", "guide.none": "Toutes les étoiles réunies",
    "daily.title": "CONTRAT DU JOUR", "daily.today": "Contrat du jour", "daily.cleared": "Réussi aujourd'hui", "daily.period": "Jour {period}",
    "playtime.label": "{minutes} min jouées aujourd'hui", "playtime.next": "Prochaine médaille à {seconds}s",
    "tasks.title": "TÂCHE DU TERRAIN", "tasks.body": "Le premier tir sur {map} compte", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} terrains visités",
    "collect.medals": "{count} médailles", "collect.next": "{count} médailles débloquent {name}",
    "ach.progress": "{count}/{total} débloqués",
    "free.badge": "GRATUIT · SANS PUB",
    "ad.confirm": "Touche encore pour {item} x{count}", "ad.none": "PAS DE BONUS", "ad.ready": "BONUS PRÊT",
    "result.starGap": "{current}/{required} ÉTOILES · {missing} MANQUENT",
    "result.next": "SUITE · {mission}", "result.soon": "BIENTÔT", "result.complete": "TERMINÉ", "result.retry": "REJOUER · BUT {target}%",
    "result.goal": "BUT {target}%", "result.grade": "NOTE {grade}"
  },
  it: {
    "nav.contracts": "CONTRATTI", "nav.daily": "OGGI", "nav.tasks": "COMPITI", "nav.explore": "MAPPA", "nav.collection": "VETRINA",
    "ui.close": "CHIUDI", "ui.language": "LINGUA", "ui.start": "GIOCA", "ui.locked": "BLOCCATO", "ui.ready": "PRONTO", "ui.done": "SUPERATO",
    "contracts.stars": "{stars}/{total} STELLE",
    "guide.title": "PROSSIMA STELLA", "guide.body": "Raggiungi il {target}% su {mission}", "guide.missing": "Ancora {gap} stelle per sbloccare", "guide.none": "Tutte le stelle raccolte",
    "daily.title": "CONTRATTO DEL GIORNO", "daily.today": "Contratto di oggi", "daily.cleared": "Superato oggi", "daily.period": "Giorno {period}",
    "playtime.label": "{minutes} min giocati oggi", "playtime.next": "Prossima medaglia a {seconds}s",
    "tasks.title": "COMPITO DEL CAMPO", "tasks.body": "Conta il primo colpo su {map}", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} campi visitati",
    "collect.medals": "{count} medaglie", "collect.next": "{count} medaglie sbloccano {name}",
    "ach.progress": "{count}/{total} sbloccati",
    "free.badge": "GRATIS · SENZA PUB",
    "ad.confirm": "Tocca di nuovo per {item} x{count}", "ad.none": "NESSUN BONUS", "ad.ready": "BONUS PRONTO",
    "result.starGap": "{current}/{required} STELLE · NE MANCANO {missing}",
    "result.next": "AVANTI · {mission}", "result.soon": "PRESTO", "result.complete": "FATTO", "result.retry": "RIPROVA · META {target}%",
    "result.goal": "META {target}%", "result.grade": "VOTO {grade}"
  },
  pt: {
    "nav.contracts": "CONTRATOS", "nav.daily": "DIÁRIO", "nav.tasks": "TAREFAS", "nav.explore": "MAPA", "nav.collection": "VITRINE",
    "ui.close": "FECHAR", "ui.language": "IDIOMA", "ui.start": "JOGAR", "ui.locked": "BLOQUEADO", "ui.ready": "PRONTO", "ui.done": "CONCLUÍDO",
    "contracts.stars": "{stars}/{total} ESTRELAS",
    "guide.title": "PRÓXIMA ESTRELA", "guide.body": "Chegue a {target}% em {mission}", "guide.missing": "Faltam {gap} estrelas para abrir", "guide.none": "Todas as estrelas reunidas",
    "daily.title": "CONTRATO DIÁRIO", "daily.today": "Contrato de hoje", "daily.cleared": "Concluído hoje", "daily.period": "Dia {period}",
    "playtime.label": "{minutes} min jogados hoje", "playtime.next": "Próxima medalha em {seconds}s",
    "tasks.title": "TAREFA DO CAMPO", "tasks.body": "Vale o primeiro acerto em {map}", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} campos visitados",
    "collect.medals": "{count} medalhas", "collect.next": "{count} medalhas liberam {name}",
    "ach.progress": "{count}/{total} liberados",
    "free.badge": "GRÁTIS · SEM ANÚNCIOS",
    "ad.confirm": "Toque de novo para {item} x{count}", "ad.none": "SEM BÔNUS", "ad.ready": "BÔNUS PRONTO",
    "result.starGap": "{current}/{required} ESTRELAS · FALTAM {missing}",
    "result.next": "PRÓXIMO · {mission}", "result.soon": "EM BREVE", "result.complete": "COMPLETO", "result.retry": "REPETIR · META {target}%",
    "result.goal": "META {target}%", "result.grade": "NOTA {grade}"
  },
  tr: {
    "nav.contracts": "SÖZLEŞMELER", "nav.daily": "GÜNLÜK", "nav.tasks": "GÖREVLER", "nav.explore": "HARİTA", "nav.collection": "VİTRİN",
    "ui.close": "KAPAT", "ui.language": "DİL", "ui.start": "OYNA", "ui.locked": "KİLİTLİ", "ui.ready": "HAZIR", "ui.done": "TAMAM",
    "contracts.stars": "{stars}/{total} YILDIZ",
    "guide.title": "SIRADAKİ YILDIZ", "guide.body": "{mission} bölümünde %{target} hedefle", "guide.missing": "Açmak için {gap} yıldız daha", "guide.none": "Tüm yıldızlar toplandı",
    "daily.title": "GÜNLÜK SÖZLEŞME", "daily.today": "Bugünün sözleşmesi", "daily.cleared": "Bugün tamamlandı", "daily.period": "Gün {period}",
    "playtime.label": "Bugün {minutes} dk oynandı", "playtime.next": "Sıradaki madalya {seconds}sn",
    "tasks.title": "SAHA GÖREVİ", "tasks.body": "{map} haritasındaki ilk vuruş sayılır", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} saha gezildi",
    "collect.medals": "{count} madalya", "collect.next": "{count} madalya {name} açar",
    "ach.progress": "{count}/{total} açıldı",
    "free.badge": "ÜCRETSİZ · REKLAMSIZ",
    "ad.confirm": "{item} x{count} için tekrar dokun", "ad.none": "BONUS YOK", "ad.ready": "BONUS HAZIR",
    "result.starGap": "{current}/{required} YILDIZ · {missing} EKSİK",
    "result.next": "SIRADAKİ · {mission}", "result.soon": "YAKINDA", "result.complete": "BİTTİ", "result.retry": "TEKRAR · HEDEF %{target}",
    "result.goal": "HEDEF %{target}", "result.grade": "DERECE {grade}"
  },
  id: {
    "nav.contracts": "KONTRAK", "nav.daily": "HARIAN", "nav.tasks": "TUGAS", "nav.explore": "PETA", "nav.collection": "LEMARI",
    "ui.close": "TUTUP", "ui.language": "BAHASA", "ui.start": "MAIN", "ui.locked": "TERKUNCI", "ui.ready": "SIAP", "ui.done": "SELESAI",
    "contracts.stars": "{stars}/{total} BINTANG",
    "guide.title": "BINTANG BERIKUT", "guide.body": "Capai {target}% di {mission}", "guide.missing": "Kurang {gap} bintang untuk membuka", "guide.none": "Semua bintang terkumpul",
    "daily.title": "KONTRAK HARIAN", "daily.today": "Kontrak hari ini", "daily.cleared": "Selesai hari ini", "daily.period": "Hari {period}",
    "playtime.label": "{minutes} menit bermain hari ini", "playtime.next": "Medali berikut di {seconds}s",
    "tasks.title": "TUGAS LAPANGAN", "tasks.body": "Pukulan pertama di {map} dihitung", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} lapangan dikunjungi",
    "collect.medals": "{count} medali", "collect.next": "{count} medali membuka {name}",
    "ach.progress": "{count}/{total} terbuka",
    "free.badge": "GRATIS · TANPA IKLAN",
    "ad.confirm": "Ketuk lagi untuk {item} x{count}", "ad.none": "TANPA BONUS", "ad.ready": "BONUS SIAP",
    "result.starGap": "{current}/{required} BINTANG · KURANG {missing}",
    "result.next": "LANJUT · {mission}", "result.soon": "SEGERA", "result.complete": "TUNTAS", "result.retry": "ULANGI · TARGET {target}%",
    "result.goal": "TARGET {target}%", "result.grade": "NILAI {grade}"
  },
  ru: {
    "nav.contracts": "КОНТРАКТЫ", "nav.daily": "ДЕНЬ", "nav.tasks": "ЗАДАЧИ", "nav.explore": "КАРТА", "nav.collection": "ВИТРИНА",
    "ui.close": "ЗАКРЫТЬ", "ui.language": "ЯЗЫК", "ui.start": "ИГРАТЬ", "ui.locked": "ЗАКРЫТО", "ui.ready": "ГОТОВО", "ui.done": "ПРОЙДЕНО",
    "contracts.stars": "{stars}/{total} ЗВЁЗД",
    "guide.title": "СЛЕДУЮЩАЯ ЗВЕЗДА", "guide.body": "Наберите {target}% на «{mission}»", "guide.missing": "Ещё {gap} звёзд до открытия", "guide.none": "Все звёзды собраны",
    "daily.title": "КОНТРАКТ ДНЯ", "daily.today": "Контракт дня", "daily.cleared": "Пройден сегодня", "daily.period": "День {period}",
    "playtime.label": "Сегодня {minutes} мин игры", "playtime.next": "Следующая медаль на {seconds} с",
    "tasks.title": "ЗАДАЧА ПОЛИГОНА", "tasks.body": "Считается первое попадание на «{map}»", "tasks.progress": "{count}/{total}",
    "explore.progress": "Посещено полигонов: {found}/{total}",
    "collect.medals": "Медалей: {count}", "collect.next": "{count} медалей открывают {name}",
    "ach.progress": "Открыто {count}/{total}",
    "free.badge": "БЕСПЛАТНО · БЕЗ РЕКЛАМЫ",
    "ad.confirm": "Нажмите ещё раз: {item} ×{count}", "ad.none": "БЕЗ БОНУСА", "ad.ready": "БОНУС ГОТОВ",
    "result.starGap": "{current}/{required} ЗВЁЗД · НЕ ХВАТАЕТ {missing}",
    "result.next": "ДАЛЕЕ · {mission}", "result.soon": "СКОРО", "result.complete": "ГОТОВО", "result.retry": "ЕЩЁ РАЗ · ЦЕЛЬ {target}%",
    "result.goal": "ЦЕЛЬ {target}%", "result.grade": "ОЦЕНКА {grade}"
  },
  hi: {
    "nav.contracts": "कॉन्ट्रैक्ट", "nav.daily": "रोज़", "nav.tasks": "काम", "nav.explore": "नक्शा", "nav.collection": "संग्रह",
    "ui.close": "बंद करें", "ui.language": "भाषा", "ui.start": "खेलें", "ui.locked": "बंद", "ui.ready": "तैयार", "ui.done": "पूरा",
    "contracts.stars": "{stars}/{total} सितारे",
    "guide.title": "अगला सितारा", "guide.body": "{mission} पर {target}% तक पहुँचें", "guide.missing": "खोलने के लिए {gap} सितारे और", "guide.none": "सभी सितारे इकट्ठे",
    "daily.title": "आज का कॉन्ट्रैक्ट", "daily.today": "आज का कॉन्ट्रैक्ट", "daily.cleared": "आज पूरा हुआ", "daily.period": "दिन {period}",
    "playtime.label": "आज {minutes} मिनट खेला", "playtime.next": "अगला मेडल {seconds} सेकंड पर",
    "tasks.title": "मैदान का काम", "tasks.body": "{map} पर पहला निशाना गिना जाएगा", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} मैदान देखे",
    "collect.medals": "{count} मेडल", "collect.next": "{count} मेडल से {name} खुलता है",
    "ach.progress": "{count}/{total} खुले",
    "free.badge": "मुफ़्त · बिना विज्ञापन",
    "ad.confirm": "{item} x{count} के लिए फिर दबाएँ", "ad.none": "कोई बोनस नहीं", "ad.ready": "बोनस तैयार",
    "result.starGap": "{current}/{required} सितारे · {missing} कम",
    "result.next": "अगला · {mission}", "result.soon": "जल्द", "result.complete": "पूरा", "result.retry": "फिर से · लक्ष्य {target}%",
    "result.goal": "लक्ष्य {target}%", "result.grade": "ग्रेड {grade}"
  },
  bn: {
    "nav.contracts": "চুক্তি", "nav.daily": "দৈনিক", "nav.tasks": "কাজ", "nav.explore": "মানচিত্র", "nav.collection": "সংগ্রহ",
    "ui.close": "বন্ধ", "ui.language": "ভাষা", "ui.start": "খেলুন", "ui.locked": "বন্ধ", "ui.ready": "প্রস্তুত", "ui.done": "সম্পন্ন",
    "contracts.stars": "{stars}/{total} তারা",
    "guide.title": "পরের তারা", "guide.body": "{mission}-এ {target}% পর্যন্ত যান", "guide.missing": "খুলতে আরও {gap} তারা দরকার", "guide.none": "সব তারা জমেছে",
    "daily.title": "আজকের চুক্তি", "daily.today": "আজকের চুক্তি", "daily.cleared": "আজ সম্পন্ন", "daily.period": "দিন {period}",
    "playtime.label": "আজ {minutes} মিনিট খেলা", "playtime.next": "পরের পদক {seconds} সেকেন্ডে",
    "tasks.title": "মাঠের কাজ", "tasks.body": "{map}-এ প্রথম আঘাত গণনা হবে", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} মাঠ দেখা হয়েছে",
    "collect.medals": "{count} পদক", "collect.next": "{count} পদকে {name} খোলে",
    "ach.progress": "{count}/{total} খোলা",
    "free.badge": "ফ্রি · বিজ্ঞাপন ছাড়া",
    "ad.confirm": "{item} x{count}-এর জন্য আবার চাপুন", "ad.none": "কোনো বোনাস নেই", "ad.ready": "বোনাস প্রস্তুত",
    "result.starGap": "{current}/{required} তারা · {missing} কম",
    "result.next": "পরের · {mission}", "result.soon": "শীঘ্রই", "result.complete": "সম্পূর্ণ", "result.retry": "আবার · লক্ষ্য {target}%",
    "result.goal": "লক্ষ্য {target}%", "result.grade": "গ্রেড {grade}"
  },
  th: {
    "nav.contracts": "สัญญา", "nav.daily": "รายวัน", "nav.tasks": "งาน", "nav.explore": "แผนที่", "nav.collection": "ตู้สะสม",
    "ui.close": "ปิด", "ui.language": "ภาษา", "ui.start": "เล่น", "ui.locked": "ล็อก", "ui.ready": "พร้อม", "ui.done": "ผ่านแล้ว",
    "contracts.stars": "{stars}/{total} ดาว",
    "guide.title": "ดาวถัดไป", "guide.body": "ทำถึง {target}% ใน {mission}", "guide.missing": "ขาดอีก {gap} ดาวเพื่อปลดล็อก", "guide.none": "เก็บดาวครบแล้ว",
    "daily.title": "สัญญารายวัน", "daily.today": "สัญญาของวันนี้", "daily.cleared": "ผ่านแล้ววันนี้", "daily.period": "วันที่ {period}",
    "playtime.label": "วันนี้เล่น {minutes} นาที", "playtime.next": "เหรียญถัดไปที่ {seconds} วินาที",
    "tasks.title": "งานสนาม", "tasks.body": "นับการยิงแรกที่ {map}", "tasks.progress": "{count}/{total}",
    "explore.progress": "เยี่ยมชม {found}/{total} สนาม",
    "collect.medals": "{count} เหรียญ", "collect.next": "{count} เหรียญปลดล็อก {name}",
    "ach.progress": "ปลดล็อก {count}/{total}",
    "free.badge": "ฟรี · ไม่มีโฆษณา",
    "ad.confirm": "แตะอีกครั้งเพื่อรับ {item} x{count}", "ad.none": "ไม่ได้โบนัส", "ad.ready": "โบนัสพร้อม",
    "result.starGap": "{current}/{required} ดาว · ขาด {missing}",
    "result.next": "ต่อไป · {mission}", "result.soon": "เร็ว ๆ นี้", "result.complete": "เสร็จสิ้น", "result.retry": "ลองใหม่ · เป้า {target}%",
    "result.goal": "เป้า {target}%", "result.grade": "เกรด {grade}"
  },
  zh: {
    "nav.contracts": "合约", "nav.daily": "每日", "nav.tasks": "任务", "nav.explore": "靶场", "nav.collection": "陈列柜",
    "ui.close": "关闭", "ui.language": "语言", "ui.start": "开始", "ui.locked": "未解锁", "ui.ready": "可挑战", "ui.done": "已通关",
    "contracts.stars": "{stars}/{total} 星",
    "guide.title": "下一颗星", "guide.body": "在 {mission} 拿到 {target}%", "guide.missing": "还差 {gap} 星解锁", "guide.none": "所有星星已集齐",
    "daily.title": "每日合约", "daily.today": "今日合约", "daily.cleared": "今日已完成", "daily.period": "第 {period} 天",
    "playtime.label": "今日已玩 {minutes} 分钟", "playtime.next": "再玩到 {seconds} 秒得奖章",
    "tasks.title": "靶场任务", "tasks.body": "在 {map} 的第一次命中计为完成", "tasks.progress": "{count}/{total}",
    "explore.progress": "已到访 {found}/{total} 个靶场",
    "collect.medals": "{count} 枚奖章", "collect.next": "{count} 枚奖章解锁 {name}",
    "ach.progress": "已解锁 {count}/{total}",
    "free.badge": "免费 · 无广告",
    "ad.confirm": "再点一次领取 {item} ×{count}", "ad.none": "没有奖励", "ad.ready": "奖励已到",
    "result.starGap": "{current}/{required} 星 · 还差 {missing}",
    "result.next": "下一关 · {mission}", "result.soon": "即将开放", "result.complete": "全部完成", "result.retry": "重试 · 目标 {target}%",
    "result.goal": "目标 {target}%", "result.grade": "评分 {grade}"
  },
  ar: {
    "nav.contracts": "العقود", "nav.daily": "اليومي", "nav.tasks": "المهام", "nav.explore": "الخريطة", "nav.collection": "الخزانة",
    "ui.close": "إغلاق", "ui.language": "اللغة", "ui.start": "ابدأ", "ui.locked": "مقفل", "ui.ready": "جاهز", "ui.done": "مُنجز",
    "contracts.stars": "{stars}/{total} نجمة",
    "guide.title": "النجمة التالية", "guide.body": "ابلغ {target}% في {mission}", "guide.missing": "تحتاج {gap} نجمة للفتح", "guide.none": "جُمعت كل النجوم",
    "daily.title": "عقد اليوم", "daily.today": "عقد اليوم", "daily.cleared": "أُنجز اليوم", "daily.period": "اليوم {period}",
    "playtime.label": "لعبت {minutes} دقيقة اليوم", "playtime.next": "الوسام التالي عند {seconds} ثانية",
    "tasks.title": "مهمة الميدان", "tasks.body": "تُحسب أول إصابة في {map}", "tasks.progress": "{count}/{total}",
    "explore.progress": "زيارة {found}/{total} ميدانًا",
    "collect.medals": "{count} وسام", "collect.next": "{count} وسام تفتح {name}",
    "ach.progress": "فُتح {count}/{total}",
    "free.badge": "مجاني · بلا إعلانات",
    "ad.confirm": "اضغط مرة أخرى للحصول على {item} ×{count}", "ad.none": "لا مكافأة", "ad.ready": "المكافأة جاهزة",
    "result.starGap": "{current}/{required} نجمة · ينقص {missing}",
    "result.next": "التالي · {mission}", "result.soon": "قريبًا", "result.complete": "مكتمل", "result.retry": "إعادة · الهدف {target}%",
    "result.goal": "الهدف {target}%", "result.grade": "التقييم {grade}"
  },
  ur: {
    "nav.contracts": "معاہدے", "nav.daily": "روزانہ", "nav.tasks": "کام", "nav.explore": "نقشہ", "nav.collection": "الماری",
    "ui.close": "بند کریں", "ui.language": "زبان", "ui.start": "کھیلیں", "ui.locked": "بند", "ui.ready": "تیار", "ui.done": "مکمل",
    "contracts.stars": "{stars}/{total} ستارے",
    "guide.title": "اگلا ستارہ", "guide.body": "{mission} میں {target}% تک پہنچیں", "guide.missing": "کھولنے کے لیے {gap} ستارے مزید", "guide.none": "تمام ستارے جمع",
    "daily.title": "آج کا معاہدہ", "daily.today": "آج کا معاہدہ", "daily.cleared": "آج مکمل", "daily.period": "دن {period}",
    "playtime.label": "آج {minutes} منٹ کھیلے", "playtime.next": "اگلا تمغہ {seconds} سیکنڈ پر",
    "tasks.title": "میدان کا کام", "tasks.body": "{map} پر پہلی ضرب گنی جائے گی", "tasks.progress": "{count}/{total}",
    "explore.progress": "{found}/{total} میدان دیکھے",
    "collect.medals": "{count} تمغے", "collect.next": "{count} تمغے {name} کھولتے ہیں",
    "ach.progress": "{count}/{total} کھلے",
    "free.badge": "مفت · اشتہار کے بغیر",
    "ad.confirm": "{item} ×{count} کے لیے دوبارہ دبائیں", "ad.none": "کوئی بونس نہیں", "ad.ready": "بونس تیار",
    "result.starGap": "{current}/{required} ستارے · {missing} کم",
    "result.next": "اگلا · {mission}", "result.soon": "جلد", "result.complete": "مکمل", "result.retry": "دوبارہ · ہدف {target}%",
    "result.goal": "ہدف {target}%", "result.grade": "درجہ {grade}"
  }
};

export const FALLBACK = "en";
export const STORAGE_KEY = "tnt-language";

const byCode = new Map(LOCALES.map(l => [l.code, l]));

export function normalize(input) {
  if (typeof input !== "string" || !input) return null;
  const base = input.trim().toLowerCase().split(/[-_]/)[0];
  return byCode.has(base) ? base : null;
}

// Host header wins, then the player's saved choice, then the browser, then English.
export function resolve({hostLang, stored, navigatorLang} = {}) {
  return normalize(hostLang) || normalize(stored) || normalize(navigatorLang) || FALLBACK;
}

export function direction(code) {
  return byCode.get(normalize(code) || FALLBACK).dir;
}

export function localeName(code) {
  return byCode.get(normalize(code) || FALLBACK).name;
}

export function scriptOf(code) {
  return byCode.get(normalize(code) || FALLBACK).script;
}

const FONT_STACKS = {
  latin: 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif',
  cyrillic: 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif',
  han: '"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei",system-ui,sans-serif',
  devanagari: '"Kohinoor Devanagari","Noto Sans Devanagari","Nirmala UI",system-ui,sans-serif',
  bengali: '"Bangla Sangam MN","Noto Sans Bengali","Nirmala UI",system-ui,sans-serif',
  thai: '"Thonburi","Noto Sans Thai","Leelawadee UI",system-ui,sans-serif',
  arabic: '"Geeza Pro","Noto Naskh Arabic","Segoe UI","Tahoma",system-ui,sans-serif'
};

export function fontStack(code) {
  return FONT_STACKS[scriptOf(code)] || FONT_STACKS.latin;
}

function fill(template, params) {
  return template.replace(/\{(\w+)\}/g, (whole, name) => {
    if (!params || !Object.prototype.hasOwnProperty.call(params, name)) return whole;
    return String(params[name]);
  });
}

// Missing keys return the English sentence (never the key, never an empty string).
export function translate(code, key, params) {
  const locale = normalize(code) || FALLBACK;
  const table = MESSAGES[locale] || MESSAGES[FALLBACK];
  const template = table[key] ?? MESSAGES[FALLBACK][key];
  if (typeof template !== "string") throw Error(`Unknown message key: ${key}`);
  return fill(template, params);
}

export function translator(code) {
  const locale = normalize(code) || FALLBACK;
  return {
    code: locale,
    dir: direction(locale),
    font: fontStack(locale),
    t: (key, params) => translate(locale, key, params)
  };
}

export function keys() {
  return Object.keys(MESSAGES[FALLBACK]);
}

// The in-game patches cannot import from app/ (they run inside the game bundle), so the build
// emits one generated module with exactly the keys those patches use.
export const GAME_KEYS = [
  "nav.contracts", "ui.ready", "ui.locked", "ui.done", "ui.start",
  "contracts.stars", "guide.title", "guide.body", "guide.missing", "guide.none",
  "ad.confirm", "ad.none", "ad.ready", "free.badge",
  "result.next", "result.soon", "result.complete", "result.retry", "result.goal", "result.starGap"
];

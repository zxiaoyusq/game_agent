(() => {
    "use strict";
    const nativeKeys = [
        "PLANT CROP", "SHOP SEEDS", "UPGRADES", "SKINS", "GROWING CROP", "SPEED UP!", "Plant",
        "Are you sure you want to reset your progress?", "Yes", "No", "FULL",
        "Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic",
        "Sugar Cane", "Sorghum", "Cowpea", "Hibiscus", "Okra", "Marigold", "Rice", "Red Onion", "Cotton",
        "Maize", "Brinjal", "Green Chili", "Cabbage", "Pumpkin", "Groundnut", "Sunflower",
        "Sugar cane", "Beet", "Cauliflower", "Corn", "Daisy", "Eggplant", "Lavander", "Lettuce", "Soy"
    ];
    const giftKeys = ["title","close","claim","labelReceived","labelClaimed","available","claimed","received",
        "loading","unavailable","clock","language","total","amount","days"];
    const taskKeys = ["title","harvest","sell","token","tokens","claim","labelGranted","labelClaimed","inProgress",
        "available","granted","claimed","loading","unavailable","clock"];

    // Each section follows the key order above. A new language must cover every screen and state.
    const packs = {
        zh: {
            name: "简体中文", level: "等级 ", script: "cjk",
            native: "播种|种子商店|升级|外观|作物生长|加速|播种|确定要重置进度吗？|是|否|已满|普通|罕见|稀有|史诗|传说|神话|甘蔗|高粱|豇豆|朱槿|秋葵|万寿菊|水稻|红洋葱|棉花|玉米|茄子|青辣椒|卷心菜|南瓜|花生|向日葵|甘蔗|甜菜|花椰菜|玉米|雏菊|茄子|薰衣草|生菜|大豆",
            gift: "每日礼物|关闭|领取礼物|已领取|今日已领|今天的礼物可以领取了。|你已经领取了今天的礼物。|每日礼物领取成功。|正在查看礼物…|暂时无法读取礼物记录。|请检查设备日期后再领取。|语言|礼物印章|今日礼物|连续天数",
            task: "农场任务|收割作物|卖出一车|代币 +{reward}|农场代币|领取代币|已领取奖励|今日已领|任务还未完成。|任务完成，可以领取奖励。|奖励领取成功。|你已经领取了今天的任务奖励。|正在查看今日任务…|暂时无法读取任务记录。|请检查设备日期后继续。",
            ad: "奖励视频|正在加载视频…|暂时无法播放视频。|当前处于离线状态。联网后可领取视频奖励。|视频未播完就已关闭。|当前没有可用视频。|视频超时，请重试。|视频播放失败。|知道了"
        },
        es: {
            name: "Español", level: "Niv. ",
            native: "Sembrar|Semillas|Mejoras|Aspectos|En crecimiento|Acelerar|Sembrar|¿Reiniciar tu progreso?|Sí|No|LLENO|Común|Poco común|Raro|Épico|Legendario|Mítico|Caña de azúcar|Sorgo|Frijol de ojo negro|Hibisco|Quimbombó|Cempasúchil|Arroz|Cebolla morada|Algodón|Maíz|Berenjena|Chile verde|Repollo|Calabaza|Cacahuate|Girasol|Caña de azúcar|Remolacha|Coliflor|Maíz|Margarita|Berenjena|Lavanda|Lechuga|Soja",
            gift: "Regalo diario|Cerrar|Recoger regalo|Recibido|Ya recogido|Tu regalo diario está listo.|Ya recogiste el regalo de hoy.|Regalo diario recogido.|Consultando tu regalo…|No se puede acceder al registro de regalos.|Revisa la fecha de tu dispositivo para recoger el próximo regalo.|Idioma|Sellos de regalo|Regalo de hoy|Días seguidos",
            task: "Tareas de la granja|Cosechar|Vender una carga|Fichas +{reward}|Fichas de granja|Recoger ficha|Premio recibido|Ya recogido hoy|La tarea sigue pendiente.|Tarea completada. Recoge tu premio.|Premio recogido.|Ya recogiste el premio de hoy.|Consultando la tarea de hoy…|No se puede acceder al registro de tareas.|Revisa la fecha del dispositivo para continuar.",
            ad: "Video con premio|Cargando video…|El video no está disponible por ahora.|Estás sin conexión. Conéctate para ver videos con premio.|El video se cerró antes de terminar.|No hay videos disponibles por ahora.|Se agotó el tiempo. Puedes volver a intentarlo.|No se pudo reproducir el video.|Entendido"
        },
        pt: {
            name: "Português", level: "Nv. ",
            native: "Plantar|Sementes|Melhorias|Visuais|Em crescimento|Acelerar|Plantar|Redefinir seu progresso?|Sim|Não|CHEIO|Comum|Incomum|Raro|Épico|Lendário|Mítico|Cana-de-açúcar|Sorgo|Feijão-fradinho|Hibisco|Quiabo|Cravo-de-defunto|Arroz|Cebola-roxa|Algodão|Milho|Berinjela|Pimenta-verde|Repolho|Abóbora|Amendoim|Girassol|Cana-de-açúcar|Beterraba|Couve-flor|Milho|Margarida|Berinjela|Lavanda|Alface|Soja",
            gift: "Presente diário|Fechar|Resgatar presente|Recebido|Já resgatado|Seu presente diário está pronto.|Você já resgatou o presente de hoje.|Presente diário resgatado.|Consultando seu presente…|O registro de presentes está indisponível.|Confira a data do aparelho para resgatar o próximo presente.|Idioma|Selos de presente|Presente de hoje|Dias seguidos",
            task: "Tarefas da fazenda|Colher|Vender uma carga|Fichas +{reward}|Fichas da fazenda|Resgatar ficha|Prêmio recebido|Já resgatado hoje|A tarefa ainda está pendente.|Tarefa concluída. Resgate seu prêmio.|Prêmio resgatado.|Você já resgatou o prêmio de hoje.|Consultando a tarefa de hoje…|O registro de tarefas está indisponível.|Confira a data do aparelho para continuar.",
            ad: "Vídeo com prêmio|Carregando vídeo…|O vídeo está indisponível no momento.|Você está offline. Conecte-se para ver vídeos com prêmio.|O vídeo foi fechado antes de terminar.|Nenhum vídeo disponível no momento.|O tempo acabou. Tente novamente.|Não foi possível reproduzir o vídeo.|Entendi"
        },
        ru: {
            name: "Русский", level: "Ур. ", script: "cyrillic",
            native: "Посев|Магазин семян|Улучшения|Облики|Растёт|Ускорить|Посеять|Сбросить прогресс?|Да|Нет|ПОЛНЫЙ|Обычный|Необычный|Редкий|Эпический|Легендарный|Мифический|Сахарный тростник|Сорго|Вигна|Гибискус|Бамия|Бархатцы|Рис|Красный лук|Хлопок|Кукуруза|Баклажан|Зелёный перец|Капуста|Тыква|Арахис|Подсолнечник|Сахарный тростник|Свёкла|Цветная капуста|Кукуруза|Маргаритка|Баклажан|Лаванда|Салат|Соя",
            gift: "Подарок дня|Закрыть|Забрать подарок|Получено|Уже получено|Ваш ежедневный подарок готов.|Вы уже забрали сегодняшний подарок.|Подарок дня получен.|Проверяем подарок…|Запись о подарках недоступна.|Проверьте дату устройства, чтобы забрать следующий подарок.|Язык|Марки подарков|Подарок сегодня|Дней подряд",
            task: "Задания фермы|Собрать урожай|Продать груз|Жетоны +{reward}|Жетоны фермы|Забрать жетон|Награда получена|Сегодня получено|Задание ещё не выполнено.|Задание выполнено. Заберите награду.|Награда получена.|Вы уже забрали награду за сегодня.|Проверяем задание на сегодня…|Запись о заданиях недоступна.|Проверьте дату устройства, чтобы продолжить.",
            ad: "Видео с наградой|Загрузка видео…|Видео сейчас недоступно.|Нет подключения. Подключитесь к сети, чтобы посмотреть видео.|Видео закрыто до окончания.|Сейчас нет доступных видео.|Время ожидания истекло. Попробуйте снова.|Не удалось воспроизвести видео.|Понятно"
        },
        ar: {
            name: "العربية", level: "مستوى ", script: "arabic", direction: "rtl",
            native: "زراعة|متجر البذور|ترقيات|المظاهر|نمو المحصول|تسريع|ازرع|هل تريد إعادة ضبط تقدمك؟|نعم|لا|ممتلئ|شائع|غير شائع|نادر|ملحمي|أسطوري|خرافي|قصب السكر|ذرة رفيعة|لوبيا|كركديه|بامية|قطيفة|أرز|بصل أحمر|قطن|ذرة|باذنجان|فلفل أخضر حار|ملفوف|يقطين|فول سوداني|دوار الشمس|قصب السكر|شمندر|قرنبيط|ذرة|أقحوان|باذنجان|خزامى|خس|فول الصويا",
            gift: "هدية يومية|إغلاق|استلم الهدية|تم الاستلام|استُلمت اليوم|هديتك اليومية جاهزة.|لقد استلمت هدية اليوم.|تم استلام الهدية اليومية.|جارٍ التحقق من هديتك…|سجل الهدايا غير متاح.|تحقق من تاريخ جهازك لاستلام الهدية التالية.|اللغة|أختام الهدايا|هدية اليوم|أيام متتالية",
            task: "مهام المزرعة|احصد|بع حمولة|رموز +{reward}|رموز المزرعة|استلم الرمز|تم استلام المكافأة|استُلمت اليوم|المهمة لم تكتمل بعد.|اكتملت المهمة. مكافأتك جاهزة.|تم استلام المكافأة.|لقد استلمت مكافأة اليوم.|جارٍ التحقق من مهمة اليوم…|سجل المهام غير متاح.|تحقق من تاريخ جهازك للمتابعة.",
            ad: "فيديو بمكافأة|جارٍ تحميل الفيديو…|الفيديو غير متاح الآن.|أنت غير متصل. اتصل بالإنترنت لمشاهدة فيديو المكافأة.|أُغلق الفيديو قبل أن ينتهي.|لا يوجد فيديو متاح الآن.|انتهت مهلة الفيديو. حاول مجددًا.|تعذر تشغيل الفيديو.|حسنًا"
        },
        id: {
            name: "Bahasa Indonesia", level: "Lv. ",
            native: "Tanam|Toko Benih|Peningkatan|Tampilan|Sedang Tumbuh|Percepat|Tanam|Setel ulang progresmu?|Ya|Tidak|PENUH|Biasa|Tidak umum|Langka|Epik|Legendaris|Mitis|Tebu|Sorgum|Kacang tunggak|Kembang sepatu|Okra|Bunga marigold|Padi|Bawang merah|Kapas|Jagung|Terung|Cabai hijau|Kubis|Labu|Kacang tanah|Bunga matahari|Tebu|Bit|Kembang kol|Jagung|Bunga daisy|Terung|Lavendel|Selada|Kedelai",
            gift: "Hadiah harian|Tutup|Ambil hadiah|Diterima|Sudah diambil|Hadiah harianmu siap.|Hadiah hari ini sudah kamu ambil.|Hadiah harian diterima.|Memeriksa hadiah…|Catatan hadiah tidak tersedia.|Periksa tanggal perangkat untuk mengambil hadiah berikutnya.|Bahasa|Stempel hadiah|Hadiah hari ini|Hari berturut-turut",
            task: "Tugas kebun|Panen|Jual satu muatan|Token +{reward}|Token kebun|Ambil token|Hadiah diterima|Sudah diambil hari ini|Tugas belum selesai.|Tugas selesai. Hadiahmu siap.|Hadiah diterima.|Hadiah tugas hari ini sudah kamu ambil.|Memeriksa tugas hari ini…|Catatan tugas tidak tersedia.|Periksa tanggal perangkat untuk melanjutkan.",
            ad: "Video berhadiah|Memuat video…|Video tidak tersedia saat ini.|Kamu sedang offline. Sambungkan internet untuk menonton video berhadiah.|Video ditutup sebelum selesai.|Belum ada video yang tersedia.|Waktu tunggu habis. Coba lagi.|Video gagal diputar.|Mengerti"
        },
        th: {
            name: "ไทย", level: "เลเวล ", script: "thai",
            native: "ปลูกพืช|ร้านเมล็ด|อัปเกรด|รูปลักษณ์|กำลังเติบโต|เร่งการเติบโต|ปลูก|รีเซ็ตความคืบหน้าหรือไม่?|ใช่|ไม่|เต็ม|ทั่วไป|ไม่ทั่วไป|หายาก|อีปิก|ตำนาน|เทพนิยาย|อ้อย|ข้าวฟ่าง|ถั่วพุ่ม|ชบา|กระเจี๊ยบเขียว|ดาวเรือง|ข้าว|หอมแดง|ฝ้าย|ข้าวโพด|มะเขือยาว|พริกเขียว|กะหล่ำปลี|ฟักทอง|ถั่วลิสง|ทานตะวัน|อ้อย|บีตรูต|กะหล่ำดอก|ข้าวโพด|เดซี่|มะเขือยาว|ลาเวนเดอร์|ผักกาดหอม|ถั่วเหลือง",
            gift: "ของขวัญวันนี้|ปิด|รับของขวัญ|ได้รับแล้ว|รับแล้ววันนี้|ของขวัญรายวันพร้อมแล้ว|คุณรับของขวัญวันนี้แล้ว|ได้รับของขวัญรายวันแล้ว|กำลังตรวจสอบของขวัญ…|ไม่สามารถเปิดบันทึกของขวัญได้|ตรวจสอบวันที่บนอุปกรณ์เพื่อรับของขวัญครั้งถัดไป|ภาษา|ตราของขวัญ|ของขวัญวันนี้|วันติดต่อกัน",
            task: "ภารกิจฟาร์ม|เก็บเกี่ยว|ขายหนึ่งเที่ยว|โทเคน +{reward}|โทเคนฟาร์ม|รับโทเคน|ได้รับรางวัลแล้ว|รับแล้ววันนี้|ภารกิจยังไม่เสร็จ|ภารกิจสำเร็จ รับรางวัลได้เลย|ได้รับรางวัลแล้ว|คุณรับรางวัลของวันนี้แล้ว|กำลังตรวจสอบภารกิจวันนี้…|ไม่สามารถเปิดบันทึกภารกิจได้|ตรวจสอบวันที่บนอุปกรณ์เพื่อดำเนินการต่อ",
            ad: "วิดีโอรับรางวัล|กำลังโหลดวิดีโอ…|ยังไม่สามารถดูวิดีโอได้|คุณออฟไลน์อยู่ เชื่อมต่ออินเทอร์เน็ตเพื่อดูวิดีโอรับรางวัล|วิดีโอถูกปิดก่อนจบ|ตอนนี้ไม่มีวิดีโอให้ดู|หมดเวลารอวิดีโอ ลองใหม่อีกครั้ง|ไม่สามารถเล่นวิดีโอได้|เข้าใจแล้ว"
        },
        tr: {
            name: "Türkçe", level: "Sv. ",
            native: "Ekim|Tohum dükkânı|Yükseltmeler|Görünümler|Büyüyor|Hızlandır|Ek|İlerlemen sıfırlansın mı?|Evet|Hayır|DOLU|Yaygın|Seyrek|Nadir|Destansı|Efsanevi|Mitik|Şeker kamışı|Sorgum|Börülce|Hibiskus|Bamya|Kadife çiçeği|Pirinç|Kırmızı soğan|Pamuk|Mısır|Patlıcan|Yeşil acı biber|Lahana|Bal kabağı|Yer fıstığı|Ayçiçeği|Şeker kamışı|Pancar|Karnabahar|Mısır|Papatya|Patlıcan|Lavanta|Marul|Soya",
            gift: "Günlük hediye|Kapat|Hediyeyi al|Alındı|Bugün alındı|Günlük hediyen hazır.|Bugünkü hediyeni zaten aldın.|Günlük hediye alındı.|Hediye kontrol ediliyor…|Hediye kaydına erişilemiyor.|Sonraki hediyeyi almak için cihazının tarihini kontrol et.|Dil|Hediye pulları|Bugünkü hediye|Üst üste gün",
            task: "Çiftlik görevleri|Hasat et|Bir yük sat|Jeton +{reward}|Çiftlik jetonları|Jetonu al|Ödül alındı|Bugün alındı|Görev henüz bitmedi.|Görev tamamlandı. Ödülün hazır.|Ödül alındı.|Bugünkü görev ödülünü zaten aldın.|Bugünkü görev kontrol ediliyor…|Görev kaydına erişilemiyor.|Devam etmek için cihazının tarihini kontrol et.",
            ad: "Ödüllü video|Video yükleniyor…|Video şu anda kullanılamıyor.|Çevrimdışısın. Ödüllü video izlemek için internete bağlan.|Video tamamlanmadan kapatıldı.|Şu anda kullanılabilir video yok.|Zaman aşımı. Tekrar deneyebilirsin.|Video oynatılamadı.|Anladım"
        }
    };

    const native = Object.fromEntries(nativeKeys.map(key => [key, {}]));
    const gift = {}, task = {}, ad = {}, scripts = {}, levels = {};
    const rtl = [];
    function section(keys, value) {
        const texts = value.split("|");
        if (texts.length !== keys.length || texts.some(text => !text.trim())) {
            throw new Error("Incomplete Harvest language section");
        }
        return Object.fromEntries(keys.map((key, i) => [key, texts[i]]));
    }
    for (const [locale, pack] of Object.entries(packs)) {
        for (const [key, label] of Object.entries(section(nativeKeys, pack.native))) native[key][locale] = label;
        const direction = pack.direction || "ltr";
        gift[locale] = Object.freeze({ name: pack.name, direction, ...section(giftKeys, pack.gift) });
        task[locale] = Object.freeze(section(taskKeys, pack.task));
        ad[locale] = Object.freeze(pack.ad.split("|"));
        if (ad[locale].length !== 9) throw new Error("Incomplete Harvest video language section");
        if (direction === "rtl") rtl.push(locale);
        if (pack.script) scripts[locale] = pack.script;
        levels[locale] = pack.level;
    }
    for (const labels of Object.values(native)) Object.freeze(labels);
    window.HarvestExtraLocales = Object.freeze({
        locales: Object.freeze(Object.keys(packs)),
        rtl: Object.freeze(rtl),
        aliases: Object.freeze({ in: "id" }),
        native: Object.freeze(native),
        gift: Object.freeze(gift),
        task: Object.freeze(task),
        ad: Object.freeze(ad),
        scripts: Object.freeze(scripts),
        levels: Object.freeze(levels)
    });
})();

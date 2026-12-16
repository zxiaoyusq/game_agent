// Nombres de armas (idiomas nuevos), nombres de combos, interruptor del Laboratorio y nombre de los muñecos.
// Orden de las armas = WEAPON_IDS. Si falta algo, sale en inglés.
const WEAPON_IDS = ['rifle', 'smg', 'shotgun', 'sniper', 'pistol', 'revolver', 'knife', 'katana', 'mazo_sismico', 'bate_home_run',
  'francotirador_chincheta', 'gancho_boxeo', 'pistola_gravedad', 'pistola_chicle', 'canon_viento', 'pistola_portales', 'granada_agujero_negro',
  'guante_muelle', 'sarten_rebote', 'minigun_tostadora', 'lanzalasers_prisma', 'escopeta_confeti', 'lanzaglobos', 'pistola_escala',
  'pistola_cabezona', 'pistola_botas_hielo', 'shurikens', 'granada_gas', 'granada_tiempo', 'granada_pegamento', 'espada_grande', 'tridente',
  'hoja_cinetica', 'rayo_hielo', 'bazuca_bolos', 'mina_trampolin', 'pato_kamikaze'];
const WEAPONS = {
  pt: ['Fuzil de assalto', 'Submetralhadora', 'Espingarda', 'Sniper', 'Pistola', 'Revólver', 'Faca', 'Katana', 'Martelo Sísmico', 'Taco Home Run',
    'Sniper de Tachinha', 'Gancho de Boxe', 'Arma de Gravidade', 'Arma de Chiclete', 'Canhão de Vento', 'Arma de Portais', 'Granada Buraco Negro',
    'Luva de Mola', 'Frigideira Ricochete', 'Minigun Torradeira', 'Lança-Lasers Prisma', 'Espingarda de Confete', 'Lança-Balões', 'Arma de Escala',
    'Arma Cabeçuda', 'Arma Botas de Gelo', 'Shurikens', 'Granada de Gás Tóxico', 'Granada do Tempo', 'Granada de Cola', 'Espadão', 'Tridente',
    'Lâmina Cinética', 'Raio de Gelo', 'Bazuca de Boliche', 'Mina Trampolim', 'Pato Kamikaze'],
  fr: ['Fusil d’assaut', 'Mitraillette', 'Fusil à pompe', 'Sniper', 'Pistolet', 'Revolver', 'Couteau', 'Katana', 'Marteau Sismique', 'Batte Home Run',
    'Sniper Punaise', 'Crochet de Boxe', 'Pistolet à Gravité', 'Pistolet à Chewing-gum', 'Canon à Vent', 'Pistolet à Portails', 'Grenade Trou Noir',
    'Gant à Ressort', 'Poêle Rebond', 'Minigun Grille-pain', 'Lance-Lasers Prisme', 'Fusil à Confettis', 'Lance-Ballons', 'Pistolet d’Échelle',
    'Pistolet Grosse Tête', 'Pistolet Bottes de Glace', 'Shurikens', 'Grenade à Gaz Toxique', 'Grenade du Temps', 'Grenade à Colle', 'Grande Épée', 'Trident',
    'Lame Cinétique', 'Rayon de Glace', 'Bazooka à Bowling', 'Mine Trampoline', 'Canard Kamikaze'],
  de: ['Sturmgewehr', 'MP', 'Schrotflinte', 'Scharfschützengewehr', 'Pistole', 'Revolver', 'Messer', 'Katana', 'Seismischer Hammer', 'Home-Run-Schläger',
    'Reißzwecken-Sniper', 'Boxhaken', 'Gravitationswaffe', 'Kaugummi-Pistole', 'Windkanone', 'Portalwaffe', 'Schwarzes-Loch-Granate',
    'Federhandschuh', 'Abprall-Pfanne', 'Toaster-Minigun', 'Prisma-Laserwerfer', 'Konfetti-Flinte', 'Ballonwerfer', 'Skalierungswaffe',
    'Großkopf-Pistole', 'Eisstiefel-Pistole', 'Shuriken', 'Giftgas-Granate', 'Zeitgranate', 'Klebegranate', 'Großschwert', 'Dreizack',
    'Kinetische Klinge', 'Eisstrahl', 'Bowling-Bazooka', 'Trampolinmine', 'Kamikaze-Ente'],
  it: ['Fucile d’assalto', 'Mitraglietta', 'Fucile a pompa', 'Cecchino', 'Pistola', 'Revolver', 'Coltello', 'Katana', 'Martello Sismico', 'Mazza Home Run',
    'Cecchino Puntina', 'Gancio da Boxe', 'Pistola a Gravità', 'Pistola a Gomma', 'Cannone a Vento', 'Pistola dei Portali', 'Granata Buco Nero',
    'Guanto a Molla', 'Padella Rimbalzo', 'Minigun Tostapane', 'Lanciaraggi Prisma', 'Fucile Coriandoli', 'Lanciapalloncini', 'Pistola di Scala',
    'Pistola Testone', 'Pistola Stivali di Ghiaccio', 'Shuriken', 'Granata a Gas Tossico', 'Granata del Tempo', 'Granata Colla', 'Spadone', 'Tridente',
    'Lama Cinetica', 'Raggio di Ghiaccio', 'Bazooka da Bowling', 'Mina Trampolino', 'Papera Kamikaze'],
  ru: ['Штурмовая винтовка', 'Пистолет-пулемёт', 'Дробовик', 'Снайперка', 'Пистолет', 'Револьвер', 'Нож', 'Катана', 'Сейсмический молот', 'Бита хоум-ран',
    'Снайперка-кнопка', 'Боксёрский крюк', 'Гравипушка', 'Жвачкомёт', 'Ветряная пушка', 'Портальная пушка', 'Граната «Чёрная дыра»',
    'Пружинная перчатка', 'Сковорода-отскок', 'Миниган-тостер', 'Призменный лазер', 'Конфетти-дробовик', 'Шаромёт', 'Масштабная пушка',
    'Головастик-пушка', 'Пушка ледяных ботинок', 'Сюрикены', 'Газовая граната', 'Граната времени', 'Клеевая граната', 'Большой меч', 'Трезубец',
    'Кинетический клинок', 'Ледяной луч', 'Боулинг-базука', 'Мина-батут', 'Утка-камикадзе'],
  tr: ['Taarruz tüfeği', 'Hafif makineli', 'Pompalı', 'Keskin nişancı', 'Tabanca', 'Revolver', 'Bıçak', 'Katana', 'Sismik Çekiç', 'Home Run Sopası',
    'Raptiye Tüfeği', 'Boks Kancası', 'Yerçekimi Silahı', 'Sakız Tabancası', 'Rüzgar Topu', 'Portal Silahı', 'Kara Delik Bombası',
    'Yaylı Eldiven', 'Seken Tava', 'Tost Makinesi Minigun', 'Prizma Lazer', 'Konfeti Pompalı', 'Balon Atar', 'Ölçek Silahı',
    'Koca Kafa Tabancası', 'Buz Botu Tabancası', 'Şurikenler', 'Zehirli Gaz Bombası', 'Zaman Bombası', 'Yapışkan Bomba', 'Büyük Kılıç', 'Üç Dişli Mızrak',
    'Kinetik Bıçak', 'Buz Işını', 'Bovling Bazukası', 'Trambolin Mayını', 'Kamikaze Ördek'],
  pl: ['Karabin szturmowy', 'Pistolet maszynowy', 'Strzelba', 'Snajperka', 'Pistolet', 'Rewolwer', 'Nóż', 'Katana', 'Młot Sejsmiczny', 'Kij Home Run',
    'Snajperka Pinezkowa', 'Hak Bokserski', 'Pistolet Grawitacyjny', 'Pistolet na Gumę', 'Działo Wiatrowe', 'Pistolet Portalowy', 'Granat Czarna Dziura',
    'Rękawica na Sprężynie', 'Patelnia Odbijacz', 'Minigun Toster', 'Laser Pryzmat', 'Strzelba Konfetti', 'Wyrzutnia Balonów', 'Pistolet Skali',
    'Pistolet Wielkogłowy', 'Pistolet Lodowe Buty', 'Shurikeny', 'Granat z Gazem', 'Granat Czasu', 'Granat Klejowy', 'Wielki Miecz', 'Trójząb',
    'Ostrze Kinetyczne', 'Promień Lodu', 'Bazooka Kręglarska', 'Mina Trampolina', 'Kaczka Kamikaze'],
  ja: ['アサルトライフル', 'サブマシンガン', 'ショットガン', 'スナイパー', 'ピストル', 'リボルバー', 'ナイフ', '刀', '地震ハンマー', 'ホームランバット',
    '画びょうスナイパー', 'ボクシングフック', '重力ガン', 'ガムガン', '風キャノン', 'ポータルガン', 'ブラックホール手榴弾',
    'バネグローブ', '跳ね返しフライパン', 'トースターミニガン', 'プリズムレーザー', '紙吹雪ショットガン', '風船ランチャー', 'スケールガン',
    'デカ頭ガン', '氷ブーツガン', '手裏剣', '毒ガス手榴弾', '時間手榴弾', 'ネバネバ手榴弾', '大剣', 'トライデント',
    'キネティックブレード', '氷結ビーム', 'ボウリングバズーカ', 'トランポリン地雷', 'カミカゼアヒル'],
};
// Combos con nombre, interruptor del Laboratorio y nombre de los muñecos
const KEYS = ['combo.sky_snipe', 'combo.return_to_sender', 'combo.meteorito', 'combo.bomba_andante', 'combo.golf_helado', 'combo.pulga_voladora', 'combo.strike',
  'lab.dmgOn', 'lab.dmgOff', 'lab.hintOn', 'lab.hintOff', 'dummy.name', 'rar.0', 'rar.1', 'rar.2', 'rar.3', 'ars.equipNow', 'hub.here', 'menu.controls'];
const OTHER = {
  es: ['SKY SNIPE', 'DEVUÉLVEMELO', 'METEORITO', 'BOMBA ANDANTE', 'GOLF HELADO', 'PULGA VOLADORA', 'STRIKE', 'DAÑO: SÍ', 'DAÑO: NO', 'Quitar daño a los muñecos', 'Dar daño a los muñecos', 'Maniquí', 'COMÚN', 'RARA', 'ÉPICA', 'LEGENDARIA', '¡EQUIPADA!', 'AQUÍ', 'CONTROLES'],
  en: ['SKY SNIPE', 'RETURN TO SENDER', 'METEOR', 'WALKING BOMB', 'ICE GOLF', 'FLYING FLEA', 'STRIKE', 'DAMAGE: ON', 'DAMAGE: OFF', 'Turn off dummy damage', 'Turn on dummy damage', 'Dummy', 'COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'EQUIPPED!', 'HERE', 'CONTROLS'],
  pt: ['TIRO NO CÉU', 'DEVOLVIDO AO REMETENTE', 'METEORO', 'BOMBA AMBULANTE', 'GOLFE GELADO', 'PULGA VOADORA', 'STRIKE', 'DANO: SIM', 'DANO: NÃO', 'Desligar dano nos bonecos', 'Ligar dano nos bonecos', 'Boneco', 'COMUM', 'RARA', 'ÉPICA', 'LENDÁRIA', 'EQUIPADA!', 'AQUI', 'CONTROLES'],
  fr: ['TIR CÉLESTE', 'RETOUR À L’ENVOYEUR', 'MÉTÉORE', 'BOMBE AMBULANTE', 'GOLF GELÉ', 'PUCE VOLANTE', 'STRIKE', 'DÉGÂTS : OUI', 'DÉGÂTS : NON', 'Désactiver les dégâts', 'Activer les dégâts', 'Mannequin', 'COMMUNE', 'RARE', 'ÉPIQUE', 'LÉGENDAIRE', 'ÉQUIPÉE !', 'ICI', 'COMMANDES'],
  de: ['HIMMELSSCHUSS', 'ZURÜCK AN ABSENDER', 'METEOR', 'WANDELNDE BOMBE', 'EIS-GOLF', 'FLIEGENDER FLOH', 'STRIKE', 'SCHADEN: AN', 'SCHADEN: AUS', 'Puppenschaden aus', 'Puppenschaden an', 'Puppe', 'GEWÖHNLICH', 'SELTEN', 'EPISCH', 'LEGENDÄR', 'AUSGERÜSTET!', 'HIER', 'STEUERUNG'],
  it: ['COLPO IN CIELO', 'RISPEDITO AL MITTENTE', 'METEORA', 'BOMBA AMBULANTE', 'GOLF GHIACCIATO', 'PULCE VOLANTE', 'STRIKE', 'DANNO: SÌ', 'DANNO: NO', 'Togli danno ai manichini', 'Dai danno ai manichini', 'Manichino', 'COMUNE', 'RARA', 'EPICA', 'LEGGENDARIA', 'EQUIPAGGIATA!', 'QUI', 'COMANDI'],
  ru: ['ВЫСТРЕЛ В НЕБЕ', 'ВЕРНУТЬ ОТПРАВИТЕЛЮ', 'МЕТЕОРИТ', 'ХОДЯЧАЯ БОМБА', 'ЛЕДЯНОЙ ГОЛЬФ', 'ЛЕТАЮЩАЯ БЛОХА', 'СТРАЙК', 'УРОН: ВКЛ', 'УРОН: ВЫКЛ', 'Выключить урон манекенам', 'Включить урон манекенам', 'Манекен', 'ОБЫЧНОЕ', 'РЕДКОЕ', 'ЭПИЧЕСКОЕ', 'ЛЕГЕНДАРНОЕ', 'ЭКИПИРОВАНО!', 'ЗДЕСЬ', 'УПРАВЛЕНИЕ'],
  tr: ['GÖKTE VURUŞ', 'GÖNDERENE İADE', 'METEOR', 'YÜRÜYEN BOMBA', 'BUZ GOLFÜ', 'UÇAN PİRE', 'STRIKE', 'HASAR: AÇIK', 'HASAR: KAPALI', 'Mankenlere hasarı kapat', 'Mankenlere hasarı aç', 'Manken', 'SIRADAN', 'NADİR', 'EPİK', 'EFSANEVİ', 'KUŞANILDI!', 'BURADA', 'KONTROLLER'],
  pl: ['STRZAŁ W NIEBO', 'ZWROT DO NADAWCY', 'METEOR', 'CHODZĄCA BOMBA', 'LODOWY GOLF', 'LATAJĄCA PCHŁA', 'STRIKE', 'OBRAŻENIA: TAK', 'OBRAŻENIA: NIE', 'Wyłącz obrażenia manekinów', 'Włącz obrażenia manekinów', 'Manekin', 'ZWYKŁA', 'RZADKA', 'EPICKA', 'LEGENDARNA', 'WYPOSAŻONO!', 'TUTAJ', 'STEROWANIE'],
  ja: ['スカイスナイプ', '倍返し', 'メテオ', '歩く爆弾', 'アイスゴルフ', '空飛ぶノミ', 'ストライク', 'ダメージ: ON', 'ダメージ: OFF', '人形のダメージをオフ', '人形のダメージをオン', '人形', 'コモン', 'レア', 'エピック', 'レジェンド', '装備した！', 'ここ', '操作'],
};
export const EXTRA_STRINGS = {};
for (const [lang, list] of Object.entries(WEAPONS)) {
  if (list.length !== WEAPON_IDS.length) { console.warn(`[i18n] armas ${lang}: ${list.length}/${WEAPON_IDS.length}`); continue; }
  EXTRA_STRINGS[lang] = Object.fromEntries(WEAPON_IDS.map((id, i) => ['weapon.' + id, list[i]]));
}
for (const [lang, list] of Object.entries(OTHER)) {
  if (list.length !== KEYS.length) { console.warn(`[i18n] otros ${lang}: ${list.length}/${KEYS.length}`); continue; }
  EXTRA_STRINGS[lang] = { ...(EXTRA_STRINGS[lang] ?? {}), ...Object.fromEntries(KEYS.map((k, i) => [k, list[i]])) };
}

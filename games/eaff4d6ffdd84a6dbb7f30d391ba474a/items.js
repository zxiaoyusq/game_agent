// Item names: every slot has two kinds (a, b) and a name for each of the 12 rarities, EN + UK.
// Art: art/gen/it_<slot>_<a|b>_<tier>.png (prompts in ITEM_PROMPTS.md); until it exists the slot's base icon is shown.
(function () {
  const D = window.DATA;
  const N = (en, uk) => ({ en: en.split('|'), uk: uk.split('|') });
  D.ITEMS = {
    cannon: [
      N('Splintered Popgun|Rust-Eaten Culverin|Iron Long Nine|Silverbore Culverin|Golden Broadside|Bonefire Gun|Coral Thunder|Wyrmfire Cannon|Thunderclap Cannon|King\'s Long Gun|Pearlshot Cannon|Starfall Cannon',
        'Тріснута пукалка|Проіржавілий кулеврин|Залізна «Дев\'ятка»|Срібний кулеврин|Золотий бортовий залп|Кістяна гармата|Кораловий грім|Драконяча гармата|Громова гармата|Королівська гармата|Перлова гармата|Гармата Зорепаду'),
      N('Leaky Mortar|Flaky Carronade|Iron Smasher|Silver Carronade|Gilded Mortar|Hexed Mortar|Kraken\'s Belch|Phoenix Mortar|Squall Mortar|Crown Carronade|Moonpearl Mortar|Comet Mortar',
        'Дірява мортира|Облуплена каронада|Залізний трощитель|Срібна каронада|Позолочена мортира|Проклята мортира|Відрижка кракена|Фенікс-мортира|Шквальна мортира|Коронна каронада|Місячна мортира|Кометна мортира')],
    sails: [
      N('Ragged Sheet|Patched Canvas|Sturdy Square Sails|Silver Wind Sails|Golden Galleon Sails|Shroud of the Damned|Tidecaller Sails|Dragonwing Sails|Gale-Rider Sails|Royal Standard Sails|Pearlwhite Sails|Milky Way Sails',
        'Лахміття|Латане полотно|Міцні прямі вітрила|Срібні вітрила|Золоті вітрила галеона|Саван проклятих|Вітрила Прибою|Драконячі крила|Вітрила Шторму|Королівські вітрила|Перлові вітрила|Вітрила Чумацького Шляху'),
      N('Torn Rag Sail|Mended Lateen|Iron-Rigged Lateen|Silver Fin Sail|Golden Swallow Sail|Ghostwing Sail|Manta Ray Sail|Fairy Silk Sail|Lightning Fin|Admiral\'s Lateen|Seashell Sail|Aurora Sail',
        'Подертий клапоть|Зашите косе вітрило|Косе вітрило із залізом|Срібний плавець|Золота ластівка|Примарне крило|Вітрило-скат|Вітрило з феєвого шовку|Блискавичний плавець|Адміральське вітрило|Вітрило-мушля|Вітрило Сяйва')],
    hull: [
      N('Leaky Tub|Creaky Hull|Oak Galleon Hull|Silver-Keeled Hull|Golden Galleon|Bone Ship Hull|Coral-Grown Hull|Leviathan Hull|Stormbreaker|Flagship Hull|Pearl Hull|Celestial Ark',
        'Дірява балія|Скрипучий корпус|Дубовий корпус галеона|Корпус зі срібним кілем|Золотий галеон|Кістяний корпус|Корпус із коралів|Корпус Левіафана|Штормолам|Корпус флагмана|Перловий корпус|Небесний ковчег'),
      N('Raft of Planks|Patched Sloop|Iron-Ram Sloop|Silver Cutter|Gilded Brigantine|Wraith Sloop|Narwhal Hull|Serpent Hull|Thunder Ram|Royal Frigate Hull|Nautilus Hull|Comet Prow',
        'Пліт із дощок|Латаний шлюп|Шлюп із залізним тараном|Срібний катер|Позолочена бригантина|Шлюп-примара|Корпус-нарвал|Зміїний корпус|Громовий таран|Корпус королівського фрегата|Корпус-наутилус|Кометний ніс')],
    plating: [
      N('Cracked Planks|Rusty Patchwork|Iron Plate|Silver Bulwark|Golden Aegis|Skull Plate|Barnacle Armour|Dragonscale Plate|Stormsteel Plate|Royal Bulwark|Nacre Plate|Starforged Aegis',
        'Тріснуті дошки|Іржава латка|Залізна плита|Срібний бастіон|Золота егіда|Плита черепів|Броня з мушель|Плита з драконячої луски|Плита штормової сталі|Королівський бастіон|Перламутрова плита|Егіда із зоряної криці'),
      N('Barrel Lids|Flaky Scales|Riveted Scales|Silver Scale Mail|Golden Scale Mail|Hexed Scales|Abyss Shell Mail|Wyrm Scales|Thunder Scales|Crown Scale Mail|Pearl Scales|Constellation Scales',
        'Кришки від бочок|Облуплена луска|Клепана луска|Срібна лускова броня|Золота лускова броня|Проклята луска|Броня з глибинних мушель|Луска змія|Громова луска|Коронна луска|Перлова луска|Луска сузір\'їв')],
    figurehead: [
      N('Chipped Mermaid|Faded Mermaid|Oak Mermaid|Silver Siren|Golden Mermaid Queen|Banshee Figurehead|Coral Siren|Enchanted Siren|Storm Valkyrie|Queen of the Fleet|Pearl Maiden|Star Maiden',
        'Щерблена русалка|Вицвіла русалка|Дубова русалка|Срібна сирена|Золота королева русалок|Носова банші|Коралова сирена|Зачарована сирена|Штормова валькірія|Королева флоту|Перлова діва|Зоряна діва'),
      N('Cracked Seahorse|Mouldy Sea Serpent|Carved Sea Serpent|Silver Sea Dragon|Golden Dragon|Skull Serpent|Abyssal Eel|Mythic Hydra|Thunder Drake|Royal Lion|Pearl Swan|Celestial Phoenix',
        'Тріснутий морський коник|Пліснявий змій|Різьблений морський змій|Срібний морський дракон|Золотий дракон|Черепний змій|Глибинний вугор|Міфічна гідра|Громовий дракон|Королівський лев|Перловий лебідь|Небесний фенікс')],
    anchor: [
      N('Bent Anchor|Rusty Anchor|Iron Anchor|Silver Anchor|Golden Anchor|Anchor of Chains|Coral Anchor|Dragon-Tooth Anchor|Thunder Anchor|Admiralty Anchor|Pearl Anchor|Moon Anchor',
        'Погнутий якір|Іржавий якір|Залізний якір|Срібний якір|Золотий якір|Якір кайданів|Кораловий якір|Якір з ікла дракона|Громовий якір|Адміралтейський якір|Перловий якір|Місячний якір'),
      N('Bent Fishhook|Rusty Grapnel|Iron Grapnel|Silver Grapnel|Golden Claw|Bone Claw|Kraken Claw|Griffin Claw|Lightning Hook|Royal Grapnel|Pearl Claw|Star Hook',
        'Погнутий гачок|Іржава кішка|Залізна кішка|Срібна кішка|Золотий кіготь|Кістяний кіготь|Кіготь кракена|Кіготь грифона|Блискавичний гак|Королівська кішка|Перловий кіготь|Зоряний гак')],
    spyglass: [
      N('Cracked Spyglass|Dented Spyglass|Brass Spyglass|Silver Spyglass|Golden Spyglass|Evil Eye Glass|Deep-Sea Glass|Seer\'s Spyglass|Storm Watcher|Admiral\'s Spyglass|Pearl Lens|Stargazer',
        'Тріснута труба|Пом\'ята труба|Латунна труба|Срібна труба|Золота труба|Труба лихого ока|Глибоководна труба|Труба провидця|Вартовий шторму|Адміральська труба|Перлова лінза|Зоречет'),
      N('Broken Sextant|Tarnished Sextant|Brass Sextant|Silver Sextant|Golden Sextant|Sextant of the Lost|Tide Sextant|Arcane Sextant|Thunder Sextant|Royal Sextant|Pearl Sextant|Star Sextant',
        'Зламаний секстант|Потьмянілий секстант|Латунний секстант|Срібний секстант|Золотий секстант|Секстант загублених|Секстант припливів|Магічний секстант|Громовий секстант|Королівський секстант|Перловий секстант|Зоряний секстант')],
    flag: [
      N('Holey Rag|Faded Jolly Roger|Jolly Roger|Silver Jolly Roger|Golden Jolly Roger|Black Death Flag|Abyss Banner|Dragon Banner|Storm Banner|Royal Ensign|Pearl Banner|Banner of Stars',
        'Дірява ганчірка|Вицвілий Веселий Роджер|Веселий Роджер|Срібний Роджер|Золотий Роджер|Прапор Чорної смерті|Стяг безодні|Драконячий стяг|Штормовий стяг|Королівський прапор|Перловий стяг|Зоряний стяг'),
      N('Tattered Pennant|Patched Pennant|Crossed-Sabre Pennant|Silver Pennant|Golden Pennant|Bleeding Pennant|Kelp Pennant|Phoenix Pennant|Lightning Pennant|Crown Pennant|Seafoam Pennant|Comet Tail Pennant',
        'Пошарпаний вимпел|Латаний вимпел|Вимпел зі шаблями|Срібний вимпел|Золотий вимпел|Кривавий вимпел|Вимпел із водоростей|Вимпел фенікса|Блискавичний вимпел|Коронний вимпел|Вимпел морської піни|Вимпел-хвіст комети')],
    helm: [
      N('Wobbly Wheel|Creaky Wheel|Oak Wheel|Silver Wheel|Golden Wheel|Bone Wheel|Coral Wheel|Wheel of Fate|Storm Wheel|Admiral\'s Wheel|Pearl Wheel|Wheel of the Zodiac',
        'Хиткий штурвал|Скрипучий штурвал|Дубовий штурвал|Срібний штурвал|Золотий штурвал|Кістяний штурвал|Кораловий штурвал|Колесо долі|Штормовий штурвал|Адміральський штурвал|Перловий штурвал|Штурвал зодіаку'),
      N('Snapped Tiller|Mossy Tiller|Iron-Shod Tiller|Silver Tiller|Golden Tiller|Bone Tiller|Coral Tiller|Serpent Tiller|Thunder Tiller|Sceptre Tiller|Pearl Tiller|Sunray Tiller',
        'Зламаний румпель|Замшілий румпель|Окутий румпель|Срібний румпель|Золотий румпель|Кістяний румпель|Кораловий румпель|Зміїний румпель|Громовий румпель|Румпель-скіпетр|Перловий румпель|Румпель сонячного променя')],
    compass: [
      N('Lost Compass|Foggy Compass|Brass Compass|Silver Compass|Golden Compass|Compass of the Damned|Tidal Compass|Wishing Compass|Storm Compass|Royal Compass|Pearl Compass|North Star Compass',
        'Компас-блукач|Запітнілий компас|Латунний компас|Срібний компас|Золотий компас|Компас проклятих|Компас припливів|Компас бажань|Штормовий компас|Королівський компас|Перловий компас|Компас Полярної зорі'),
      N('Bent Astrolabe|Green-Rot Astrolabe|Brass Astrolabe|Silver Astrolabe|Golden Astrolabe|Hexed Astrolabe|Abyss Astrolabe|Astrolabe of Ages|Storm Astrolabe|Royal Astrolabe|Moonpearl Astrolabe|Astrolabe of Heavens',
        'Погнута астролябія|Зацвіла астролябія|Латунна астролябія|Срібна астролябія|Золота астролябія|Проклята астролябія|Астролябія безодні|Астролябія віків|Штормова астролябія|Королівська астролябія|Місячна астролябія|Астролябія небес')],
    keg: [
      N('Damp Keg|Leaky Keg|Powder Keg|Silver-Hooped Keg|Golden Keg|Keg of Doom|Pufferfish Keg|Dragonbreath Keg|Thunder Keg|Royal Arsenal Keg|Pearl Keg|Supernova Keg',
        'Відсирілий бочонок|Протічний бочонок|Пороховий бочонок|Бочонок зі срібними обручами|Золотий бочонок|Бочонок загибелі|Бочонок-їжак|Бочонок драконячого подиху|Громовий бочонок|Бочонок королівського арсеналу|Перловий бочонок|Бочонок наднової'),
      N('Box of Duds|Rusty Bomb Crate|Bomb Crate|Silver Bombs|Golden Bombs|Skull Bombs|Sea-Urchin Bombs|Fairy Fire Bombs|Thunder Bombs|Royal Fireworks|Pearl Bombs|Meteor Bombs',
        'Ящик пустушок|Іржавий ящик бомб|Ящик бомб|Срібні бомби|Золоті бомби|Бомби-черепи|Бомби-морські їжаки|Бомби феєвого вогню|Громові бомби|Королівський феєрверк|Перлові бомби|Метеоритні бомби')],
    lantern: [
      N('Smoky Lantern|Dim Lantern|Ship Lantern|Silver Lantern|Golden Lantern|Ghostlight Lantern|Anglerfish Lantern|Wisp Lantern|Storm Lantern|Royal Lantern|Pearl Lantern|Starlight Lantern',
        'Кіптявий ліхтар|Тьмяний ліхтар|Корабельний ліхтар|Срібний ліхтар|Золотий ліхтар|Ліхтар примар|Ліхтар вудильника|Ліхтар блукаючого вогника|Штормовий ліхтар|Королівський ліхтар|Перловий ліхтар|Ліхтар зоряного світла'),
      N('Cracked Oil Lamp|Sooty Oil Lamp|Brass Oil Lamp|Silver Oil Lamp|Golden Oil Lamp|Skull Lamp|Jellyfish Lamp|Genie Lamp|Lightning Jar|Royal Chandelier|Pearl Lamp|Sun Lamp',
        'Тріснута олійна лампа|Закопчена лампа|Латунна лампа|Срібна лампа|Золота лампа|Лампа-череп|Лампа-медуза|Лампа джина|Банка з блискавкою|Королівська люстра|Перлова лампа|Сонячна лампа')],
  };
  D.itemName = (it) => { const k = D.ITEMS[D.SLOTS[it.slot].id], n = k && k[it.k || 0], st = it.s ? '★'.repeat(it.s) + ' ' : ''; return st + (n ? (n[D.lang] || n.en)[it.tier] : D.t('tier.' + it.tier) + ' ' + D.t('slot.' + D.SLOTS[it.slot].id)); };   // ★ from a prestige chest
  D.itemArt = (it) => 'it_' + D.SLOTS[it.slot].id + '_' + 'ab'[it.k || 0] + '_' + it.tier;
})();

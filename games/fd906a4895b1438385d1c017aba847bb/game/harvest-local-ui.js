(() => {
    'use strict';
    const activity = window.HarvestLocalActivities;
    const service = activity?.live;
    const model = window.HarvestLocalModel;
    const keys = 'gift supplies join rivals active paused next tierReady allClaimed giftReady giftClaimed offlineGift claim claimGift claimWeek minute locked clock'.split(' ');
    const translations = {
        en:'Online gift|Online supplies|Join week|System rivals|Active farming only|Offline · Timer paused|Next reward: {n} min|{n}-minute reward ready|All rewards claimed|Today’s gift is ready.|Claimed today|Connect to claim today’s gift.|Claim +{n}|Claim gift|Claim last week +{n}|{n} min|Sell one load to unlock.|Check the device date.',
        zh:'联网礼物|时长补给|参加周赛|系统模拟对手|仅计有效游玩|离线 · 已暂停计时|下一档：{n} 分钟|{n} 分钟奖励可领|奖励已全部领取|今日礼物可领|今日已领取|联网后可领今日礼物|领取 +{n}|领取礼物|领取上周奖励 +{n}|{n} 分钟|完成一次卸货后开放。|请检查设备日期。',
        ar:'هدية الاتصال|إمدادات اللعب|انضم للأسبوع|منافسون افتراضيون|وقت اللعب الفعلي فقط|غير متصل · المؤقت متوقف|المكافأة التالية: {n} د|مكافأة {n} د جاهزة|تم استلام كل المكافآت|هدية اليوم جاهزة|تم الاستلام اليوم|اتصل لاستلام هدية اليوم|استلم +{n}|استلم الهدية|مكافأة الأسبوع الماضي +{n}|{n} د|بع حمولة واحدة للفتح.|تحقق من تاريخ الجهاز.',
        ur:'آن لائن تحفہ|آن لائن رسد|ہفتے میں شامل ہوں|ورچوئل حریف|صرف فعال کھیل|آف لائن · وقت رکا ہوا ہے|اگلا انعام: {n} منٹ|{n} منٹ کا انعام تیار ہے|تمام انعامات مل گئے|آج کا تحفہ تیار ہے|آج لے لیا|آج کے تحفے کے لیے جڑیں|+{n} لیں|تحفہ لیں|گزشتہ ہفتے کا انعام +{n}|{n} منٹ|کھولنے کے لیے ایک بوجھ بیچیں۔|آلے کی تاریخ چیک کریں۔',
        hi:'ऑनलाइन उपहार|ऑनलाइन रसद|सप्ताह में शामिल हों|आभासी प्रतिद्वंद्वी|सिर्फ सक्रिय खेल|ऑफ़लाइन · समय रुका है|अगला इनाम: {n} मि.|{n} मि. का इनाम तैयार|सभी इनाम ले लिए|आज का उपहार तैयार है|आज ले लिया|आज का उपहार लेने के लिए जुड़ें|+{n} लें|उपहार लें|पिछले सप्ताह का इनाम +{n}|{n} मि.|खोलने के लिए एक खेप बेचें।|डिवाइस की तारीख जाँचें।',
        fr:'Cadeau en ligne|Bonus de temps|Participer|Rivaux virtuels|Activité réelle uniquement|Hors ligne · Temps en pause|Prochain bonus : {n} min|Bonus de {n} min prêt|Tous les bonus reçus|Le cadeau du jour est prêt.|Déjà reçu aujourd’hui|Connectez-vous pour le cadeau du jour.|Recevoir +{n}|Recevoir le cadeau|Bonus de la semaine passée +{n}|{n} min|Vendez un chargement pour ouvrir.|Vérifiez la date de l’appareil.',
        es:'Regalo en línea|Suministros en línea|Participar|Rivales virtuales|Solo juego activo|Sin conexión · Tiempo pausado|Próximo premio: {n} min|Premio de {n} min listo|Todos los premios recibidos|El regalo de hoy está listo.|Ya recibido hoy|Conéctate para recibir el regalo.|Recibir +{n}|Recibir regalo|Premio de la semana pasada +{n}|{n} min|Vende una carga para desbloquear.|Comprueba la fecha del dispositivo.',
        pt:'Presente online|Suprimentos online|Participar|Rivais virtuais|Apenas jogo ativo|Offline · Tempo pausado|Próximo prêmio: {n} min|Prêmio de {n} min pronto|Todos os prêmios recebidos|O presente de hoje está pronto.|Recebido hoje|Conecte-se para receber o presente.|Receber +{n}|Receber presente|Prêmio da semana passada +{n}|{n} min|Venda uma carga para liberar.|Verifique a data do aparelho.',
        ru:'Подарок онлайн|Припасы онлайн|Участвовать|Виртуальные соперники|Только активная игра|Нет сети · Время на паузе|Следующая награда: {n} мин|Награда за {n} мин готова|Все награды получены|Подарок уже готов.|Сегодня получено|Подключитесь, чтобы получить подарок.|Получить +{n}|Получить подарок|Награда за прошлую неделю +{n}|{n} мин|Продайте один груз для доступа.|Проверьте дату устройства.',
        tr:'Çevrimiçi hediye|Çevrimiçi erzak|Katıl|Sanal rakipler|Yalnızca aktif oyun|Çevrimdışı · Süre durdu|Sonraki ödül: {n} dk|{n} dk ödülü hazır|Tüm ödüller alındı|Bugünkü hediye hazır.|Bugün alındı|Hediyeyi almak için bağlan.|+{n} al|Hediyeyi al|Geçen haftanın ödülü +{n}|{n} dk|Açmak için bir yük sat.|Cihazın tarihini kontrol et.',
        id:'Hadiah online|Suplai online|Ikut minggu ini|Lawan virtual|Hanya bermain aktif|Offline · Waktu dijeda|Hadiah berikutnya: {n} mnt|Hadiah {n} mnt siap|Semua hadiah diambil|Hadiah hari ini siap.|Sudah diambil hari ini|Sambungkan untuk mengambil hadiah.|Ambil +{n}|Ambil hadiah|Hadiah minggu lalu +{n}|{n} mnt|Jual satu muatan untuk membuka.|Periksa tanggal perangkat.',
        th:'ของขวัญออนไลน์|เสบียงออนไลน์|เข้าร่วม|คู่แข่งเสมือน|นับเฉพาะเวลาเล่นจริง|ออฟไลน์ · หยุดจับเวลา|รางวัลถัดไป: {n} นาที|รับรางวัล {n} นาทีได้แล้ว|รับรางวัลครบแล้ว|ของขวัญวันนี้พร้อมแล้ว|รับวันนี้แล้ว|เชื่อมต่อเพื่อรับของขวัญวันนี้|รับ +{n}|รับของขวัญ|รางวัลสัปดาห์ก่อน +{n}|{n} นาที|ขายหนึ่งเที่ยวเพื่อปลดล็อก|ตรวจสอบวันที่บนอุปกรณ์',
        fil:'Regalong online|Suplay online|Sumali|Virtual na kalaban|Aktibong paglalaro lang|Offline · Nakahinto ang oras|Susunod: {n} min|Handa na ang gantimpala sa {n} min|Nakuha na lahat|Handa na ang regalo ngayon.|Nakuha na ngayong araw|Kumonekta para kunin ang regalo.|Kunin ang +{n}|Kunin ang regalo|Gantimpala noong nakaraang linggo +{n}|{n} min|Magbenta ng isang karga para bumukas.|Suriin ang petsa ng device.',
        bn:'অনলাইন উপহার|অনলাইন রসদ|যোগ দিন|ভার্চুয়াল প্রতিদ্বন্দ্বী|শুধু সক্রিয় খেলার সময়|অফলাইন · সময় থেমেছে|পরের পুরস্কার: {n} মি.|{n} মি. পুরস্কার প্রস্তুত|সব পুরস্কার নেওয়া হয়েছে|আজকের উপহার প্রস্তুত।|আজ নেওয়া হয়েছে|আজকের উপহার পেতে সংযোগ করুন।|+{n} নিন|উপহার নিন|গত সপ্তাহের পুরস্কার +{n}|{n} মি.|চালু করতে এক বোঝা বিক্রি করুন।|ডিভাইসের তারিখ পরীক্ষা করুন।'
    };
    const signal = 'harvest:local-activities-change';
    const tokenArt = 'ui/farm-tasks/v42/reward-token.webp';
    const glyph = {ok:'ui/farm-tasks/v42/check.webp',offline:'ui/week-r3/offline.png',checking:'ui/week-r3/checking.png',error:'ui/gift_state_failed@1x.webp'};
    const allowed = kind => !!service && activity.features[kind];
    const node = (tag,cls,text) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    };
    function art(src,cls) {
        const e=node('img',cls); e.src=src;e.alt='';return e;
    }
    function button(cls,text,handler) {
        const e=node('button',cls,text);e.type='button';e.addEventListener('click',handler);return e;
    }
    const locale = () => window.HarvestG4.activeLocale();
    function copy(lang=locale()) {
        const words = Object.fromEntries((translations[lang] || translations.en).split('|').map((v,i)=>[keys[i],v]));
        const common = window.HarvestWeekCopy?.(lang) || {};
        return { ...common, ...words, close:window.HarvestG4I18n.lookup(lang,'close') || 'Close' };
    }
    const localNum = (n,lang=locale()) => new Intl.NumberFormat(lang,{useGrouping:false}).format(n);
    const replace = (s,n) => s.replace('{n}',localNum(n));
    const dayMs = 86400000;
    function isoWeek(monday) {
        const thursday = new Date((monday+3)*dayMs);
        const yearStart = Date.UTC(thursday.getUTCFullYear(),0,1)/dayMs;
        return Math.ceil((monday+4-yearStart)/7);
    }
    function weekView() {
        const listeners = new Set();
        let selected, mode='top', generation=0, busy=false, viewState;
        const off = () => {window.removeEventListener(signal,fromSignal);};
        function publish(value) {
            viewState = {...value,local:true};
            for (const fn of listeners) fn(viewState);
        }
        function fromSignal() {if (!busy && listeners.size) read(false);}
        async function read(probe) {
            const id=++generation;
            if (probe) {busy=true;publish({kind:'checking'});}
            try {
                if (probe) await service.activate('week');
                const snap=await service.snapshot();
                if (id!==generation) return;
                if (snap.connection !== 'reachable') return publish({kind:snap.connection==='checking'?'checking':'offline'});
                const state=snap.state;
                if (!state.unlocked) return publish({kind:'locked'});
                const country=selected||state.region||model.regions[0];
                const previousRun = state.history.some(w=>w.week===state.week-7 && w.region===country);
                const common={country,countries:model.regions,week:isoWeek(state.week),weekOrdinal:state.week,player:'self',
                    claim:previousRun&&snap.week.ready?snap.week.amount:0,claimId:previousRun?snap.week.id:null,
                    claimed:previousRun&&snap.week.claimed,canJoin:!state.region};
                if (mode==='history') {
                    const history=state.history.filter(w=>w.region===country).map(w=>({...w,week:isoWeek(w.week),
                        status:snap.week.settling&&w.week===state.week-7?'finalizing':'frozen'}));
                    return publish({kind:'history',...common,history});
                }
                const date=new Date();
                const fraction=((state.day-state.week)+(date.getHours()*3600+date.getMinutes()*60+date.getSeconds())/86400)/7;
                const board=model.board(state,country,fraction);
                const rows=mode==='near'&&board.self
                    ? board.rows.slice(Math.max(0,board.self.rank-3),board.self.rank+2) : board.rows.slice(0,3);
                publish({kind:'board',...common,view:mode,rows,self:board.self});
            } catch (error) {
                if(id===generation) publish({kind:error instanceof RangeError?'clock':'unavailable'});
            } finally {if(id===generation)busy=false;}
        }
        async function action(perform) {
            if (busy) return;
            busy=true;
            try {return await perform();}
            catch {return false;}
            finally {busy=false;if(listeners.size) read(false);}
        }
        return {open:()=>read(true),read(view,country){mode=view;if(country) selected=country;return read(false);},
            check:()=>read(true),join(){
                const shown=viewState;if(shown?.country)return action(()=>service.join(shown.country,shown.weekOrdinal));
            },claim(){
                const id=viewState?.claimId;if(id)return action(()=>service.claim('week',undefined,id));
            },
            cancelReads(){generation++;busy=false;off();},subscribe(fn){
                if(!listeners.size) window.addEventListener(signal,fromSignal);
                listeners.add(fn);return()=>{listeners.delete(fn);if(!listeners.size)off();};
            }};
    }
    function holdDriving() {
        const car=window.CarMovement?.instance;
        if(!car?.allow_input || document.querySelector('dialog[open]') || window.HarvestHudPlacement?.nativePanelOpen() ||
            window.HarvestG4Ui.isOpen() || window.HarvestG4Ui.isTaskOpen() || window.HarvestG4.isAdActive()) return null;
        car.allow_input=false;
        car.moveForward=car.moveBackward=car.turnLeft=car.turnRight=false;
        const control=window.Controls?.instance;
        if(control) control.up=control.down=control.left=control.right=false;
        service.pause().catch(()=>{});
        return()=>{if(window.CarMovement?.instance===car) car.allow_input=true;};
    }
    function tierCard(tier) {
        const row=node('div','hla-row');row.dataset.tier=tier;
        const reward=node('div','hla-reward'), quantity=node('bdi',null,'+1');
        reward.append(art(tokenArt),quantity);
        const label=node('strong','hla-tier'), detail=node('div','hla-detail'), meter=node('div','hla-meter');
        const track=node('span','hla-track'), fill=node('span','hla-fill');
        track.setAttribute('role','progressbar');track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax',String(tier*60));
        track.append(fill);
        const value=node('bdi'), done=art(glyph.ok,'hla-done'), readout=node('span','hla-readout');
        readout.append(value,done);meter.append(track,readout);detail.append(label,meter);row.append(reward,detail);
        return {row,quantity,label,track,fill,value,done,tier};
    }
    function rewardPanel(kind,opener) {
        const release=holdDriving();if(!release)return;
        const dialog=node('dialog','hla');dialog.dataset.activity=kind;
        const surface=node('div','hla-surface'), title=node('h2','hla-title'), status=node('p','hla-status');
        title.id='hla-title';dialog.setAttribute('aria-labelledby',title.id);status.setAttribute('role','status');
        const closer=button('hla-close','',()=>dialog.close()), footer=node('div','hla-footer');
        const note=node('span','hla-note'); const cta=button('hla-cta','',handle);
        footer.append(note,cta);
        const gift=node('div','hla-gift-content'), icon=art(tokenArt), amount=node('strong'), description=node('p');
        gift.append(icon,amount,description);
        const cards=model.tiers.map(tierCard);const rows=node('div','hla-rows');rows.append(...cards.map(r=>r.row));
        surface.append(title,status,kind==='gift'?gift:rows,footer,closer);dialog.append(surface);document.body.append(dialog);
        let snapshot=null, generation=0, busy=false, failed=null, operation=null;
        function paint(checking=false) {
            const lang=locale(), words=copy(lang);
            dialog.lang=lang;dialog.dir=window.HarvestG4I18n.direction(lang);
            title.textContent=words[kind];closer.setAttribute('aria-label',words.close);
            const connecting=checking||snapshot?.connection==='checking';
            const online=snapshot?.connection==='reachable';
            const unavailable=!!failed;
            const offline=!connecting&&!online&&!unavailable;
            const current=kind==='supplies' ? snapshot?.supplies.find(x=>x.ready) : snapshot?.gift;
            const complete=kind==='gift'?snapshot?.gift.claimed:snapshot?.supplies.every(x=>x.claimed);
            let state='progress', label='', actionLabel='', actionVisual='secondary';operation=null;
            if (connecting) {state='checking';label=words.checking;}
            else if(unavailable) {state='unavailable';label=failed==='clock'?words.clock:words.unavailable;actionLabel=words.check;operation='check';}
            else if(offline) {state='offline';label=kind==='supplies'?words.paused:words.offline;actionLabel=words.check;operation='check';}
            else if(complete) {state='claimed';label=kind==='gift'?words.giftClaimed:words.allClaimed;
                if(kind==='gift') actionLabel=window.HarvestG4Ui.stringsFor(lang).labelClaimed||label;}
            else if(current?.ready) {state='ready';label=kind==='gift'?words.giftReady:replace(words.tierReady,current.tier);
                actionLabel=kind==='gift'?words.claimGift:replace(words.claim,current.amount);operation='claim';actionVisual='ready';}
            else {label=words.active;}
            dialog.dataset.state=state;
            status.textContent=kind==='gift' && (state==='ready'||state==='claimed') ? '' : label;
            if(kind==='gift') {
                icon.src=connecting?glyph.checking:offline?glyph.offline:unavailable?glyph.error:tokenArt;
                amount.hidden=connecting||offline||unavailable;
                amount.textContent=window.HarvestG4Ui.taskStringsFor(lang).token.replace('{reward}', localNum(1));
                description.textContent=offline?words.offlineGift:state==='ready'?words.giftReady:complete?words.giftClaimed:'';
            } else {
                const elapsed=Math.floor((snapshot?.state.activeMs||0)/1000);
                for(const [i,r] of cards.entries()) {
                    const total=r.tier*60, shown=Math.min(total,elapsed);
                    r.quantity.textContent='+'+localNum(1);
                    r.label.textContent=replace(words.minute,r.tier);
                    r.track.setAttribute('aria-label',r.label.textContent);r.track.setAttribute('aria-valuenow',String(shown));
                    r.fill.style.setProperty('--hla-progress',`${shown*100/total}%`);
                    r.value.textContent=`${localNum(Math.floor(shown/60))}:${new Intl.NumberFormat(lang,{minimumIntegerDigits:2}).format(shown%60)}`;
                    r.value.hidden=!!snapshot?.supplies[i]?.claimed;
                    r.done.hidden=!r.value.hidden;r.done.alt=words.giftClaimed;
                }
            }
            cta.hidden=!actionLabel;cta.textContent=actionLabel;cta.dataset.visual=actionVisual;cta.disabled=busy||!operation;
            note.hidden=!cta.hidden;note.textContent=kind==='supplies'&&state==='progress'
                ? replace(words.next,snapshot?.supplies.find(x=>!x.claimed)?.tier||model.tiers[0]) : complete?label:'';
        }
        async function refresh() {
            const id=++generation;
            try {const next=await service.snapshot();if(id!==generation||!dialog.open)return;snapshot=next;failed=null;}
            catch (e) {if(id!==generation||!dialog.open)return;failed=e instanceof RangeError?'clock':'unavailable';}
            paint();
        }
        async function connect() {
            busy=true;paint(true);
            try {await service.activate(kind);} catch {failed='unavailable';}
            finally {busy=false;if(dialog.open)refresh();}
        }
        async function handle() {
            if(busy||!operation)return;
            if(operation==='check')return connect();
            const shown=kind==='supplies'?snapshot?.supplies.find(x=>x.ready):snapshot?.gift;
            if(!shown?.id)return refresh();
            busy=true;cta.disabled=true;
            let error;
            try {
                const result=await service.claim(kind,shown.tier,shown.id);
                if(['clock','unavailable'].includes(result.status)) error=result.status;
            } catch {error='unavailable';}
            finally {
                busy=false;
                if(dialog.open) {
                    if(error) {failed=error;paint();}
                    else refresh();
                }
            }
        }
        const changed=()=>{if(!busy&&dialog.open)refresh();};
        const langChanged=()=>paint(busy&&dialog.dataset.state==='checking');
        const stop=e=>e.stopPropagation();
        for(const type of ['keydown','keyup','mousedown','mouseup','mousemove','wheel']) dialog.addEventListener(type,stop);
        window.addEventListener(signal,changed);window.addEventListener('harvest-languagechange',langChanged);
        dialog.addEventListener('close',()=>{
            generation++;window.removeEventListener(signal,changed);window.removeEventListener('harvest-languagechange',langChanged);
            dialog.remove();release();opener?.focus({preventScroll:true});
        },{once:true});
        paint(true);dialog.showModal();closer.focus({preventScroll:true});connect();
    }
    function attach(surface,closeOriginal,opener) {
        const kinds=['gift','supplies','week'].filter(allowed);
        if(!kinds.length) return [];
        const menu=node('div','hla-menu');surface.append(menu);
        const byKind={};
        const entries=kinds.map(kind=>{
            const result=button('hla-entry','',()=>{
                closeOriginal();
                if(kind==='week')window.HarvestWeekUi.mount(weekView());
                else rewardPanel(kind,opener);
            });
            result.dataset.localActivity=kind;result.setAttribute('aria-haspopup','dialog');
            menu.append(result);byKind[kind]=result;return result;
        });
        function label() {const words=copy();for(const k of kinds) byKind[k].textContent=words[k==='week'?'title':k];}
        label();window.addEventListener('harvest-languagechange',label);
        if(byKind.week) {
            byKind.week.hidden=true;
            const unlock=()=>service.snapshot().then(s=>{
                if(!s.state.unlocked)return;
                byKind.week.hidden=false;window.removeEventListener(signal,unlock);
            }).catch(()=>{});
            window.addEventListener(signal,unlock);unlock();
        }
        return entries;
    }
    window.HarvestLocalUi = Object.freeze({attach,copy});
})();

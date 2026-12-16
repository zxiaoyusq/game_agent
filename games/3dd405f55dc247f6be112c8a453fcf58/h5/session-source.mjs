// Defold adapter only: rules remain in the source modules loaded by the VM.
export const sessionSource = String.raw`
loadstring = load
unpack = table.unpack
-- Fengari uses the JavaScript collector.
collectgarbage = function() end
hash = function(s) return s end
html5 = true
sys = {get_config = function() return '' end, load_resource = function(p) return source_text(p:sub(2)) end}
local vmeta = {__mul = function(v, n) return vmath.vector3(v.x*n, v.y*n, v.z*n) end}
vmath = {vector3 = function(x,y,z)
  if type(x) == 'table' then y,z,x = x.y,x.z,x.x end
  return setmetatable({x=x or 0,y=y or 0,z=z or 0}, vmeta)
end, vector4 = function(x,y,z,w) return {x=x,y=y,z=z,w=w} end}
local now, timers = 1000, {}
socket = {gettime = function() return now end}
local next_timer = 0
timer = {delay = function(sec, repeatable, callback)
  assert(not repeatable, 'Unexpected repeating timer')
  next_timer = next_timer + 1
  timers[next_timer] = {at=now+sec, cb=callback}
  return next_timer
end, cancel = function(id) timers[id]=nil end}
local no_op = function() end
local function service(name, value) package.preload[name] = function() return value end end
local function read_config(path) return assert(load(assert(source_text(path)), '@'..path, 't'))() end
local upstream = {BALANCE={}, CFG=read_config(source_manifest.CFG.path)}
for k, item in pairs(source_manifest.BALANCE) do upstream.BALANCE[k] = read_config(item.path) end
service('modules.data', upstream)
local ud = require 'modules.save_data.user_data'
local cfg = require 'modules.onet.config'
local m = require 'modules.msgs'
local o = require 'modules.onet.omsgs'
local sizes = require 'modules.onet.view.sizes'
local balance, info = upstream.BALANCE, ud.level.info
local stat = {stats=ud.stats}
stat.set_just_upd_value = function(col,num,lvl)
  ud.stats.just_upd[col] = ud.stats.just_upd[col] or {}
  ud.stats.just_upd[col][num] = lvl
end
stat.save_level_stat = function(amount, prize, percent, bar)
  local bucket = ud.stats[info.lvl_col]
  bucket[amount] = {prize=prize, score_percent=percent, scores=bar.scores, time=bar.time}
end
service('modules.save_data.stats_hub', stat)
service('modules.save_data.save',{progress=no_op,wallet=no_op,collection=no_op})
service('modules.ads',{is_showing_now=false})
service('modules.animate',{})
service('ludobits.m.app',{})
service('modules.push_notif',{register_key=no_op})
service('modules.debug.debug_log',{add_breadcrumb=no_op})
local keys = setmetatable({}, {__index=function(_,k) return k end})
service('modules.analytics.anl',{post=no_op,E=setmetatable({T=keys},{__index=keys})})
local monarch = {FOCUS={LOST='focus_lost',GAINED='focus_gained'},TRANSITION={SHOW_OUT='out',SHOW_IN='in'}}
service('monarch.monarch',monarch)
local level, self, mode = ud.level
local status, selected, target, tutorial_hint, bar_event, win, rockets
local lesson, lesson_serial, hand_serial
local moves = 0
local request_hint = false
collectionfactory = {create=function() return {['/menu']='tutorial_gui'} end}
go = {get_world_position=function(id)
  for _, row in ipairs(level.curr_data.tiles.scheme) do
    for _, tile in ipairs(row) do if tile.id == id then return sizes.get_position(tile.x,tile.y,0) end end
  end
  return vmath.vector3()
end}
msg = {post=function(to,id,p)
  if to == m.PATH_GAME_LOGIC and id == o.HINT then request_hint=true end
  if to == m.PATH_GAME_LOGIC and id == m.C_SHOW_END_POPUP then status='timeout' end
  if to == m.PATH_TUTOR_FINGER then
    target=(id == m.C_SHOW and p.tile or nil)
    if target then hand_serial=hand_serial+1 end
  elseif to == 'tutorial_gui' and lesson then
    if id == m.POPUP_START then lesson.title=true
    elseif id == m.C_SHOW then
      lesson_serial=lesson_serial+1
      lesson.step=p.num
      lesson.examples[p.num]={frame=p.type,serial=lesson_serial}
    elseif id == m.C_HIDE then
      lesson.done=true
      -- The source queues its quick timer before processing the third match.
      -- In the H5 adapter the first unassisted turn gets the idle interval too.
      local pending=self.tutorial.timer and timers[self.tutorial.timer]
      if pending then pending.at=now+balance.CONST.time_before_help_in_tutor end
    end
  end
  if to == m.PATH_GAME_UI and id == m.C_BAR_UPDATE then
    bar_event={score=p.score,time=p.time,mult=p.mult_num,pos=p.pos}
  end
end}
local creator = require 'modules.onet.logic.level_creator'
local logic = require 'modules.onet.logic.logic'
local modes = require 'modules.onet.modes'
local pathfinder = require 'modules.onet.logic.pathfinding'
local tx = require 'modules.transactions'
local get = require 'modules.save_data.get_data'
local merge = require 'modules.utils.utable'.table_merge_only_new
local function blank(s) return {current_num=1,amount_lvl=0,circle=1,cards_count=0,new_in_row_cards_count=0} end
local stored = source_save or {}
for _, k in ipairs({'options','wallet','collection','progress','stats'}) do
  if stored[k] then
    merge(stored[k],ud[k])
    -- Source modules retain references to these root tables.
    for key,v in pairs(stored[k]) do ud[k][key]=v end
  end
end
for col=0,#balance.POWER do
  ud.progress[col]=ud.progress[col] or blank()
  merge(ud.progress[col],blank())
  ud.stats[col]=ud.stats[col] or {}
  ud.collection[col]=ud.collection[col] or {}
  for num=1,#balance.POWER[col] do
    ud.collection[col][num]=ud.collection[col][num] or {lvl=(col==0 and 1 or 0),free=0}
  end
end
if not stored.wallet then
  for _, k in ipairs({'hints','rockets','gems','coins','keys'}) do ud.wallet[k]=balance.CONST['start_'..k] end
end
local function picked(t)
  if not t or type(t.type)~='table' or t.type.col==cfg.CELL_TYPES then return nil end
  local kind=t.type
  return {id=t.id,x=t.x,y=t.y,col=kind.col,num=kind.num,lvl=kind.lvl,
    frame=cfg.get_icon_name(kind.col,kind.num,kind.lvl),effect=t.effect}
end
local function board()
  local d=level.curr_data
  local out,bombs={},{}
  for _, b in ipairs(d.specials[cfg.SPECIAL_BOMB_TYPE] or {}) do
    for _, id in ipairs(b.id) do bombs[id]=b.timer end
  end
  for y,row in ipairs(d.tiles.scheme) do
    for x,t in ipairs(row) do
      local tile=picked(t)
      if tile then tile.bomb=bombs[t.id] end
      out[#out+1]={cell=d.cells.scheme[y][x],x=x,y=y,tile=tile}
    end
  end
  return out
end
local function bomb_order()
  local out={}
  for _, group in ipairs(level.curr_data.specials[cfg.SPECIAL_BOMB_TYPE] or {}) do
    for _, id in ipairs(group.id) do out[#out+1]=id end
  end
  return out
end
local function hint(free)
  if not free then
    if ud.wallet.hints<=0 then return end
    ud.wallet.hints=ud.wallet.hints-1
  end
  local r=logic.handleGameMove(o.HINT)
  if r.no_moves or not r.clicked_tiles[1] or not r.clicked_tiles[2] then return end
  if info.lvl_mode==0 and free then
    mode.move_handler(self,o.HINT,r)
    tutorial_hint={r.clicked_tiles[1].id,r.clicked_tiles[2].id}
    return tutorial_hint
  end
  return {r.clicked_tiles[1].id,r.clicked_tiles[2].id}
end
local function stage_status()
  selected, target, tutorial_hint = nil, nil, nil
  status = logic.handleGameMove(o.INITED).no_moves and 'blocked' or 'playing'
end
local function start(col,num)
  level.data={}
  for stage=1,math.huge do
    local d={}
    local name=creator.load(col,num,stage,d)
    if not name then break end
    d.file_name=name
    -- The recovered loader resets specials inside an unordered pairs loop.
    -- Keep its declared bomb properties when our Lua runtime iterates tiles first.
    if d.bomb_1 and not d.specials[cfg.SPECIAL_BOMB_TYPE] then
      local bombs,i={},1
      while d['bomb_'..i] do bombs[#bombs+1]={timer=d['bomb_'..i]};i=i+1 end
      table.sort(bombs,function(a,b) return a.timer<b.timer end)
      d.specials[cfg.SPECIAL_BOMB_TYPE]=bombs
    end
    level.data[stage]=d
  end
  assert(level.data[1], 'Missing level')
  info.lvl_col,info.lvl_num,info.lvl_stage=col,num,1
  info.lvl_mode=level.data[1].mode
  info.amount_lvl=ud.progress[col].amount_lvl+1
  info.shuffle_counter=1
  if col>0 then ud.options.lvl_col=col end
  mode=modes.get_current_logic(info.lvl_mode)
  for _, d in ipairs(level.data) do
    d.tileset=creator.generate[info.lvl_mode](d,col)
    creator.prepair_data(d)
  end
  level.curr_data=level.data[1]
  self={tiles={}}
  for i=1,96 do self.tiles[i]={id=i} end
  timers, win, rockets, bar_event, moves, request_hint = {}, nil, nil, nil, 0, false
  logic.restart()
  logic.handleGameMove(o.INIT)
  for _, d in ipairs(level.data) do d.tiles.copy=nil end
  ud.stats.just_upd={}
  lesson_serial,hand_serial=0,0
  lesson=info.lvl_mode==0 and {examples={}} or nil
  mode.init(self)
  stage_status()
  if mode.on_message then mode.on_message(self,m.POPUP_START,{}) end
end
local function score_pair(before,speed)
  mode.match2tiles(self,{speed_factor=speed,clicked_tiles={
    {id=before[1].id,x=before[1].x,y=before[1].y,type={col=before[1].col,num=before[1].num,lvl=before[1].lvl}},
    {id=before[2].id,x=before[2].x,y=before[2].y,pos=sizes.get_position(before[2].x,before[2].y,0)}}})
end
local function click(x,y)
  if status~='playing' then return end
  local row=level.curr_data.tiles.scheme[y]
  local tile=row and row[x]
  local before=picked(tile)
  if not before then return end
  local previous=selected
  local r=logic.handleGameMove(o.CLICK_TO_TILE,{clicked_tile=tile})
  local result={id=tile.id,wrong=r.wrong_path}
  if r.command==o.ADD_FRAME_TO_TILE then
    selected=before
    result.kind='select'
    if previous then result.other=previous.id end
  elseif r.command==o.REMOVE_TILE_FRAME then
    selected=nil
    result.kind='deselect'
  elseif r.command==o.DRAW_LINE then
    selected,target,tutorial_hint=nil,nil,nil
    status='matching'
    result.kind=r.remove_effect and 'reveal' or 'match'
    result.tiles={previous,before}
    result.path={}
    result.ice={}
    result.speed=r.speed_factor
    for _, p in ipairs(r.path) do
      if p.from.x~=p.to.x or p.from.y~=p.to.y then
        result.path[#result.path+1]={p.from.x,p.from.y,p.to.x,p.to.y}
      end
    end
    for _, t in ipairs(r.unfreez) do result.ice[#result.ice+1]={x=t.x,y=t.y,id=t.id} end
    score_pair(result.tiles,r.speed_factor)
  else result.kind='reject' end
  if mode.move_handler then
    mode.move_handler(self,o.CLICK_TO_TILE,r)
    -- Defold does not send ADD_FRAME on a same-tile deselect. Restore the
    -- first suggested target in the H5 adapter rather than point at step two.
    if result.kind=='deselect' and self.tutorial and self.tutorial.first_tile then
      mode.move_handler(self,o.CLICK_TO_TILE,{command=o.ADD_FRAME_TO_TILE,clicked_tiles={{id=-1}}})
    end
  end
  return result
end
local function rocket_available()
  return info.lvl_col>0 and (info.lvl_col>1 or info.amount_lvl>=balance.CONST.rocket_starts_from_lvl)
end
local function rocket()
  if status~='playing' or not rocket_available() or ud.wallet.rockets<=0 then return end
  local before={}
  for _, cell in ipairs(board()) do if cell.tile then before[cell.tile.id]=cell.tile end end
  if mode.on_message then mode.on_message(self,o.ROCKET,{}) end
  local r=logic.handleGameMove(o.ROCKET)
  if r.no_moves then status='blocked'; return end
  ud.wallet.rockets=ud.wallet.rockets-1
  status='matching'
  selected=nil
  rockets={}
  local result={kind='rocket',tiles=rockets,ice={},speed=3}
  for _, t in ipairs(r.rockets) do rockets[#rockets+1]=before[t.id] end
  for _, t in ipairs(r.unfreez) do result.ice[#result.ice+1]={x=t.x,y=t.y,id=t.id} end
  return result
end
local function finish()
  if status~='matching' then return end
  if rockets then
    for i=1,#rockets,2 do
      local r=logic.handleGameMove(o.END_ROCKET)
      score_pair({rockets[i],rockets[i+1]},r.speed_factor)
    end
    rockets=nil
  end
  local r=logic.handleGameMove(o.END_MOVE)
  moves=moves+1
  if r.level_end and level.data[info.lvl_stage+1] then
    status='stage'
  elseif r.level_end then
    status='won'
    if mode.end_game then mode.end_game(self) end
    local w=mode.get_win_popup(self)
    win={stars=w.is_key and 3 or (w.next==m.POPUP_WIN_CHEST and 2 or 1),chest=w.next==m.POPUP_WIN_CHEST}
  elseif r.end_with_bomb then status='bomb'
  elseif self.end_game then status='timeout'
  elseif r.no_moves then status='blocked'
  else status='playing' end
  return status
end
local function next_stage()
  if status~='stage' then return end
  info.lvl_stage=info.lvl_stage+1
  level.curr_data=level.data[info.lvl_stage]
  stage_status()
end
local function pause(value)
  if mode and mode.on_message then
    mode.on_message(self,value and monarch.FOCUS.LOST or monarch.FOCUS.GAINED,{})
    if lesson and not lesson.done then
      mode.on_message(self,nil,{transition=value and monarch.TRANSITION.SHOW_OUT or monarch.TRANSITION.SHOW_IN})
    end
  end
end
local function tick(dt)
  if status~='playing' and status~='matching' and status~='stage' then return end
  now=now+dt
  if mode.update then
    if status=='matching' then
      -- Keep the in-flight turn atomic even if it crosses the timeout threshold.
      local old=status; mode.update(self,dt); status=old
    else mode.update(self,dt) end
  end
  for id,t in pairs(timers) do
    if now>=t.at then timers[id]=nil; t.cb() end
  end
  if request_hint and status=='playing' then request_hint=false; hint(true) end
end
local function claim()
  if status~='won' then return end
  if info.lvl_col==0 then tx.tutorial_step_done(cfg.TUTOR_FIRST_LEVEL,no_op)
  else
    if win.chest and not ud.wallet.chest_slots[0] then
      tx.get_chest(function(id)
        local chest=require('modules.utils.utable').find_element_by_value_in_field(balance.CHESTS,'name',id)
        ud.wallet.chest_slots[0]={type=id,locks=chest.locks-(win.stars==3 and 1 or 0),col=info.lvl_col,amount=info.amount_lvl}
      end)
    end
    tx.on_user_get_reward(no_op)
  end
  status='claimed'
  return true
end
local function chest()
  local slot=ud.wallet.chest_slots[0]
  if not slot then return end
  tx.check_keys(no_op)
  if slot.locks>0 then
    tx.use_key(0,false,no_op)
    return {locks=slot.locks}
  end
  local old_col,old_amount,old_choice=info.lvl_col,info.amount_lvl,ud.options.lvl_col
  info.lvl_col,info.amount_lvl,ud.options.lvl_col=slot.col,slot.amount,slot.col
  local prize
  tx.take_chest_prizes(slot.type,function(p) prize=p end,0)
  info.lvl_col,info.amount_lvl,ud.options.lvl_col=old_col,old_amount,old_choice
  return {prize=prize}
end
local function buy_coin_chest()
  local prize
  tx.buy_chest_for_coins(function(success)
    if success then
      local old_col, old_amount = info.lvl_col, info.amount_lvl
      info.lvl_col=ud.options.lvl_col
      info.amount_lvl=ud.progress[info.lvl_col].amount_lvl+1
      tx.take_chest_prizes(6,function(p) prize=p end)
      info.lvl_col,info.amount_lvl=old_col,old_amount
    end
  end)
  return prize
end
local function shuffle()
  if status~='blocked' then return end
  local allowed=false
  tx.buy_shuffle(function(ok) allowed=ok end)
  if allowed then logic.handleGameMove(o.SHUFFLE); stage_status() end
  return allowed
end
local function state()
  if not status then return end
  return {status=status,board=board(),mode=info.lvl_mode,col=info.lvl_col,num=info.lvl_num,
    amount=info.amount_lvl,stage=info.lvl_stage,stages=#level.data,layout=level.curr_data.file_name,
    range=balance.SCORE[info.lvl_col][info.lvl_num],selected=selected and selected.id,
    score=info.total_score,bar=info.score_in_bar,time=info.time_in_bar,started=self.is_timer_on,
    hint=tutorial_hint,target=target,handSerial=hand_serial,lesson=lesson,lessonSerial=lesson_serial,
    moves=moves,win=win,award=bar_event,bombs=bomb_order(),rocketAvailable=rocket_available()}
end
local function profile()
  local cards, catalog={},{ }
  for col=0,#ud.collection do
    for num,card in ipairs(ud.collection[col]) do
      local can_pay=require('modules.utils.utable').find_key_by_value(balance.CONST.upgrade_level_gems,card.lvl)
      cards[#cards+1]={col=col,num=num,lvl=card.lvl,free=card.free,
        frame=cfg.get_icon_name(col,num,card.lvl),next=cfg.get_icon_name(col,num,card.lvl+1),
        cost=can_pay and balance.COST[col][num][card.lvl] or nil,max=#balance.POWER[col][num]}
    end
    catalog[#catalog+1]=#balance.SCORE[col]
  end
  return {tutorial=get.get_tutorial_step_value(cfg.TUTOR_FIRST_LEVEL)~=nil, tutorialSteps=ud.progress.tutorial_steps_done,last=get.last_opened_col(),
    cards=cards,catalog=catalog, wallet=ud.wallet, progress=ud.progress, options=ud.options,
    chestPrice=balance.CONST.buy_chest_price[get.last_opened_col()]}
end
local function upgrades(col,num)
  if not ud.collection[col] or not ud.collection[col][num] then return end
  local success=false
  tx.upgrade_card(col,num,function(v) success=v end)
  return success
end
local function find_pairs()
  local field=level.curr_data.tiles.scheme
  local t,out={},{}
  for _, row in ipairs(field) do for _, a in ipairs(row) do
    if picked(a) and (cfg.CAN_TAP_TO[a.effect] or cfg.EFFECT_TAP[a.effect]) then t[#t+1]=a end
  end end
  for i,a in ipairs(t) do for j=i+1,#t do local b=t[j]
    if ((cfg.CAN_TAP_TO[a.effect] and cfg.CAN_TAP_TO[b.effect] and a.type==b.type) or
        (cfg.EFFECT_TAP[a.effect] and a.effect==b.effect)) and pathfinder.find_path(a.x,a.y,b.x,b.y,field) then
      out[#out+1]={a.id,b.id}
    end
  end end
  return out
end
api={start=start,click=click,finish=finish,next_stage=next_stage,tick=tick,pause=pause,state=state,profile=profile,
  hint=hint,rocket=rocket,claim=claim,chest=chest,buy_coin_chest=buy_coin_chest,shuffle=shuffle,upgrade=upgrades,pairs=find_pairs,
  settings=function(k,v)
    if k=='lang' or k=='is_sound' or k=='is_music' or
      (k=='lvl_col' and type(v)=='number' and v==math.floor(v) and v>=1 and v<=get.last_opened_col()) then ud.options[k]=v end
  end,
  save=function() return {options=ud.options,wallet=ud.wallet,collection=ud.collection,progress=ud.progress,stats=ud.stats} end,
  presentation=function() return upstream.CFG end,
  tutorial_config=function() return {hint=balance.CONST.tutor_hint_before_finger,
    attention=balance.CONST.delay_before_hint_attension, rocket=balance.CONST.rocket_starts_from_lvl,
    chest=cfg.TUTOR_WAIT_BEFORE_SHOW_FINGER_STEP_OPEN_CHEST, freeShuffles=balance.CONST.free_shuffles,
    startHints=balance.CONST.start_hints,startRockets=balance.CONST.start_rockets,
    keys=balance.CONST.open_chest_key_amount, keyPrices=balance.CONST.open_chest_key_price} end,
  check_keys=function() tx.check_keys(no_op) end,
  buy_keys=function(param)
    local ok=false
    if param==1 or param==2 then tx.buy_keys(param,function(v) ok=v end) end
    return ok
  end,
  booster_lesson=function(kind)
    local steps={hint=cfg.TUTOR_HINTS,rocket=cfg.TUTOR_ROCKET,shuffle=cfg.TUTOR_SHUFFLES}
    local step=steps[kind]
    if not step or get.get_tutorial_step_value(step) then return false end
    tx.tutorial_step_done(step,no_op)
    return true
  end,
  clock=function() return {status=status,time=info.time_in_bar,target=target,hint=tutorial_hint,handSerial=hand_serial,lesson=lesson,lessonSerial=lesson_serial} end,
  buy=function(kind)
    local ok=false
    local f=kind=='hints' and tx.buy_hints or (kind=='rockets' and tx.buy_rockets)
    if f then f(function(a) ok=a end) end
    return ok
  end,
  position=function(x,y) return sizes.get_position(x,y,0) end}
`;

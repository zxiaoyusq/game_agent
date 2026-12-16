import {sessionSource} from './session-source.mjs';

export const resource = path => new URL('../' + path, import.meta.url);
export async function loadResource(path, kind = 'json') {
  const url = resource(path);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response[kind]();
}

// One Lua state per session; tables are copied only at the presentation boundary.
export function createCore(vm, sources, manifest, saved = null) {
  const {lua, lauxlib, lualib, to_luastring: bytes, to_jsstring: text} = vm;
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const global = k => lua.lua_getglobal(L, bytes(k));
  const put = k => lua.lua_setglobal(L, bytes(k));
  function push(v) {
    if (v == null) lua.lua_pushnil(L);
    else if (typeof v === 'boolean') lua.lua_pushboolean(L, v);
    else if (typeof v === 'number') {
      if (Number.isInteger(v) && (v | 0) === v) lua.lua_pushinteger(L,v);
      else lua.lua_pushnumber(L,v);
    }
    else if (typeof v === 'string') lua.lua_pushstring(L, bytes(v));
    else {
      lua.lua_newtable(L);
      for (const [k, value] of Object.entries(v)) {
        if (Array.isArray(v) || /^-?\d+$/.test(k)) lua.lua_pushinteger(L, Number(k) + Number(Array.isArray(v)));
        else lua.lua_pushstring(L, bytes(k));
        push(value);
        lua.lua_settable(L, -3);
      }
    }
  }
  function snapshot(i) {
    switch (lua.lua_type(L,i)) {
      case lua.LUA_TBOOLEAN: return lua.lua_toboolean(L,i);
      case lua.LUA_TNUMBER: return lua.lua_tonumber(L,i);
      case lua.LUA_TSTRING: return text(lua.lua_tostring(L,i));
      case lua.LUA_TTABLE: {
        const index = lua.lua_absindex(L,i), entries = [];
        lua.lua_pushnil(L);
        while (lua.lua_next(L,index)) {
          entries.push([snapshot(-2),snapshot(-1)]);
          lua.lua_pop(L,1);
        }
        if (entries.every(([k]) => Number.isInteger(k) && k >= 1 && k <= entries.length)) {
          const values = [];
          for (const [k,v] of entries) values[k-1] = v;
          return values;
        }
        return Object.fromEntries(entries);
      }
      default: return null;
    }
  }
  function ensure(code) {
    if (code !== lua.LUA_OK) throw new Error(`Lua: ${lua.lua_tojsstring(L,-1) || 'unknown error'}`);
  }
  function chunk(source, name) {
    ensure(lauxlib.luaL_loadbuffer(L, bytes(source), null, bytes(name)));
    ensure(lua.lua_pcall(L,0,0,0));
  }
  lua.lua_pushcfunction(L, () => {
    const file = lua.lua_tojsstring(L, 1);
    push(Object.hasOwn(sources, file) ? sources[file] : null);
    return 1;
  });
  put('source_text');
  push(manifest); put('source_manifest');
  push(saved); put('source_save');
  chunk(`local path = function(name) return name:gsub('%.','/') end
    package.searchers = {package.searchers[1], function(name)
      -- The H5 session never starts any of the original host or SDK modules.
      local prefix = name:match('^modules%.([^.]+)')
      local allowed = {onet=true,utils=true,save_data=true,msgs=true,transactions=true,time=true}
      if not allowed[prefix] then return '\\nmodule not part of independent preview: '..name end
      local file=path(name)..'.lua'
      local code=source_text(file)
      if not code then return '\\nno source '..file end
      return assert(load(code,'@'..file,'t')),file
    end}
    package.loadlib = nil`, '@local-loader');
  chunk(sessionSource, '@h5/session');
  return {
    call(name, ...args) {
      const top = lua.lua_gettop(L);
      try {
        global('api'); lua.lua_getfield(L,-1,bytes(name));
        for (const arg of args) push(arg);
        ensure(lua.lua_pcall(L,args.length,1,0));
        return snapshot(-1);
      } finally { lua.lua_settop(L,top); }
    },
    close() { lua.lua_close(L); },
  };
}

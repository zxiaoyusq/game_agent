// 按需载入已核验的本地 Lua 运行库。模块文件由开发者给出精确白名单，不自动执行宿主或 SDK 脚本。
export async function loadDefold(modules, bootstrap = '') {
  const response = await fetch('./game-data/lua.json')
  if (!response.ok) throw new Error('未找到恢复工程的 Lua 清单')
  const sources = await response.json()
  const script = document.createElement('script')
  script.src = './vendor/fengari-web.js'
  if (!window.fengari) {
    await new Promise((resolve, reject) => {
      script.onload = resolve
      script.onerror = () => reject(new Error('无法加载本地 Fengari'))
      document.head.append(script)
    })
  }
  return createLua(window.fengari, sources, modules, bootstrap)
}

// 使用 Lua 模块返回的 API 表。参数和返回值仅支持由数字、字符串、布尔值和表组成的普通状态。
export function createLua(vm, sources, modules, bootstrap) {
  const {lua, lauxlib, lualib, to_luastring: bytes} = vm
  const L = lauxlib.luaL_newstate()
  lualib.luaL_openlibs(L)
  function ensure(status) {
    if (status !== lua.LUA_OK) throw new Error('Lua 执行失败 ' + lua.lua_tojsstring(L, -1))
  }
  function compile(text, file) {
    ensure(lauxlib.luaL_loadbufferx(L, bytes(text), null, bytes('@' + file), bytes('t')))
  }
  function push(value, depth = 0) {
    if (depth > 32) throw new Error('Lua 入参层级过深')
    if (value == null) lua.lua_pushnil(L)
    else if (typeof value === 'number') {
      if (Number.isInteger(value) && Math.abs(value) <= 2147483647) lua.lua_pushinteger(L, value)
      else lua.lua_pushnumber(L, value)
    }
    else if (typeof value === 'boolean') lua.lua_pushboolean(L, value)
    else if (typeof value === 'string') lua.lua_pushstring(L, bytes(value))
    else {
      lua.lua_newtable(L)
      for (const [key, item] of Object.entries(value)) {
        if (Array.isArray(value)) lua.lua_pushinteger(L, Number(key) + 1)
        else lua.lua_pushstring(L, bytes(key))
        push(item, depth + 1)
        lua.lua_settable(L, -3)
      }
    }
  }
  function read(index, depth = 0) {
    if (depth > 32) throw new Error('Lua 返回值含循环引用或嵌套过深')
    switch (lua.lua_type(L, index)) {
      case lua.LUA_TNIL: return null
      case lua.LUA_TBOOLEAN: return lua.lua_toboolean(L, index)
      case lua.LUA_TNUMBER: return lua.lua_tonumber(L, index)
      case lua.LUA_TSTRING: return lua.lua_tojsstring(L, index)
      case lua.LUA_TTABLE: {
        const absolute = lua.lua_absindex(L, index)
        const entries = []
        lua.lua_pushnil(L)
        while (lua.lua_next(L, absolute)) {
          entries.push([read(-2, depth + 1), read(-1, depth + 1)])
          lua.lua_pop(L, 1)
        }
        if (entries.every(([key]) => Number.isInteger(key) && key >= 1 && key <= entries.length)) {
          const values = []
          for (const [key, value] of entries) values[key - 1] = value
          return values
        }
        return Object.fromEntries(entries)
      }
      default: throw new Error('Lua 返回值必须是普通状态')
    }
  }
  try {
    // 只开放内存中显式注册的模块，禁止运行时回退到文件和网络搜索器。
    compile('package.searchers={package.searchers[1]}; package.loadlib=nil; io=nil; os=nil; debug=nil; dofile=nil; loadfile=nil', 'init')
    ensure(lua.lua_pcall(L, 0, 0, 0))
    lua.lua_getglobal(L, bytes('package'))
    lua.lua_getfield(L, -1, bytes('preload'))
    for (const [name, file] of Object.entries(modules)) {
      if (!Object.hasOwn(sources, file)) throw new Error('Lua 模块不存在 ' + file)
      compile(sources[file], file)
      lua.lua_setfield(L, -2, bytes(name))
    }
    lua.lua_pop(L, 2)
    compile(bootstrap, 'h5-bootstrap')
    ensure(lua.lua_pcall(L, 0, 1, 0))
    if (!lua.lua_istable(L, -1)) throw new Error('请通过 bootstrap 返回 Lua API 表')
  } catch (error) {
    lua.lua_close(L)
    throw error
  }
  return {
    call(name, ...args) {
      const top = lua.lua_gettop(L)
      try {
        lua.lua_getfield(L, -1, bytes(name))
        for (const arg of args) push(arg)
        ensure(lua.lua_pcall(L, args.length, 1, 0))
        return read(-1)
      } finally { lua.lua_settop(L, top) }
    },
    close() { lua.lua_close(L) },
  }
}

return {
  version = "1.1",
  luaversion = "5.1",
  tiledversion = "1.1.5",
  orientation = "orthogonal",
  renderorder = "left-down",
  width = 12,
  height = 8,
  tilewidth = 80,
  tileheight = 80,
  nextobjectid = 12,
  properties = {},
  tilesets = {
    {
      name = "cells",
      firstgid = 1,
      tilewidth = 80,
      tileheight = 80,
      spacing = 0,
      margin = 0,
      image = "../texture_cells.png",
      imagewidth = 400,
      imageheight = 640,
      tileoffset = {
        x = 0,
        y = 0
      },
      grid = {
        orientation = "orthogonal",
        width = 80,
        height = 80
      },
      properties = {},
      terrains = {},
      tilecount = 40,
      tiles = {}
    },
    {
      name = "tiles",
      firstgid = 41,
      tilewidth = 80,
      tileheight = 80,
      spacing = 0,
      margin = 0,
      image = "../texture_tiles.png",
      imagewidth = 400,
      imageheight = 640,
      tileoffset = {
        x = 0,
        y = 0
      },
      grid = {
        orientation = "orthogonal",
        width = 80,
        height = 80
      },
      properties = {},
      terrains = {},
      tilecount = 40,
      tiles = {}
    },
    {
      name = "objects",
      firstgid = 81,
      tilewidth = 80,
      tileheight = 80,
      spacing = 0,
      margin = 0,
      image = "../texture_objects.png",
      imagewidth = 400,
      imageheight = 640,
      tileoffset = {
        x = 0,
        y = 0
      },
      grid = {
        orientation = "orthogonal",
        width = 80,
        height = 80
      },
      properties = {},
      terrains = {},
      tilecount = 40,
      tiles = {}
    }
  },
  layers = {
    {
      type = "tilelayer",
      name = "cells",
      x = 0,
      y = 0,
      width = 12,
      height = 8,
      visible = true,
      opacity = 1,
      offsetx = 0,
      offsety = 0,
      properties = {},
      encoding = "lua",
      data = {
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2,
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2,
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2,
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2,
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2,
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2,
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2,
        2, 10, 10, 10, 2, 8, 8, 8, 8, 8, 8, 2
      }
    },
    {
      type = "tilelayer",
      name = "tiles",
      x = 0,
      y = 0,
      width = 12,
      height = 8,
      visible = true,
      opacity = 1,
      offsetx = 0,
      offsety = 0,
      properties = {
        ["min_distance"] = 2,
        ["mode"] = 1,
        ["pairs_count"] = 16
      },
      encoding = "lua",
      data = {
        0, 41, 41, 41, 0, 41, 41, 41, 41, 41, 41, 0,
        0, 41, 41, 41, 0, 41, 0, 41, 41, 0, 41, 0,
        0, 41, 41, 41, 0, 41, 0, 41, 41, 0, 41, 0,
        0, 41, 41, 41, 0, 41, 41, 41, 41, 41, 41, 0,
        0, 41, 41, 41, 0, 41, 41, 41, 41, 41, 41, 0,
        0, 41, 41, 41, 0, 41, 0, 41, 41, 0, 41, 0,
        0, 41, 41, 41, 0, 41, 0, 41, 41, 0, 41, 0,
        0, 41, 41, 41, 0, 41, 41, 41, 41, 41, 41, 0
      }
    }
  }
}

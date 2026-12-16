// 只在平台本次分配的空目录中保存截图，不复用旧结果或跟随工作区内的符号链接。
import { lstat, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'

export async function createEvidenceDirectory(directory, kind) {
  const prefix = 'evidence/' + kind + '/'
  if (typeof directory !== 'string' || !directory.startsWith(prefix) ||
      !/^[a-f0-9]{32}$/.test(directory.slice(prefix.length))) {
    throw new Error('取证目录必须由平台分配')
  }
  let output = '/workspace'
  for (const part of directory.split('/')) {
    output = path.join(output, part)
    try { await mkdir(output) } catch (error) { if (error.code !== 'EEXIST') throw error }
    if (!(await lstat(output)).isDirectory()) throw new Error('取证目录不能包含文件或链接')
  }
  if ((await readdir(output)).length) throw new Error('取证目录必须为空')
  return output
}

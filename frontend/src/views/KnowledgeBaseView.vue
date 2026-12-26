<script setup>
import { apiFetch } from '../api/http.js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  KB_MODULES,
  ensureKbLoaded,
  getCategoryLabel,
  getFoldersOf,
  getKbModuleMeta,
  kbStore,
  refreshKb,
} from '../data/knowledgeBase.js'
import {
  createKbFolder as apiCreateFolder,
  deleteKbFolder as apiDeleteFolder,
  deleteKbItem as apiDelete,
  kbRawUrl,
  uploadKbItem as apiUpload,
} from '../api/knowledge.js'
import { renderMarkdown } from '../utils/markdown.js'
import { fetchSkillSourceSync, syncSkillSources } from '../api/workflow.js'
import WorkflowSkillCatalog from '../components/WorkflowSkillCatalog.vue'
import { getWorkflowLibrary } from '../data/workflowLibrary.js'
import ReferenceGameLibrary from '../components/ReferenceGameLibrary.vue'

defineEmits(['navigate'])

// 当前选中的模块 / 分类 / 文件夹（默认策划 / docs / 根目录）
const activeModule = ref('planning')
const activeCategory = ref('docs')
// "" 表示分类根目录，与后端 KbItem.folder 语义一致
const activeFolder = ref('')
const fileQuery = ref('')
const isSkillModule = computed(() => activeModule.value === 'skill')
// 公司游戏参考是原位读取的资料目录，不使用知识库的上传、删除操作。
const isReferenceModule = computed(() => activeModule.value === 'reference-games')
const maxFolderDepth = computed(() => isSkillModule.value ? 8 : 4)
// 与任务工作台共享目录缓存，资料发生变更后刷新分类、短版状态和估算值。
const skillDirectory = getWorkflowLibrary()?.skills
watch([isSkillModule, () => kbStore.loading], ([active, loading]) => {
  if (active && !loading) skillDirectory?.load(true)
})
const syncPlan = ref(null)
const syncChecking = ref(false)
const syncApplying = ref(false)
const syncError = ref('')
const syncResult = ref(null)
const syncReason = ref('来源资料更新')
const changedSourceFiles = computed(() => (syncPlan.value?.files || []).filter((item) => item.status !== 'unchanged'))
const syncPendingCount = computed(() => (syncPlan.value?.counts?.added || 0) + (syncPlan.value?.counts?.updated || 0))
const syncBlocked = computed(() => !syncPlan.value || !syncPendingCount.value || !!syncPlan.value.counts?.conflicts
  || !syncReason.value.trim() || syncChecking.value || syncApplying.value)

function sourceStatusLabel(status) {
  return { added: '新增', updated: '更新', unchanged: '一致', deleted_skipped: '保持删除', conflict: '冲突', conflicts: '冲突' }[status] || status
}
// 查看计划不会写入；摘要用于确保用户查看的计划与实际同步内容一致。
async function checkSourceUpdates(clearResult = true) {
  syncChecking.value = true
  syncError.value = ''
  if (clearResult) syncResult.value = null
  try { syncPlan.value = await fetchSkillSourceSync() }
  catch (cause) { syncPlan.value = null; syncError.value = cause.message || '读取来源更新失败' }
  finally { syncChecking.value = false }
}
async function applySourceUpdates() {
  if (syncBlocked.value) return
  syncApplying.value = true
  syncError.value = ''
  try {
    syncResult.value = await syncSkillSources({ reason: syncReason.value.trim(), expected_digest: syncPlan.value.digest })
    await refreshKb()
    await checkSourceUpdates(false)
  } catch (cause) {
    syncError.value = cause.message || '同步失败，请重新检查来源更新'
  } finally { syncApplying.value = false }
}

// 上传表单字段（单文件模式）
const uploadFile = ref(null)
const uploadTitle = ref('')
const uploadSummary = ref('')
const uploadTags = ref('')
// 目标文件夹：默认跟随 activeFolder，但可以在表单里独立切换
const uploadFolder = ref('')
const fileInputRef = ref(null)
const dirInputRef = ref(null)

// 批量（文件夹）模式：用户通过 webkitdirectory 选了整个目录
// 选中后切换 UI：隐藏单文件 title，列文件清单，提交按钮变"上传 N 份"
const batchFiles = ref([]) // [{ file: File, relPath: 'root/sub/leaf.png' }]
const batchRootName = ref('') // 选中的本地根目录名（如 'ART_DELIVERY_...'）
const batchProgress = ref({ done: 0, total: 0, failed: [] }) // 进度状态
// 单次上传请求并发上限：太大会触发浏览器并发连接上限 / 后端瞬时压力
const BATCH_CONCURRENCY = 4

// UI 状态
const uploading = ref(false)
const uploadError = ref('')
const opMessage = ref('') // 操作成功后短暂提示
let opTimer = null

// 当前是否在批量（文件夹）模式
const isBatchMode = computed(() => batchFiles.value.length > 0)

onMounted(() => {
  ensureKbLoaded()
})

// 当前模块允许的分类列表，从后端 modulesMap 拉
const categoriesOfActive = computed(() => {
  return kbStore.modulesMap[activeModule.value] || []
})

// 切换模块时，同步把 category / folder 锁回根，避免出现非法状态
function selectModule(modId) {
  activeModule.value = modId
  const cats = kbStore.modulesMap[modId] || []
  activeCategory.value = cats[0] || 'docs'
  activeFolder.value = ''
  fileQuery.value = ''
  resetUploadForm()
}

function selectCategory(cat) {
  activeCategory.value = cat
  activeFolder.value = ''
  resetUploadForm()
}

function selectFolder(path) {
  activeFolder.value = path || ''
  fileQuery.value = ''
  resetUploadForm()
}

// 当前分类下所有已注册文件夹（含多级）
const allFoldersOfCategory = computed(() =>
  getFoldersOf(activeModule.value, activeCategory.value)
)

// 当前列表：从全量 store 中过滤，匹配 module + category + 当前 folder
const categoryItems = computed(() =>
  kbStore.items.filter(
    (it) =>
      it.moduleId === activeModule.value &&
      it.category === activeCategory.value
  )
)

// 各知识模块搜索当前目录及其后代；未搜索时仍沿用原有的逐层文件浏览。
const itemsInScope = computed(() => categoryItems.value.filter((item) =>
  !activeFolder.value || item.folder === activeFolder.value
    || item.folder.startsWith(activeFolder.value + '/')
))
const searchTerm = computed(() => fileQuery.value.trim().toLowerCase())
const currentItems = computed(() => searchTerm.value
  ? itemsInScope.value.filter((item) =>
    [item.title, item.summary, item.filename, item.folder, ...item.tags]
      .join(' ').toLowerCase().includes(searchTerm.value))
  : categoryItems.value.filter((item) => item.folder === activeFolder.value)
)

// 主入口与子模块直接来自已导入文件，后续新增 Skill 时无需维护前端清单。
const skillEntries = computed(() => itemsInScope.value
  .filter((item) => /^SKILL\.md$/i.test(item.filename || ''))
  .filter((item) => !searchTerm.value
    || [item.title, item.summary, item.folder, ...item.tags].join(' ').toLowerCase().includes(searchTerm.value))
  .sort((left, right) => left.folder.localeCompare(right.folder))
)
const skillPackages = computed(() => allFoldersOfCategory.value
  .filter((folder) => !folder.path.includes('/'))
  .map((folder) => ({
    ...folder,
    entry: categoryItems.value.find((item) => item.folder === folder.path && /^SKILL\.md$/i.test(item.filename || '')),
    skillCount: categoryItems.value.filter((item) => /^SKILL\.md$/i.test(item.filename || '')
      && (item.folder === folder.path || item.folder.startsWith(folder.path + '/'))).length,
  }))
  .filter((pack) => pack.entry)
)

// 当前 folder 直接子文件夹（即父路径恰好等于 activeFolder）
const childFolders = computed(() => {
  const parent = activeFolder.value
  return allFoldersOfCategory.value.filter((f) => {
    if (parent === '') {
      // 根目录的"子文件夹" = path 中不含 / 的那些
      return !f.path.includes('/')
    }
    const prefix = parent + '/'
    if (!f.path.startsWith(prefix)) return false
    // 直接子级：去掉前缀后不再含 /
    return !f.path.slice(prefix.length).includes('/')
  })
})

// 总览已展示的技能包不再重复出现在文件夹区，其余公司资料仍可正常进入。
const visibleChildFolders = computed(() => {
  if (!isSkillModule.value || activeFolder.value) return childFolders.value
  const packagePaths = new Set(skillPackages.value.map((pack) => pack.path))
  return childFolders.value.filter((folder) => !packagePaths.has(folder.path))
})

// 面包屑：根目录 + 各父级
const breadcrumbs = computed(() => {
  const out = [{ label: '(根目录)', path: '' }]
  if (!activeFolder.value) return out
  const segs = activeFolder.value.split('/')
  let acc = ''
  for (const s of segs) {
    acc = acc ? `${acc}/${s}` : s
    out.push({ label: s, path: acc })
  }
  return out
})

// 各模块各分类的条目计数（统计含所有 folder 的全量）
function moduleCount(modId) {
  return kbStore.items.filter((it) => it.moduleId === modId).length
}

function categoryCount(modId, cat) {
  return kbStore.items.filter(
    (it) => it.moduleId === modId && it.category === cat
  ).length
}

// 单个 folder 的递归条目数（含子文件夹），用于侧栏角标
function folderItemCount(folder) {
  const prefix = folder.path + '/'
  return kbStore.items.filter(
    (it) =>
      it.moduleId === folder.moduleId &&
      it.category === folder.category &&
      (it.folder === folder.path || it.folder.startsWith(prefix))
  ).length
}

// ---- 文件夹增删 ----------------------------------------------------------

const newFolderName = ref('')
const newFolderDesc = ref('')
const folderError = ref('')
const creatingFolder = ref(false)
const showNewFolder = ref(false)

function openNewFolder() {
  showNewFolder.value = true
  newFolderName.value = ''
  newFolderDesc.value = ''
  folderError.value = ''
}

function cancelNewFolder() {
  showNewFolder.value = false
}

async function submitNewFolder() {
  const seg = newFolderName.value.trim()
  if (!seg) {
    folderError.value = '请输入文件夹名'
    return
  }
  if (seg.includes('/') || seg.includes('\\')) {
    folderError.value = '文件夹名不能包含斜杠'
    return
  }
  // 在 activeFolder 下创建子文件夹（activeFolder 为根时直接用 seg）
  const fullPath = activeFolder.value ? `${activeFolder.value}/${seg}` : seg
  if (fullPath.split('/').length > maxFolderDepth.value) {
    folderError.value = `当前模块最多支持 ${maxFolderDepth.value} 级文件夹`
    return
  }
  creatingFolder.value = true
  folderError.value = ''
  try {
    await apiCreateFolder(activeModule.value, activeCategory.value, {
      path: fullPath,
      desc: newFolderDesc.value.trim(),
    })
    await refreshKb()
    showNewFolder.value = false
    activeFolder.value = fullPath
    flashOpMessage('文件夹已创建')
  } catch (e) {
    folderError.value = e?.message || '创建失败'
  } finally {
    creatingFolder.value = false
  }
}

async function removeFolder(folder) {
  if (!confirm(`确认删除文件夹「${folder.name}」？\n该操作会一并删除其下全部子文件夹与文件，且无法恢复。`)) return
  try {
    await apiDeleteFolder(activeModule.value, activeCategory.value, folder.path)
    await refreshKb()
    flashOpMessage('文件夹已删除')
  } catch (e) {
    alert('删除失败：' + (e?.message || ''))
  }
}

// 文件大小友好显示
function formatSize(bytes) {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function onPickFile(e) {
  const f = e.target.files?.[0]
  if (!f) return
  // 选了单文件即退出批量模式，避免两份输入彼此打架
  batchFiles.value = []
  batchRootName.value = ''
  uploadFile.value = f
  // 自动用文件名（不含扩展名）填充标题
  if (!uploadTitle.value) {
    const stem = f.name.replace(/\.[^.]+$/, '')
    uploadTitle.value = stem
  }
  uploadError.value = ''
}

// 选了一个本机文件夹：input.webkitdirectory 把目录里所有文件（含子目录）作为 FileList 给我们
// 每个 file.webkitRelativePath 形如 'MyRoot/sub/leaf.png'
function onPickDirectory(e) {
  const files = Array.from(e.target.files || [])
  if (!files.length) return

  // 切回批量模式：清掉单文件残留
  uploadFile.value = null
  uploadTitle.value = ''

  // 提取本机根目录名（所有 file.webkitRelativePath 共享同一个根）
  const firstRel = files[0].webkitRelativePath || files[0].name
  const rootName = firstRel.includes('/') ? firstRel.split('/')[0] : ''
  batchRootName.value = rootName

  // 过滤明显应该忽略的文件（隐藏文件 / .DS_Store 等）
  const filtered = files
    .map((f) => ({
      file: f,
      relPath: f.webkitRelativePath || f.name,
    }))
    .filter((x) => {
      const name = x.relPath.split('/').pop() || ''
      // 跳过任何路径段为隐藏（以 . 开头）的文件
      if (x.relPath.split('/').some((seg) => seg.startsWith('.'))) return false
      // 系统垃圾
      if (['Thumbs.db'].includes(name)) return false
      return true
    })

  if (!filtered.length) {
    uploadError.value = '该文件夹下没有可上传的文件（隐藏文件已被忽略）'
    return
  }

  batchFiles.value = filtered
  batchProgress.value = { done: 0, total: 0, failed: [] }
  uploadError.value = ''
}

function resetUploadForm() {
  uploadFile.value = null
  uploadTitle.value = ''
  uploadSummary.value = ''
  uploadTags.value = ''
  // 目标文件夹默认跟随当前侧栏定位，便于"在这个目录下接着上传"的工作流
  uploadFolder.value = activeFolder.value
  uploadError.value = ''
  // 批量模式状态一并清空
  batchFiles.value = []
  batchRootName.value = ''
  batchProgress.value = { done: 0, total: 0, failed: [] }
  if (fileInputRef.value) fileInputRef.value.value = ''
  if (dirInputRef.value) dirInputRef.value.value = ''
}

function flashOpMessage(msg) {
  opMessage.value = msg
  if (opTimer) clearTimeout(opTimer)
  opTimer = setTimeout(() => (opMessage.value = ''), 2200)
}

// 解析共享标签：批量上传时所有文件套同一份 tags / summary
function parsedTags() {
  return uploadTags.value
    .replace(/，/g, ',')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
}

// 上传：单文件 / 批量两条分支
async function submitUpload() {
  if (isBatchMode.value) {
    return submitBatchUpload()
  }
  if (!uploadFile.value) {
    uploadError.value = '请先选择要上传的文件或文件夹'
    return
  }
  uploading.value = true
  uploadError.value = ''
  try {
    await apiUpload(activeModule.value, activeCategory.value, {
      file: uploadFile.value,
      title: uploadTitle.value.trim(),
      summary: uploadSummary.value.trim(),
      tags: parsedTags(),
      folder: uploadFolder.value,
    })
    await refreshKb()
    resetUploadForm()
    flashOpMessage('上传成功')
  } catch (e) {
    uploadError.value = e?.message || '上传失败'
  } finally {
    uploading.value = false
  }
}

// 把相对路径里的每段都按 _safe_folder_path 同款规则清洗，避免后端 400
// 后端允许：中英文 / 数字 / 下划线 / 连字符 / 点 / 空格；其它一律换成 _
function sanitizeFolderSegment(seg) {
  return seg.replace(/[^0-9A-Za-z_.\-一-龥 ]+/g, '_')
}

// 把 'root/sub/leaf.png' 拆成 ['root', 'sub']（去掉文件名段，保留目录段）
function dirSegmentsOf(relPath) {
  const parts = relPath.split('/')
  return parts.slice(0, parts.length - 1).map(sanitizeFolderSegment)
}

// 拼出一份 file 的目标后端 folder 路径
// 规则：uploadFolder + 本地根目录名 + 相对子目录（保留多级）
function targetFolderFor(relPath) {
  const segs = []
  if (uploadFolder.value) segs.push(uploadFolder.value)
  // 注意：dirSegmentsOf 已经把 root 也包含进来了，因为 webkitRelativePath
  // 第一段就是用户选中的本机根目录名
  segs.push(...dirSegmentsOf(relPath))
  return segs.filter(Boolean).join('/')
}

async function submitBatchUpload() {
  uploading.value = true
  uploadError.value = ''
  const all = batchFiles.value
  batchProgress.value = { done: 0, total: all.length, failed: [] }

  // 共享的元信息（批量上传场景下不一一填，留给用户在表单填一次）
  const sharedSummary = uploadSummary.value.trim()
  const sharedTags = parsedTags()

  // 简易并发池：循环 take 任务直到队列空
  let cursor = 0
  async function worker() {
    while (cursor < all.length) {
      const idx = cursor++
      const { file, relPath } = all[idx]
      try {
        await apiUpload(activeModule.value, activeCategory.value, {
          file,
          // 标题留空，让后端用 stem 作为 title
          title: '',
          summary: sharedSummary,
          tags: sharedTags,
          folder: targetFolderFor(relPath),
        })
        batchProgress.value.done++
      } catch (e) {
        batchProgress.value.failed.push({
          relPath,
          message: e?.message || '上传失败',
        })
        batchProgress.value.done++
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(BATCH_CONCURRENCY, all.length) },
    () => worker()
  )
  await Promise.all(workers)

  await refreshKb()
  uploading.value = false

  const failed = batchProgress.value.failed.length
  if (failed === 0) {
    resetUploadForm()
    flashOpMessage(`上传成功：共 ${all.length} 份`)
  } else {
    flashOpMessage(`已上传 ${all.length - failed} / ${all.length}，${failed} 份失败`)
    // 失败时不重置，让用户看到失败列表
  }
}

async function removeItem(item) {
  if (!confirm(`确认删除「${item.title}」？`)) return
  try {
    await apiDelete(item.moduleId, item.category, item.id)
    await refreshKb()
    flashOpMessage('已删除')
  } catch (e) {
    alert('删除失败：' + (e?.message || ''))
  }
}

// 下载：附带 download=1，触发浏览器另存为
function downloadItem(item) {
  const url = kbRawUrl(item.moduleId, item.category, item.id, { download: true })
  // 用隐式 <a download> 而非 window.open，避免新标签页直接渲染（PNG 会被预览掉）
  const a = document.createElement('a')
  a.href = url
  a.download = item.filename || ''
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

// 是否图片类型：优先 contentType，回退看扩展名
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i
function isImage(item) {
  if (item.contentType?.startsWith('image/')) return true
  return IMAGE_EXT_RE.test(item.filename || '')
}

// HTML 报告使用隔离的 iframe 阅读，保留排版、内嵌图片和章节目录。
function isHtml(item) {
  return item.contentType?.split(';')[0] === 'text/html'
    || /\.html?$/i.test(item.filename || '')
}

// 兼容标准 Markdown MIME 类型和常见 .md / .markdown 文件名。
function isMarkdown(item) {
  return item.contentType?.split(';')[0] === 'text/markdown'
    || /\.(md|markdown)$/i.test(item.filename || '')
}

// 只将可识别的文本与源码作为纯文本展示，避免二进制文件被浏览器误读。
const TEXT_EXT_RE = /\.(txt|json|jsonl|ya?ml|py|pyi|js|mjs|cjs|jsx|ts|tsx|vue|css|scss|sass|less|xml|toml|ini|cfg|conf|env|example|properties|csv|tsv|sh|bash|zsh|ps1|bat|cmd|java|kt|kts|c|h|cpp|hpp|cs|gd|sql|glsl|vert|frag|atlas|log)$/i
function isText(item) {
  return !isHtml(item) && !isImage(item) && (
    isMarkdown(item) || TEXT_EXT_RE.test(item.filename || '')
    || /^(Dockerfile|Makefile|LICENSE|NOTICE|\.gitignore|\.env(?:\..+)?)$/i.test(item.filename || '')
    || item.contentType?.startsWith('text/')
    || /^(application\/(?:json|yaml|x-yaml|javascript|xml))(?:;|$)/i.test(item.contentType || '')
  )
}

function canPreview(item) {
  return isImage(item) || isHtml(item) || isText(item)
}

// 拼 inline URL（缩略图 / lightbox 共用）
function inlineUrl(item) {
  return kbRawUrl(item.moduleId, item.category, item.id)
}

// Lightbox 浮层状态：null = 未打开
const previewItem = ref(null)
const previewContent = ref('')
const previewHtml = ref('')
const previewLoading = ref(false)
const previewError = ref('')
const previewMode = ref('read')
const previewHistory = ref([])
// 阅读态隐藏 Skill 的 YAML 头信息；源码态保留完整原文，便于查看实际配置。
const markdownHtml = computed(() => {
  const content = previewItem.value?.moduleId === 'skill'
    ? previewContent.value.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
    : previewContent.value
  return renderMarkdown(content, { resolveRelativeUrl: resolvePreviewAttachment })
})
let previewRequestId = 0
let previewController = null

// 以当前文档所在目录解析相对附件，禁止路径越过知识库分类根目录。
function resolvePreviewAttachment(url, image = false) {
  const item = previewItem.value
  if (!item) return ''
  let path
  try {
    path = decodeURIComponent(url.split(/[?#]/)[0])
  } catch {
    return ''
  }
  if (!path || /[:\\\u0000-\u001f]/.test(path) || path.startsWith('/')) return ''
  const segments = item.folder ? item.folder.split('/') : []
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      if (!segments.length) return ''
      segments.pop()
    } else {
      segments.push(segment)
    }
  }
  const targetPath = segments.join('/')
  const target = kbStore.items.find((candidate) => candidate.moduleId === item.moduleId
    && candidate.category === item.category
    && [candidate.folder, candidate.filename].filter(Boolean).join('/') === targetPath)
  return target && (!image || isImage(target)) ? inlineUrl(target) : ''
}

// HTML 参考页只做静态阅读：重写已入库的本地图片，移除脚本和可执行入口。
// srcdoc 与空 sandbox 保持独立来源，CSP 另外阻断远程请求和文档内脚本。
function prepareHtmlPreview(content) {
  const doc = new DOMParser().parseFromString(content, 'text/html')
  // 来源历史样图页把图片写在 DATA JSON 中，再靠脚本拼界面。只解析该已知
  // 数据段为静态图片，不求值 JavaScript，也不沿用文件内的事件与模板字符串。
  for (const script of doc.querySelectorAll('script')) {
    const dataMatch = script.textContent.match(/\bconst\s+DATA\s*=\s*(\[[\s\S]*?\])\s*,\s*PALETTES\s*=/)
    if (!dataMatch) continue
    try {
      const records = JSON.parse(dataMatch[1])
      if (!Array.isArray(records)) continue
      const gallery = doc.createElement('section')
      gallery.id = 'static-reference-gallery'
      const heading = doc.createElement('h2')
      heading.textContent = '历史样图（静态查看）'
      gallery.append(heading)
      for (const record of records) {
        const src = record?.preview || record?.thumbnail || record?.file
        if (typeof src !== 'string' || !/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(src)) continue
        const figure = doc.createElement('figure')
        figure.style.cssText = 'display:inline-block;vertical-align:top;width:min(100%,280px);margin:12px;padding:12px;border:1px solid #526879;border-radius:8px'
        const caption = doc.createElement('figcaption')
        caption.textContent = [record.region_name, record.style, record.style_name].filter((value) => typeof value === 'string').join(' · ')
        const img = doc.createElement('img')
        img.src = src
        img.alt = caption.textContent
        img.style.cssText = 'width:100%;height:auto;display:block;margin-top:10px'
        figure.append(caption, img)
        gallery.append(figure)
      }
      if (gallery.children.length > 1) (doc.querySelector('main') || doc.body).append(gallery)
    } catch { /* 非标准 JSON 保留原页面静态内容，绝不退回执行源脚本。 */ }
  }
  doc.querySelectorAll('script, iframe, object, embed, base, meta, link, form').forEach((element) => element.remove())
  doc.querySelectorAll('img:not([src])').forEach((element) => element.remove())
  const imageUrl = (value) => {
    if (/^data:image\/(?:png|jpe?g|gif|webp|avif);/i.test(value)) return value
    const resolved = resolvePreviewAttachment(value, true)
    return resolved ? new URL(resolved, window.location.origin).href : ''
  }
  const rewriteCss = (value) => value.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_, quote, path) => {
    const resolved = imageUrl(path)
    return resolved ? `url("${resolved}")` : 'none'
  })
  for (const element of doc.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      if (/^on/i.test(attribute.name) || ['srcdoc', 'srcset', 'action', 'formaction', 'autofocus', 'ping'].includes(attribute.name)) element.removeAttribute(attribute.name)
    }
    if (element.hasAttribute('src')) {
      const resolved = element.tagName === 'IMG' ? imageUrl(element.getAttribute('src')) : ''
      if (resolved) element.setAttribute('src', resolved)
      else element.removeAttribute('src')
    }
    if (element.hasAttribute('href')) {
      const value = element.getAttribute('href')
      if (!value.startsWith('#')) element.removeAttribute('href')
    }
    if (element.hasAttribute('style')) element.setAttribute('style', rewriteCss(element.getAttribute('style')))
    if (element.tagName === 'STYLE') element.textContent = rewriteCss(element.textContent)
  }
  const policy = doc.createElement('meta')
  policy.setAttribute('http-equiv', 'Content-Security-Policy')
  policy.content = `default-src 'none'; img-src ${window.location.origin}/api/knowledge/ data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`
  doc.head.prepend(policy)
  return '<!doctype html>\n' + doc.documentElement.outerHTML
}

// 同模块的附件在阅读窗内打开；不支持预览的文件使用已有下载入口。
function onMarkdownClick(event) {
  const anchor = event.target.closest('a')
  const href = anchor?.getAttribute('href')
  if (!href?.startsWith('/api/knowledge/')) return
  const current = previewItem.value
  const target = kbStore.items.find((item) => item.moduleId === current?.moduleId
    && item.category === current.category && inlineUrl(item) === href)
  if (!target) return
  event.preventDefault()
  if (canPreview(target)) {
    previewHistory.value.push(current)
    openPreview(target)
  } else downloadItem(target)
}

function backPreview() {
  const previous = previewHistory.value.pop()
  if (previous) openPreview(previous)
}

async function openPreview(item) {
  previewController?.abort()
  const requestId = ++previewRequestId
  previewItem.value = item
  previewContent.value = ''
  previewHtml.value = ''
  previewError.value = ''
  previewMode.value = 'read'
  previewLoading.value = isText(item) || isHtml(item)
  if (!previewLoading.value) return
  previewController = new AbortController()

  try {
    // 美术 HTML 研究页可能内嵌图片，给予独立上限；纯文本仍限制为 2 MB。
    const previewLimit = (isHtml(item) ? 20 : 2) * 1024 * 1024
    if (item.size > previewLimit) throw new Error('文件较大，请下载后查看完整内容。')
    const response = await apiFetch(inlineUrl(item), { signal: previewController.signal })
    if (!response.ok) throw new Error(`读取失败（${response.status}）`)
    const content = await response.text()
    if (requestId === previewRequestId) {
      if (isHtml(item)) previewHtml.value = prepareHtmlPreview(content)
      else previewContent.value = content
    }
  } catch (error) {
    if (requestId === previewRequestId && error.name !== 'AbortError') {
      previewError.value = error?.message || '文件读取失败，请下载后查看。'
    }
  } finally {
    if (requestId === previewRequestId) previewLoading.value = false
  }
}

function closePreview() {
  previewRequestId += 1
  previewController?.abort()
  previewItem.value = null
  previewContent.value = ''
  previewHtml.value = ''
  previewHistory.value = []
}

onBeforeUnmount(() => {
  previewController?.abort()
  if (opTimer) clearTimeout(opTimer)
})
</script>

<template>
  <div class="kb-view">
    <header class="topbar">
      <button class="back" @click="$emit('navigate', 'home')">← 返回主界面</button>
      <div class="topbar-title">
        <span class="title-icon">📚</span>
        <span class="title-text">知识库管理</span>
        <span class="title-sub">所有 Agent 模块共享的物料与文档沉淀</span>
      </div>
      <button v-if="!isReferenceModule" class="refresh" :disabled="kbStore.loading" @click="refreshKb()">
        {{ kbStore.loading ? '刷新中…' : '🔄 刷新' }}
      </button>
    </header>

    <div v-if="opMessage" class="op-toast">{{ opMessage }}</div>

    <main class="main">
      <!-- 左侧：模块 + 分类导航 -->
      <aside class="sidebar">
        <div
          v-for="mod in KB_MODULES"
          :key="mod.id"
          class="module-block"
          :class="{ active: activeModule === mod.id }"
        >
          <button
            class="module-head"
            :style="
              activeModule === mod.id
                ? { borderColor: mod.color, color: mod.color }
                : null
            "
            type="button"
            @click="selectModule(mod.id)"
          >
            <span class="module-icon">{{ mod.icon }}</span>
            <span class="module-name">{{ mod.name }}</span>
            <span class="module-count">{{ moduleCount(mod.id) }}</span>
          </button>
          <div v-if="activeModule === mod.id" class="cat-list">
            <button
              v-for="cat in kbStore.modulesMap[mod.id] || []"
              :key="cat"
              class="cat-item"
              :class="{ active: activeCategory === cat }"
              type="button"
              @click="selectCategory(cat)"
            >
              <span class="cat-name">{{ getCategoryLabel(cat) }}</span>
              <span class="cat-count">{{ categoryCount(mod.id, cat) }}</span>
            </button>
          </div>
        </div>
        <div class="module-block" :class="{ active: isReferenceModule }">
          <button class="module-head" :class="{ 'reference-tab-active': isReferenceModule }" type="button" @click="selectModule('reference-games')">
            <span class="module-icon">🕹️</span><span class="module-name">公司游戏参考</span><span class="reference-readonly">只读</span>
          </button>
        </div>
      </aside>

      <!-- 右侧：上传 + 列表 -->
      <section class="content">
        <ReferenceGameLibrary v-if="isReferenceModule" />
        <template v-else>
        <!-- 面包屑 + 文件夹操作 -->
        <div class="folder-bar">
          <div class="crumbs-row">
            <span class="crumb-label">📁 当前位置：</span>
            <template v-for="(b, i) in breadcrumbs" :key="b.path">
              <button
                class="crumb-btn"
                :class="{ active: b.path === activeFolder }"
                type="button"
                @click="selectFolder(b.path)"
              >
                {{ b.label }}
              </button>
              <span v-if="i < breadcrumbs.length - 1" class="crumb-sep">/</span>
            </template>
          </div>
          <div class="folder-actions">
            <button class="ghost sm" type="button" @click="openNewFolder">
              + 新建文件夹
            </button>
          </div>
        </div>

        <!-- 技能包入口使用导入的中文标题，资料仍保留原有目录结构供逐层查看。 -->
        <div v-if="isSkillModule" class="card skill-overview">
          <div class="skill-overview-head">
            <div class="card-head">
              <strong>{{ activeFolder ? 'Skill 文档入口' : 'Skill 总览' }}</strong>
              <span class="card-sub">
                {{ skillPackages.length }} 个技能包 ·
                {{ categoryItems.filter((item) => /^SKILL\.md$/i.test(item.filename || '')).length }} 份 Skill 文档
                · 查看工作流程、参考资料和配套工具
              </span>
            </div>
            <label class="skill-search">
              <span class="card-sub">{{ activeFolder ? '搜索当前目录及子目录' : '搜索全部 Skill 资料' }}</span>
              <input v-model="fileQuery" class="text-input" type="search" placeholder="技能名称、用途、文件名或路径" />
            </label>
          </div>
          <details v-if="skillDirectory && !activeFolder" class="skill-source-sync">
            <summary>任务可用 Skill · 分类、引擎与 Token 估算</summary>
            <p v-if="skillDirectory.state.error" role="alert">{{ skillDirectory.state.error }}</p>
            <p v-else-if="skillDirectory.state.loading">正在加载目录…</p>
            <WorkflowSkillCatalog v-else :skills="skillDirectory.state.data || []" />
          </details>
          <section class="skill-source-sync" aria-label="Skill 来源同步">
            <div class="skill-sync-heading">
              <div><strong>来源资料同步</strong><p class="card-sub">检查工程与公司 Skill 的新增、更新，核对后同步到知识库。</p></div>
              <button class="ghost sm" type="button" :disabled="syncChecking || syncApplying" @click="checkSourceUpdates()">{{ syncChecking ? '正在检查…' : '检查来源更新' }}</button>
            </div>
            <p v-if="syncError" class="upload-error" role="alert">{{ syncError }}</p>
            <div v-if="syncResult" class="skill-sync-result" role="status">
              <strong>同步完成：新增 {{ syncResult.counts?.added || 0 }} 份，更新 {{ syncResult.counts?.updated || 0 }} 份。</strong>
              <p v-if="syncResult.summary">当前 {{ syncResult.summary.skill_entries }} 个技能入口 / {{ syncResult.summary.files }} 份文件。</p>
              <details><summary>查看同步记录</summary><p>操作编号：{{ syncResult.operation_id }}</p><p v-if="syncResult.backup_path">备份目录：{{ syncResult.backup_path }}</p></details>
            </div>
            <template v-if="syncPlan">
              <p class="skill-sync-counts">新增 {{ syncPlan.counts?.added || 0 }} · 更新 {{ syncPlan.counts?.updated || 0 }} · 一致 {{ syncPlan.counts?.unchanged || 0 }} · 保持删除 {{ syncPlan.counts?.deleted_skipped || 0 }} · 冲突 {{ syncPlan.counts?.conflicts || 0 }}</p>
              <details v-if="changedSourceFiles.length" class="skill-sync-files" open>
                <summary>查看变更文件（{{ changedSourceFiles.length }}）</summary>
                <ul><li v-for="file in changedSourceFiles" :key="file.source || file.path"><span class="row-tag" :class="{ 'sync-conflict': ['conflict', 'conflicts'].includes(file.status) }">{{ sourceStatusLabel(file.status) }}</span><code>{{ file.path }}</code><small v-if="file.origin">来源：{{ file.origin }}</small><small v-if="file.reason">{{ file.reason }}</small></li></ul>
              </details>
              <p v-if="syncPlan.counts?.conflicts" class="upload-error">存在来源或路径冲突，请先处理列表中的冲突，再重新检查。当前计划不会写入。</p>
              <p v-if="syncPlan.counts?.deleted_skipped" class="card-sub">知识库中已删除的文件保持删除，本次同步不会恢复。</p>
              <div v-if="syncPendingCount" class="skill-sync-actions"><label>同步说明<input v-model="syncReason" class="text-input" maxlength="500" placeholder="填写这次更新的原因" :disabled="syncApplying" /></label><button class="primary" type="button" :disabled="syncBlocked" @click="applySourceUpdates">{{ syncApplying ? '正在同步…' : `同步 ${syncPendingCount} 份文件` }}</button></div>
              <p v-else-if="!syncPlan.counts?.conflicts" class="card-sub">目前没有待同步的新增或更新。</p>
            </template>
          </section>
          <div v-if="!activeFolder && !searchTerm" class="skill-package-grid">
            <article v-for="pack in skillPackages" :key="pack.path" class="skill-package">
              <strong>{{ pack.entry?.title || pack.name }}</strong>
              <span class="skill-package-name">{{ pack.name }}</span>
              <p>{{ pack.desc || pack.entry?.summary || '查看技能说明与配套资料' }}</p>
              <span class="card-sub">{{ pack.skillCount }} 份 Skill 文档 · {{ folderItemCount(pack) }} 份文件</span>
              <div class="skill-package-actions">
                <button v-if="pack.entry" class="ghost sm" type="button" @click="openPreview(pack.entry)">查看 Skill</button>
                <button class="ghost sm" type="button" @click="selectFolder(pack.path)">浏览资料 →</button>
              </div>
            </article>
          </div>
          <details v-if="skillEntries.length" class="skill-entry-list" :open="Boolean(activeFolder || searchTerm)">
            <summary>主入口与子模块（{{ skillEntries.length }}）</summary>
            <div class="skill-entry" v-for="entry in skillEntries" :key="entry.id">
              <button class="skill-entry-title" type="button" @click="openPreview(entry)">{{ entry.title }}</button>
              <span class="row-tag">{{ entry.folder.includes('/') ? '子模块' : '主入口' }}</span>
              <button class="skill-entry-path" type="button" @click="selectFolder(entry.folder)" :title="entry.folder">{{ entry.folder }}</button>
            </div>
          </details>
          <div v-if="!skillPackages.length && !kbStore.loading" class="card-sub">暂无技能包，可上传整个 Skill 文件夹。</div>
        </div>
        <div v-else class="card">
          <label class="skill-search"><span class="card-sub">{{ activeFolder ? '搜索当前目录及子目录' : '搜索本分类资料' }}</span><input v-model="fileQuery" class="text-input" type="search" placeholder="资料名称、用途、文件名或路径" /></label>
        </div>

        <!-- 新建文件夹表单（行内展开） -->
        <div v-if="showNewFolder" class="card folder-form">
          <div class="card-head">
            <strong>
              在「{{ activeFolder || '(根目录)' }}」下新建文件夹
            </strong>
            <span class="card-sub">最多 {{ maxFolderDepth }} 级深度，名字仅允许字母 / 数字 / 下划线 / 中文 / 短横</span>
          </div>
          <div class="form-grid">
            <label class="field">
              <span>文件夹名</span>
              <input
                v-model="newFolderName"
                class="text-input"
                placeholder="例如：character"
              />
            </label>
            <label class="field full">
              <span>描述（会带进提示词，便于模型理解用途）</span>
              <textarea
                v-model="newFolderDesc"
                class="text-input"
                rows="2"
                placeholder="例如：项目内所有角色立绘草图与定稿"
              />
            </label>
          </div>
          <div class="upload-actions">
            <span v-if="folderError" class="upload-error">⚠ {{ folderError }}</span>
            <button class="ghost" type="button" @click="cancelNewFolder">取消</button>
            <button
              class="primary"
              type="button"
              :disabled="creatingFolder || !newFolderName.trim()"
              @click="submitNewFolder"
            >
              {{ creatingFolder ? '创建中…' : '✓ 创建' }}
            </button>
          </div>
        </div>

        <!-- 子文件夹卡片列表 -->
        <div v-if="visibleChildFolders.length" class="card folders-card">
          <div class="card-head">
            <strong>文件夹</strong>
            <span class="card-sub">点击进入；引用 Agent 时也可整目录选中</span>
          </div>
          <div class="folder-grid">
            <div
              v-for="f in visibleChildFolders"
              :key="f.path"
              class="folder-tile"
            >
              <button
                class="folder-main"
                type="button"
                @click="selectFolder(f.path)"
              >
                <span class="folder-icon">📁</span>
                <span class="folder-body">
                  <strong>{{ f.name }}</strong>
                  <span class="folder-meta">
                    {{ folderItemCount(f) }} 份文件
                  </span>
                  <span v-if="f.desc" class="folder-desc">{{ f.desc }}</span>
                </span>
              </button>
              <button
                class="folder-x"
                type="button"
                title="删除文件夹（连同其下所有子文件夹与文件）"
                @click="removeFolder(f)"
              >
                ×
              </button>
            </div>
          </div>
        </div>

        <!-- 上传表单 -->
        <div class="card upload-card">
          <div class="card-head">
            <strong>
              上传到 {{ getKbModuleMeta(activeModule).name }} ·
              {{ getCategoryLabel(activeCategory) }}
              <span class="upload-loc">/ {{ uploadFolder || '(根目录)' }}</span>
            </strong>
            <span class="card-sub">支持文档、图片、视频等任意格式（单文件 ≤ 50MB）</span>
          </div>

          <div class="upload-row">
            <!-- 单文件选择 -->
            <label class="file-input-label">
              <input
                ref="fileInputRef"
                type="file"
                class="file-input"
                @change="onPickFile"
              />
              <span class="file-btn">
                {{ uploadFile ? '✏ 重新选择' : '📄 选择文件' }}
              </span>
            </label>
            <!-- 整目录选择：浏览器原生 webkitdirectory，会展平给我们一份 FileList -->
            <label class="file-input-label">
              <input
                ref="dirInputRef"
                type="file"
                class="file-input"
                webkitdirectory
                directory
                multiple
                @change="onPickDirectory"
              />
              <span class="file-btn">
                {{ isBatchMode ? '✏ 重新选择目录' : '📁 选择整个文件夹' }}
              </span>
            </label>
            <span v-if="uploadFile" class="file-meta">
              {{ uploadFile.name }} · {{ formatSize(uploadFile.size) }}
            </span>
            <span v-else-if="isBatchMode" class="file-meta">
              「{{ batchRootName || '(目录)' }}」共 {{ batchFiles.length }} 份文件
            </span>
            <span v-else class="file-placeholder">未选择</span>
          </div>

          <!-- 批量模式：列文件清单 + 进度 + 失败列表 -->
          <div v-if="isBatchMode" class="batch-panel">
            <div class="batch-summary">
              将上传到
              <strong>
                {{ uploadFolder || '(根目录)' }}/{{ batchRootName }}/…
              </strong>
              （保留本机目录结构）
            </div>
            <details class="batch-files">
              <summary>查看文件清单（{{ batchFiles.length }} 份）</summary>
              <ul>
                <li v-for="x in batchFiles.slice(0, 200)" :key="x.relPath">
                  {{ x.relPath }}
                  <span class="batch-size">{{ formatSize(x.file.size) }}</span>
                </li>
                <li v-if="batchFiles.length > 200" class="batch-more">
                  …还有 {{ batchFiles.length - 200 }} 份未展开
                </li>
              </ul>
            </details>
            <div v-if="uploading || batchProgress.total" class="batch-progress">
              进度：{{ batchProgress.done }} / {{ batchProgress.total }}
              <span v-if="batchProgress.failed.length" class="batch-failed-num">
                · {{ batchProgress.failed.length }} 份失败
              </span>
            </div>
            <details
              v-if="batchProgress.failed.length"
              class="batch-failed-list"
            >
              <summary>失败列表</summary>
              <ul>
                <li v-for="(f, i) in batchProgress.failed" :key="i">
                  {{ f.relPath }} — {{ f.message }}
                </li>
              </ul>
            </details>
          </div>

          <div class="form-grid">
            <label class="field">
              <span>目标文件夹</span>
              <select v-model="uploadFolder" class="text-input">
                <option value="">(根目录)</option>
                <option
                  v-for="f in allFoldersOfCategory"
                  :key="f.path"
                  :value="f.path"
                >
                  {{ f.path }}{{ f.desc ? ' — ' + f.desc : '' }}
                </option>
              </select>
            </label>
            <!-- 单文件模式才显示标题输入；批量模式下用每份文件的 stem 作为 title -->
            <label v-if="!isBatchMode" class="field">
              <span>标题</span>
              <input
                v-model="uploadTitle"
                class="text-input"
                placeholder="留空时使用文件名"
              />
            </label>
            <label class="field">
              <span>标签（逗号分隔）{{ isBatchMode ? '· 全部文件共享' : '' }}</span>
              <input
                v-model="uploadTags"
                class="text-input"
                placeholder="例如：UI,角色,SOP"
              />
            </label>
            <label class="field full">
              <span>摘要 / 描述{{ isBatchMode ? '· 全部文件共享' : '' }}</span>
              <textarea
                v-model="uploadSummary"
                class="text-input"
                rows="2"
                placeholder="一句话说明这份资料的用途，便于 RAG 检索"
              />
            </label>
          </div>

          <div class="upload-actions">
            <span v-if="uploadError" class="upload-error">⚠ {{ uploadError }}</span>
            <button class="ghost" type="button" @click="resetUploadForm">清空</button>
            <button
              class="primary"
              type="button"
              :disabled="uploading || (!uploadFile && !isBatchMode)"
              @click="submitUpload"
            >
              <template v-if="uploading">
                {{ isBatchMode
                  ? `上传中 ${batchProgress.done}/${batchProgress.total}…`
                  : '上传中…' }}
              </template>
              <template v-else-if="isBatchMode">
                ⬆ 上传 {{ batchFiles.length }} 份
              </template>
              <template v-else>⬆ 上传</template>
            </button>
          </div>
        </div>

        <!-- 列表 -->
        <div class="card list-card">
          <div class="card-head">
            <strong>已沉淀条目</strong>
            <span class="card-sub">
              {{ searchTerm ? `搜索结果共 ${currentItems.length} 条（含子文件夹）` : `当前位置共 ${currentItems.length} 条（不含子文件夹）` }}
            </span>
          </div>

          <div v-if="kbStore.error" class="list-empty">⚠ {{ kbStore.error }}</div>
          <div v-else-if="kbStore.loading && !kbStore.loaded" class="list-empty">
            正在加载…
          </div>
          <div v-else-if="!currentItems.length" class="list-empty">
            {{ searchTerm ? '没有匹配的资料，请更换关键词。' : (isSkillModule && !activeFolder && skillPackages.length ? '请从上方技能包进入，查看 Skill 文档及配套资料。' : '当前目录暂无文件，可进入子文件夹或上传资料。') }}
          </div>

          <div v-else class="list">
            <div v-for="item in currentItems" :key="item.id" class="row">
              <!-- 图片：展示缩略图，点击放大；非图片：展示文件类型图标 -->
              <button
                v-if="isImage(item)"
                class="row-thumb thumb-img"
                type="button"
                title="点击放大查看"
                @click="openPreview(item)"
              >
                <img :src="inlineUrl(item)" :alt="item.title" loading="lazy" />
              </button>
              <div v-else class="row-thumb thumb-icon">📄</div>

              <div class="row-main">
                <div class="row-title">
                  <span
                    class="row-mod"
                    :style="{
                      color: getKbModuleMeta(item.moduleId).color,
                      borderColor: getKbModuleMeta(item.moduleId).color,
                    }"
                  >
                    {{ getKbModuleMeta(item.moduleId).name }} ·
                    {{ getCategoryLabel(item.category) }}
                  </span>
                  <button v-if="canPreview(item)" class="row-title-button" type="button" @click="openPreview(item)">{{ item.title }}</button>
                  <strong v-else>{{ item.title }}</strong>
                </div>
                <div v-if="item.summary" class="row-summary">{{ item.summary }}</div>
                <div class="row-foot">
                  <span class="row-file">📎 {{ item.filename }}</span>
                  <button v-if="searchTerm" class="skill-entry-path" type="button" @click="selectFolder(item.folder)">{{ item.folder || '(根目录)' }}</button>
                  <span class="row-size">{{ formatSize(item.size) }}</span>
                  <span v-for="tag in item.tags" :key="tag" class="row-tag">
                    #{{ tag }}
                  </span>
                  <span class="row-time">更新 {{ item.updatedAt }}</span>
                </div>
              </div>
              <div class="row-actions">
                <button
                  v-if="canPreview(item)"
                  class="ghost sm"
                  type="button"
                  @click="openPreview(item)"
                >
                  预览
                </button>
                <button class="ghost sm" type="button" @click="downloadItem(item)">
                  下载
                </button>
                <button class="danger sm" type="button" @click="removeItem(item)">
                  删除
                </button>
              </div>
            </div>
          </div>
        </div>
        </template>
      </section>
    </main>

    <!-- HTML 使用隔离沙箱；Markdown 经过转义后以安全的阅读 HTML 展示。 -->
    <Teleport to="body">
      <div v-if="previewItem" class="lb-overlay" @click.self="closePreview">
        <div class="lb-frame">
          <header class="lb-head">
            <strong>{{ previewItem.title }}</strong>
            <span class="lb-sub">
              {{ previewItem.filename }} · {{ formatSize(previewItem.size) }}
            </span>
            <button v-if="previewHistory.length" class="ghost sm" type="button" @click="backPreview">← 返回文档</button>
            <div v-if="isMarkdown(previewItem)" class="preview-mode">
              <button class="ghost sm" :class="{ selected: previewMode === 'read' }" type="button" @click="previewMode = 'read'">阅读</button>
              <button class="ghost sm" :class="{ selected: previewMode === 'source' }" type="button" @click="previewMode = 'source'">源码</button>
            </div>
            <button class="lb-close" type="button" @click="closePreview">×</button>
          </header>
          <div class="lb-body">
            <template v-if="isHtml(previewItem)">
              <div v-if="previewLoading" class="markdown-preview-state">正在加载静态预览…</div>
              <div v-else-if="previewError" class="markdown-preview-state markdown-preview-error">{{ previewError }}</div>
              <iframe v-else class="report-preview" :srcdoc="previewHtml" :title="previewItem.title" sandbox="" />
            </template>
            <div v-else-if="isText(previewItem)" :key="previewItem.id" class="markdown-preview-scroll" :class="{ 'source-preview-scroll': !isMarkdown(previewItem) || previewMode === 'source' }">
              <div v-if="previewLoading" class="markdown-preview-state">正在加载文件…</div>
              <div v-else-if="previewError" class="markdown-preview-state markdown-preview-error">
                {{ previewError }}
              </div>
              <article v-else-if="isMarkdown(previewItem) && previewMode === 'read'" class="markdown-preview" v-html="markdownHtml" @click="onMarkdownClick" />
              <pre v-else class="source-preview"><code>{{ previewContent }}</code></pre>
            </div>
            <img v-else :src="inlineUrl(previewItem)" :alt="previewItem.title" />
          </div>
          <footer class="lb-foot">
            <span v-if="isHtml(previewItem)" class="card-sub">静态预览；交互脚本未执行，可下载原文件。</span>
            <button class="ghost sm" type="button" @click="downloadItem(previewItem)">
              {{ isImage(previewItem) ? '下载原图' : '下载文件' }}
            </button>
            <button class="ghost sm" type="button" @click="closePreview">关闭</button>
          </footer>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.kb-view {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-primary);
}

.topbar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 28px;
  border-bottom: 1.5px solid var(--border-color);
  background: var(--bg-secondary);
}

.back,
.refresh {
  padding: 7px 14px;
  background: var(--bg-card);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: 13px;
  transition: all 0.15s;
}

.back:hover,
.refresh:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-hover);
}

.refresh:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.topbar-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex: 1;
}

.title-icon {
  font-size: 20px;
}

.title-text {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
}

.title-sub {
  font-size: 12px;
  color: var(--text-tertiary);
}

.op-toast {
  position: fixed;
  top: 78px;
  right: 28px;
  padding: 8px 16px;
  background: rgba(63, 185, 80, 0.18);
  color: var(--accent-green);
  border: 1px solid rgba(63, 185, 80, 0.45);
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 500;
  z-index: 30;
}

.main {
  flex: 1;
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 0;
  min-height: 0;
}

/* 左侧导航 */
.sidebar {
  border-right: 1.5px solid var(--border-color);
  background: var(--bg-secondary);
  padding: 16px 12px;
  overflow-y: auto;
}

.module-block {
  margin-bottom: 8px;
}

.module-head {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  transition: all 0.15s;
}

.module-head:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.module-block.active .module-head {
  background: var(--bg-tertiary);
}

.module-icon {
  font-size: 14px;
}

.module-name {
  flex: 1;
}

.module-count {
  font-size: 11px;
  color: var(--text-tertiary);
  background: var(--bg-tertiary);
  padding: 1px 7px;
  border-radius: 999px;
}

.cat-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
  padding-left: 14px;
}

.cat-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  transition: all 0.12s;
}

.cat-item:hover {
  background: var(--bg-card);
  color: var(--text-primary);
}

.cat-item.active {
  background: rgba(88, 166, 255, 0.08);
  border-color: rgba(88, 166, 255, 0.4);
  color: var(--accent-blue);
  border-left: 3px solid var(--accent-blue);
  padding-left: 9px;
}

.cat-count {
  font-size: 10px;
  color: var(--text-tertiary);
  background: var(--bg-card);
  padding: 0 6px;
  border-radius: 999px;
}

/* 右侧内容 */
.content {
  min-width: 0;
  padding: 20px 28px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  overflow-y: auto;
}

.card {
  background: var(--bg-secondary);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.card-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* 面包屑栏 */
.folder-bar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
}

.crumbs-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
}

.crumb-label {
  font-size: 12px;
  color: var(--text-tertiary);
  margin-right: 4px;
}

.crumb-btn {
  padding: 3px 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: 12px;
  transition: all 0.12s;
}

.crumb-btn:hover {
  background: var(--bg-card);
  color: var(--text-primary);
}

.crumb-btn.active {
  background: rgba(88, 166, 255, 0.12);
  color: var(--accent-blue);
  border-color: rgba(88, 166, 255, 0.4);
}

.crumb-sep {
  color: var(--text-tertiary);
  font-size: 11px;
}

.folder-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

/* 子文件夹卡片 */
.folder-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}

.folder-tile {
  position: relative;
  display: flex;
}

.folder-main {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: var(--bg-card);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-md);
  text-align: left;
  transition: all 0.15s;
}

.folder-main:hover {
  background: var(--bg-hover);
  border-color: var(--accent-blue);
}

.folder-icon {
  font-size: 24px;
  flex-shrink: 0;
}

.folder-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.folder-body strong {
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 600;
  word-break: break-all;
}

.folder-meta {
  font-size: 11px;
  color: var(--text-tertiary);
}

.folder-desc {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 2px;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.folder-x {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  color: var(--text-tertiary);
  font-size: 14px;
  line-height: 1;
}

.folder-x:hover {
  background: rgba(248, 81, 73, 0.15);
  color: var(--accent-red, #f85149);
  border-color: rgba(248, 81, 73, 0.4);
}

.folder-form {
  border-color: rgba(88, 166, 255, 0.4);
}

.upload-loc {
  color: var(--text-tertiary);
  font-weight: 400;
  margin-left: 4px;
  font-size: 13px;
}

/* 批量上传面板：在选择文件夹后展示文件清单与进度 */
.batch-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(88, 166, 255, 0.06);
  border: 1px solid rgba(88, 166, 255, 0.25);
  border-radius: var(--radius-md);
  font-size: 12px;
  color: var(--text-secondary);
}

.batch-summary strong {
  color: var(--accent-blue);
  word-break: break-all;
}

.batch-files,
.batch-failed-list {
  font-size: 11px;
}

.batch-files summary,
.batch-failed-list summary {
  cursor: pointer;
  color: var(--text-tertiary);
  user-select: none;
}

.batch-files ul,
.batch-failed-list ul {
  margin: 6px 0 0;
  padding-left: 18px;
  max-height: 180px;
  overflow-y: auto;
}

.batch-files li,
.batch-failed-list li {
  line-height: 1.5;
  word-break: break-all;
}

.batch-size {
  color: var(--text-tertiary);
  margin-left: 6px;
  font-size: 10px;
}

.batch-more {
  color: var(--text-tertiary);
  list-style: none;
}

.batch-progress {
  font-weight: 500;
  color: var(--text-primary);
}

.batch-failed-num {
  color: var(--accent-red, #f85149);
  font-weight: 500;
  margin-left: 6px;
}

.batch-failed-list li {
  color: var(--accent-red, #f85149);
}

.card-head strong {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.card-sub {
  font-size: 12px;
  color: var(--text-tertiary);
}

/* Skill 总览沿用知识库卡片，只补充技能用途与文档快捷入口。 */
.reference-readonly { margin-left: auto; font-size: 10px; color: var(--text-tertiary); }
.reference-tab-active { border-color: #56c7bc; color: #56c7bc; }
.skill-source-sync { padding: 14px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); }
.skill-sync-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.skill-sync-heading strong { font-size: 13px; }
.skill-sync-heading p { margin: 6px 0 0; line-height: 1.6; }
.skill-sync-counts { font-size: 12px; line-height: 1.8; color: var(--text-secondary); margin: 12px 0; }
.skill-sync-files { font-size: 12px; color: var(--text-secondary); }
.skill-sync-files summary,.skill-sync-result summary { cursor: pointer; }
.skill-sync-files ul { max-height: 270px; overflow-y: auto; padding: 0; margin: 10px 0; list-style: none; }
.skill-sync-files li { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; padding: 8px 0; border-top: 1px solid var(--border-color); }
.skill-sync-files code { overflow-wrap: anywhere; flex: 1; min-width: 150px; font-size: 11px; }
.skill-sync-files small { flex-basis: 100%; color: var(--text-tertiary); }
.skill-sync-files .sync-conflict { color: #cf775b; }
.skill-sync-actions { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; margin-top: 14px; }
.skill-sync-actions label { flex: 1; min-width: 180px; color: var(--text-secondary); font-size: 12px; display: flex; flex-direction: column; gap: 6px; }
.skill-sync-result { padding: 10px 12px; margin-top: 12px; border-radius: 6px; background: #3fb95012; color: var(--text-secondary); font-size: 12px; line-height: 1.8; overflow-wrap: anywhere; }
.skill-sync-result details { margin-top: 6px; }
.skill-overview-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
}

.skill-search {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: min(100%, 320px);
}

.skill-package-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 12px;
}

.skill-package {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 16px;
  min-width: 0;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--bg-card);
}

.skill-package > strong {
  font-size: 14px;
  color: var(--text-primary);
}

.skill-package-name {
  font-size: 11px;
  color: var(--text-tertiary);
  overflow-wrap: anywhere;
}

.skill-package p {
  margin: 0;
  flex: 1;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.skill-package-actions {
  display: flex;
  gap: 8px;
  margin-top: 5px;
}

.skill-entry-list summary {
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 13px;
  padding: 8px 0;
}

.skill-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 0;
  flex-wrap: wrap;
  border-top: 1px solid var(--border-color);
}

.skill-entry-title,
.row-title-button {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
}

.skill-entry-title:hover,
.row-title-button:hover {
  color: var(--accent-blue);
  text-decoration: underline;
}

.skill-entry-path {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 11px;
  overflow-wrap: anywhere;
  text-align: left;
}

.skill-entry-path:hover {
  color: var(--accent-blue);
}

/* 上传表单 */
.upload-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.file-input-label {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  user-select: none;
}

.file-input {
  display: none;
}

.file-btn {
  padding: 8px 14px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  font-size: 12px;
  color: var(--text-primary);
  transition: all 0.15s;
}

.file-input-label:hover .file-btn {
  border-color: var(--accent-blue);
  color: var(--accent-blue);
}

.file-meta {
  font-size: 12px;
  color: var(--text-secondary);
  word-break: break-all;
}

.file-placeholder {
  font-size: 12px;
  color: var(--text-tertiary);
}

.form-grid {
  display: grid;
  /* 长目录选项不能成为列的最小宽度，表单始终在当前卡片内布局。 */
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

.field.full {
  grid-column: 1 / -1;
}

.text-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding: 7px 10px;
  background: var(--bg-card);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-size: 13px;
  outline: none;
  font-family: inherit;
  resize: vertical;
}

.text-input:focus {
  border-color: var(--accent-blue);
  box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.15);
}

.upload-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 10px;
}

.upload-error {
  font-size: 12px;
  color: var(--accent-red, #f85149);
  margin-right: auto;
}

.ghost {
  padding: 7px 14px;
  background: transparent;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: 12px;
}

.ghost:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.ghost.sm,
.danger.sm {
  padding: 5px 10px;
  font-size: 11px;
}

.danger.sm {
  background: transparent;
  color: var(--accent-red, #f85149);
  border: 1px solid rgba(248, 81, 73, 0.4);
  border-radius: var(--radius-sm);
}

.danger.sm:hover {
  background: rgba(248, 81, 73, 0.12);
}

.primary {
  padding: 7px 18px;
  background: linear-gradient(135deg, var(--accent-blue), var(--accent-purple));
  color: #fff;
  border: 1.5px solid rgba(77, 158, 255, 0.5);
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 600;
  box-shadow: 2px 2px 0 var(--shadow-blue);
  transition: all 0.15s;
}

.primary:hover:not(:disabled) {
  transform: translate(-1px, -1px);
  box-shadow: 3px 3px 0 var(--shadow-blue);
}

.primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 列表 */
.list-empty {
  padding: 28px;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 13px;
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-md);
}

.list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.row {
  display: flex;
  gap: 14px;
  padding: 12px 14px;
  background: var(--bg-card);
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-sm);
  align-items: flex-start;
  transition: border-color 0.15s, background 0.15s;
}

.row:hover {
  border-color: var(--border-hover);
  background: var(--bg-hover);
}

.row-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.row-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.row-title strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.row-mod {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.3px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid;
  background: var(--bg-tertiary);
}

.row-summary {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.5;
}

.row-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--text-tertiary);
}

.row-file {
  color: var(--text-secondary);
  word-break: break-all;
}

.row-tag {
  background: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  padding: 1px 6px;
  border-radius: 4px;
  color: var(--text-tertiary);
}

.row-time {
  margin-left: auto;
}

.row-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

/* 缩略图 */
.row-thumb {
  flex-shrink: 0;
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  background: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  display: grid;
  place-items: center;
  overflow: hidden;
  padding: 0;
}

.row-thumb.thumb-img {
  cursor: zoom-in;
  transition: border-color 0.15s, transform 0.15s;
}

.row-thumb.thumb-img:hover {
  border-color: var(--accent-blue);
  transform: scale(1.03);
}

.row-thumb.thumb-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.row-thumb.thumb-icon {
  font-size: 22px;
  color: var(--text-tertiary);
}

/* Lightbox */
.lb-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(0, 0, 0, 0.82);
  display: grid;
  place-items: center;
  padding: 32px;
  backdrop-filter: blur(2px);
}

.lb-frame {
  width: min(1200px, 100%);
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
}

.lb-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border-color);
  background: var(--bg-tertiary);
}

.lb-head strong {
  color: var(--text-primary);
  font-size: 14px;
}

.lb-sub {
  color: var(--text-tertiary);
  font-size: 12px;
  flex: 1;
}

.preview-mode {
  display: flex;
  gap: 4px;
}

.preview-mode .selected {
  color: var(--accent-blue);
  border-color: var(--accent-blue);
}

.lb-close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--bg-card);
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  font-size: 18px;
  line-height: 1;
}

.lb-close:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.lb-body {
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  background: #0a0d12;
  overflow: auto;
  padding: 16px;
}

.report-preview {
  width: 100%;
  height: 72vh;
  border: 0;
  background: #fff;
}

.markdown-preview-scroll {
  width: 100%;
  height: 72vh;
  overflow: auto;
  padding: 24px;
  background: #fff;
}

.markdown-preview-state {
  min-height: 240px;
  display: grid;
  place-items: center;
  color: #586b77;
}

.markdown-preview-error {
  color: #b42318;
}

/* 源码通过 Vue 文本插值输出，始终作为文本展示，不执行其中的脚本或标记。 */
.source-preview-scroll {
  background: #17232d;
}

.source-preview {
  margin: 0;
  color: #e4edf2;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 13px;
  line-height: 1.7;
  tab-size: 4;
  white-space: pre;
}

.source-preview-scroll .markdown-preview-state {
  color: #c8d5de;
}

.markdown-preview {
  max-width: 980px;
  margin: 0 auto;
  color: #243746;
  font-size: 15px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}

.markdown-preview :deep(h1),
.markdown-preview :deep(h2),
.markdown-preview :deep(h3),
.markdown-preview :deep(h4),
.markdown-preview :deep(h5),
.markdown-preview :deep(h6) {
  margin: 1.5em 0 0.65em;
  color: #173b4b;
  line-height: 1.4;
}

.markdown-preview :deep(h1) {
  margin-top: 0;
  padding-bottom: 0.5em;
  border-bottom: 1px solid #dbe4e8;
  font-size: 30px;
}

.markdown-preview :deep(h2) {
  padding-top: 0.6em;
  border-top: 1px solid #e3e9ec;
  font-size: 23px;
}

.markdown-preview :deep(p) {
  margin: 0.9em 0;
}

.markdown-preview :deep(a) {
  color: #087f82;
  text-decoration: underline;
  overflow-wrap: anywhere;
}

.markdown-preview :deep(.md-table-wrap) {
  max-width: 100%;
  overflow-x: auto;
  margin: 1.25em 0;
  border: 1px solid #dbe4e8;
  border-radius: 6px;
}

.markdown-preview :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  line-height: 1.65;
}

.markdown-preview :deep(th),
.markdown-preview :deep(td) {
  min-width: 90px;
  padding: 9px 11px;
  border-bottom: 1px solid #dbe4e8;
  vertical-align: top;
}

.markdown-preview :deep(th) {
  background: #eaf3f4;
  color: #205661;
}

.markdown-preview :deep(blockquote) {
  margin: 1em 0;
  padding: 0.15em 1em;
  border-left: 3px solid #80b9b8;
  color: #526571;
  background: #f4f8f8;
}

.markdown-preview :deep(pre) {
  max-width: 100%;
  overflow: auto;
  padding: 14px;
  border-radius: 6px;
  background: #17232d;
  color: #e4edf2;
  line-height: 1.6;
}

.markdown-preview :deep(code) {
  padding: 0.12em 0.35em;
  border-radius: 4px;
  background: #edf2f5;
  color: #214b5c;
  font-size: 0.9em;
}

.markdown-preview :deep(pre code) {
  padding: 0;
  background: transparent;
  color: inherit;
}

.markdown-preview :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1em auto;
}

.markdown-preview :deep(hr) {
  border: 0;
  border-top: 1px solid #dbe4e8;
}

.lb-body img {
  max-width: 100%;
  max-height: 80vh;
  object-fit: contain;
  display: block;
}

.lb-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 18px;
  border-top: 1px solid var(--border-color);
  background: var(--bg-tertiary);
}

/* 窄屏把模块导航放到上方，避免固定侧栏挤压参考目录和技能卡片。 */
@media (max-width: 760px) {
  .topbar { padding: 12px; gap: 10px; flex-wrap: wrap; }
  .topbar-title { min-width: 0; gap: 6px; }
  .title-text { font-size: 16px; }
  .title-sub { display: none; }
  .main { grid-template-columns: minmax(0, 1fr); }
  .sidebar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 12px; border-right: 0; border-bottom: 1px solid var(--border-color); }
  .module-block { margin: 0; min-width: 0; }
  .module-head { padding: 8px; gap: 6px; }
  .module-name { min-width: 0; }
  .content { padding: 14px 12px; overflow: visible; }
  .card { padding: 14px 12px; }
  .folder-bar,.upload-row,.upload-actions,.row,.lb-head,.lb-foot { flex-wrap: wrap; }
  .folder-grid,.form-grid { grid-template-columns: minmax(0, 1fr); }
  .crumb-btn { max-width: 100%; overflow-wrap: anywhere; text-align: left; }
  .row-actions { margin-left: auto; }
  .skill-sync-actions label { min-width: min(100%, 180px); }
  .skill-sync-actions .primary { width: 100%; }
  .lb-overlay { padding: 8px; }
  .lb-head,.lb-foot { padding: 10px; }
  .lb-head strong,.lb-sub { overflow-wrap: anywhere; min-width: 0; }
  .lb-body { padding: 8px; }
  .markdown-preview-scroll { padding: 14px; }
}
</style>

// Electron 核心模块
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  protocol,
  net,
} = require('electron')

// 把本地路径转成 file:// URL，用于自定义协议的图片转发
const { pathToFileURL } = require('url')

// HEIC 解码（Chromium 无法直接显示 HEIC，导入时转成 JPEG）
const heicConvert = require('heic-convert')

// SQLite 数据库模块
const {
  initDatabase,
  getDatabase,
  getAllJournals,
  updateJournal,
  deleteJournal,
  toggleFavorite,
  getDeletedJournals,
  restoreJournal,
  permanentlyDeleteJournal,
  cleanupExpiredJournals,
  getAllJournalsWithDeleted,
  importJournals,
  getAllTags,
  getJournalTags,
  getAllJournalTags,
  addTagToJournal,
  removeTagFromJournal,
  renameTag,
  deleteTag,
  cleanupUnusedTags,
  getAllCategories,
  createCategory,
  renameCategory,
  deleteCategory,
  setJournalCategory,
  getJournalImages,
  getAllJournalImages,
  addJournalImage,
  removeJournalImage
} = require('./database.cjs')

// Node.js 路径模块
const path = require('path')

// Node.js 文件系统模块
const fs = require('fs')

// Apple 手记导出包读取工具（ZIP / 文件夹）
const {
  collectEntriesFromZip,
  collectEntriesFromFolder,
} = require('./apple-journal.cjs')

// 自定义协议：让渲染进程可以安全地显示本地图片
const IMAGE_SCHEME = 'journal-image'

protocol.registerSchemesAsPrivileged([
  {
    scheme: IMAGE_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
])

// 图片存放目录（userData/images）
function getImagesDir() {
  const dir = path.join(app.getPath('userData'), 'images')

  fs.mkdirSync(dir, { recursive: true })

  return dir
}

// 主窗口
let mainWindow = null

// 创建 Electron 窗口
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,

    // 窗口允许缩小到的最小尺寸
    minWidth: 900,
    minHeight: 600,

    webPreferences: {
      // 开启上下文隔离
      // 防止网页环境直接访问 Electron 内部 API
      contextIsolation: true,

      // 禁止 Vue 页面直接使用 Node.js API
      nodeIntegration: false,

      // 指定 preload 脚本
      // Vue 与 Electron 之间的安全桥梁
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })

  // 加载 Vue / Vite 开发服务器
  mainWindow.loadURL('http://localhost:5173')
}

//新建日记
ipcMain.handle('journal:create', (_event, data) => {

  // 获取已经初始化好的 SQLite 数据库
  const db = getDatabase()

  // 当前时间
  const now = new Date().toISOString()

  // 准备 SQL 插入语句
  const stmt = db.prepare(`
    INSERT INTO journals (
      title,
      content,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?)
  `)

  // 执行 INSERT
  const result = stmt.run(
    data.title ?? '',
    data.content ?? '',
    now,
    now
  )

  // 将刚刚创建的日记返回给 Vue
  return {
    id: result.lastInsertRowid,
    title: data.title ?? '',
    content: data.content ?? '',
    created_at: now,
    updated_at: now,
  }
})

// 获取所有日记
ipcMain.handle('journal:list', () => {
  return getAllJournals()
})

// 更新日记
ipcMain.handle('journal:update', (_event, id, data) => {
  return updateJournal(id, data)
})

// 删除日记到回收站
ipcMain.handle('journal:delete', (_event, id) => {
  return deleteJournal(id)
})

// 切换收藏状态
ipcMain.handle('journal:toggleFavorite', (_event, id) => {
  return toggleFavorite(id)
})

//读取回收站
ipcMain.handle('journal:listDeleted', () => {
  return getDeletedJournals()
})

// 恢复日记
ipcMain.handle('journal:restore', (_, id) => {
  return restoreJournal(id)
})

// 永久删除日记
ipcMain.handle('journal:permanentlyDelete', (_, id) => {
  // 先取出图片文件名，删除成功后一并清理磁盘文件
  const images = getJournalImages(id)

  const result = permanentlyDeleteJournal(id)

  // 永久删除后，清理已经没有任何日记使用的标签
  if (result.success) {
    cleanupUnusedTags()

    const dir = getImagesDir()

    for (const image of images) {
      try {
        fs.rmSync(path.join(dir, image.filename), { force: true })
      } catch (error) {
        console.warn('删除图片文件失败：', image.filename, error)
      }
    }
  }

  return result
})

// 获取所有标签
ipcMain.handle('tag:list', () => {
  return getAllTags()
})

// 获取某篇日记的标签
ipcMain.handle('journal:getTags', (_, journalId) => {
  return getJournalTags(journalId)
})

// 获取所有日记与标签的关联关系
ipcMain.handle('tag:listJournalTags', () => {
  return getAllJournalTags()
})

// 给日记添加标签
ipcMain.handle('journal:addTag', (_, journalId, tagName) => {
  return addTagToJournal(journalId, tagName)
})

// 从日记中移除标签
ipcMain.handle('journal:removeTag', (_, journalId, tagId) => {
  return removeTagFromJournal(journalId, tagId)
})

// 重命名标签
ipcMain.handle('tag:rename', (_, tagId, newName) => {
  return renameTag(tagId, newName)
})

// 删除标签
ipcMain.handle('tag:delete', (_, tagId) => {
  return deleteTag(tagId)
})

// ===== 分类 =====

ipcMain.handle('category:list', () => {
  return getAllCategories()
})

ipcMain.handle('category:create', (_, name) => {
  return createCategory(name)
})

ipcMain.handle('category:rename', (_, id, name) => {
  return renameCategory(id, name)
})

ipcMain.handle('category:delete', (_, id) => {
  return deleteCategory(id)
})

ipcMain.handle('journal:setCategory', (_, journalId, categoryId) => {
  return setJournalCategory(journalId, categoryId)
})

// ================================
// 数据导出 / 备份
// ================================

// 把日期时间格式化成 2026-10-04 18:53
function formatDateTime(value) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  const pad = (num) => String(num).padStart(2, '0')

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// 清理文件名中的非法字符
function sanitizeFileName(name) {
  return String(name)
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
}

// 生成不重复的文件路径
function uniqueFilePath(dir, baseName, ext) {
  let index = 1
  let fileName = `${baseName}${ext}`
  let fullPath = path.join(dir, fileName)

  while (fs.existsSync(fullPath)) {
    index++
    fileName = `${baseName} (${index})${ext}`
    fullPath = path.join(dir, fileName)
  }

  return { fileName, fullPath }
}

// 整理出「日记 id -> 标签名数组」的映射
function buildTagNameMap() {
  const relations = getAllJournalTags()

  const map = new Map()

  for (const row of relations) {
    const list = map.get(row.journal_id) ?? []
    list.push(row.name)
    map.set(row.journal_id, list)
  }

  return map
}

// 导出为 Markdown（每篇日记一个文件，不含回收站）
ipcMain.handle('data:exportMarkdown', async () => {
  const result = await dialog.showOpenDialog({
    title: '选择导出文件夹',
    properties: ['openDirectory', 'createDirectory'],
  })

  if (result.canceled || !result.filePaths[0]) {
    return { success: false, canceled: true }
  }

  const dir = result.filePaths[0]

  const journals = getAllJournals()
  const tagMap = buildTagNameMap()

  let count = 0

  for (const journal of journals) {
    const tagNames = tagMap.get(journal.id) ?? []

    const lines = []
    lines.push(`# ${journal.title || '无标题'}`)
    lines.push('')
    lines.push(`- 创建时间：${formatDateTime(journal.created_at)}`)
    lines.push(`- 更新时间：${formatDateTime(journal.updated_at)}`)

    if (journal.favorite) {
      lines.push('- 收藏：★')
    }

    if (tagNames.length) {
      lines.push(`- 标签：${tagNames.map((name) => `#${name}`).join(' ')}`)
    }

    lines.push('')
    lines.push('---')
    lines.push('')
    lines.push(journal.content || '')
    lines.push('')

    const date = String(
      journal.updated_at || journal.created_at || '',
    ).slice(0, 10)

    const title = sanitizeFileName(journal.title || '无标题')

    const { fullPath } = uniqueFilePath(dir, `${date} ${title}`, '.md')

    fs.writeFileSync(fullPath, lines.join('\n'), 'utf8')

    count++
  }

  return { success: true, count, dir }
})

// 导出 JSON 备份（包含回收站与标签）
ipcMain.handle('data:exportJson', async () => {
  const journals = getAllJournalsWithDeleted()
  const tagMap = buildTagNameMap()

  const payload = {
    app: 'journal',
    version: 1,
    exportedAt: new Date().toISOString(),
    journals: journals.map((journal) => ({
      ...journal,
      tags: tagMap.get(journal.id) ?? [],
    })),
  }

  const stamp = new Date().toISOString().slice(0, 10)

  const result = await dialog.showSaveDialog({
    title: '导出 JSON 备份',
    defaultPath: `journal-backup-${stamp}.json`,
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
  })

  if (result.canceled || !result.filePath) {
    return { success: false, canceled: true }
  }

  fs.writeFileSync(
    result.filePath,
    JSON.stringify(payload, null, 2),
    'utf8',
  )

  return {
    success: true,
    count: payload.journals.length,
    file: result.filePath,
  }
})

// 从 JSON 备份追加导入
ipcMain.handle('data:importJson', async () => {
  const result = await dialog.showOpenDialog({
    title: '选择 JSON 备份文件',
    properties: ['openFile'],
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
  })

  if (result.canceled || !result.filePaths[0]) {
    return { success: false, canceled: true }
  }

  let payload = null

  try {
    payload = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'))
  } catch (error) {
    return { success: false, error: 'JSON 文件解析失败' }
  }

  const list = Array.isArray(payload) ? payload : payload?.journals

  if (!Array.isArray(list)) {
    return { success: false, error: '备份文件格式不正确' }
  }

  const count = importJournals(list)

  return { success: true, count }
})

// 备份数据库文件（使用 SQLite 在线备份，兼容 WAL）
ipcMain.handle('data:backupDatabase', async () => {
  const stamp = new Date().toISOString().slice(0, 10)

  const result = await dialog.showSaveDialog({
    title: '备份数据库文件',
    defaultPath: `journal-db-${stamp}.db`,
    filters: [{ name: 'SQLite 数据库', extensions: ['db'] }],
  })

  if (result.canceled || !result.filePath) {
    return { success: false, canceled: true }
  }

  try {
    await getDatabase().backup(result.filePath)
  } catch (error) {
    return { success: false, error: `备份失败：${error.message}` }
  }

  return { success: true, file: result.filePath }
})

// 支持的视频扩展名
const VIDEO_EXTENSIONS = new Set(['.mov', '.mp4', '.m4v', '.webm'])

// 把一份媒体数据写入 images 目录，返回文件名与类型
// HEIC/HEIF 转成 JPEG；视频原样保存
async function saveMediaBuffer(sourceName, buffer) {
  const dir = getImagesDir()
  const sourceExt = path.extname(String(sourceName)).toLowerCase()

  let data = buffer
  let outExt = sourceExt || '.jpg'
  let kind = 'image'

  if (sourceExt === '.heic' || sourceExt === '.heif') {
    const converted = await heicConvert({
      buffer,
      format: 'JPEG',
      quality: 0.85,
    })

    data = Buffer.from(converted)
    outExt = '.jpeg'
  } else if (VIDEO_EXTENSIONS.has(sourceExt)) {
    kind = 'video'
  }

  const filename = `${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}${outExt}`

  fs.writeFileSync(path.join(dir, filename), data)

  return { filename, kind }
}

// 把读取到的媒体写入 images 目录，返回 [{ filename, kind }]
async function persistEntryImages(entries) {
  const result = []

  for (const entry of entries) {
    const media = []

    for (const item of entry.images ?? []) {
      try {
        media.push(await saveMediaBuffer(item.source, item.data))
      } catch (error) {
        console.warn('保存导入媒体失败：', item.source, error)
      }
    }

    result.push({
      name: entry.name,
      mtime: entry.mtime,
      html: entry.html,
      media,
    })
  }

  return result
}

// 选择并读取 Apple 手记导出内容
ipcMain.handle('data:pickAppleJournal', async (_, kind) => {
  if (kind === 'folder') {
    const picked = await dialog.showOpenDialog({
      title: '选择解压后的 Apple 手记文件夹（包含 entries）',
      properties: ['openDirectory'],
    })

    if (picked.canceled || !picked.filePaths[0]) {
      return { success: false, canceled: true }
    }

    const entries = await persistEntryImages(
      collectEntriesFromFolder(picked.filePaths[0]),
    )

    return { success: true, entries }
  }

  const picked = await dialog.showOpenDialog({
    title: '选择 Apple 手记导出包（.zip）或条目文件',
    properties: ['openFile'],
    filters: [
      { name: 'Apple 手记导出包', extensions: ['zip'] },
      { name: '手记条目', extensions: ['html', 'htm'] },
    ],
  })

  if (picked.canceled || !picked.filePaths[0]) {
    return { success: false, canceled: true }
  }

  const filePath = picked.filePaths[0]

  try {
    if (filePath.toLowerCase().endsWith('.zip')) {
      const stat = fs.statSync(filePath)

      if (stat.size > 512 * 1024 * 1024) {
        return {
          success: false,
          error: '导出包超过 512MB，请先解压后用「文件夹导入」',
        }
      }

      return {
        success: true,
        entries: await persistEntryImages(
          collectEntriesFromZip(fs.readFileSync(filePath)),
        ),
      }
    }

    const stat = fs.statSync(filePath)

    return {
      success: true,
      entries: [
        {
          name: path.basename(filePath),
          mtime: stat.mtimeMs,
          html: fs.readFileSync(filePath, 'utf8'),
        },
      ],
    }
  } catch (error) {
    return { success: false, error: `读取导出文件失败：${error.message}` }
  }
})

// 批量导入已解析好的外部日记
ipcMain.handle('data:importEntries', (_, list) => {
  if (!Array.isArray(list) || list.length === 0) {
    return { success: false, error: '没有可导入的日记' }
  }

  const count = importJournals(list)

  return { success: true, count }
})

// ===== 日记图片 =====

// 选择并导入图片到某篇日记
ipcMain.handle('image:pick', async (_, journalId) => {
  const picked = await dialog.showOpenDialog({
    title: '选择图片或视频',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: '图片或视频',
        extensions: [
          'jpg',
          'jpeg',
          'png',
          'gif',
          'webp',
          'bmp',
          'avif',
          'heic',
          'heif',
          'mov',
          'mp4',
          'm4v',
          'webm',
        ],
      },
      {
        name: '图片',
        extensions: [
          'jpg',
          'jpeg',
          'png',
          'gif',
          'webp',
          'bmp',
          'avif',
          'heic',
          'heif',
        ],
      },
      {
        name: '视频',
        extensions: ['mov', 'mp4', 'm4v', 'webm'],
      },
    ],
  })

  if (picked.canceled || picked.filePaths.length === 0) {
    return { success: false, canceled: true, images: [] }
  }

  const images = []

  for (const source of picked.filePaths) {
    try {
      const saved = await saveMediaBuffer(
        path.basename(source),
        fs.readFileSync(source),
      )

      images.push(addJournalImage(journalId, saved.filename, saved.kind))
    } catch (error) {
      console.warn('导入媒体失败：', source, error)
    }
  }

  return { success: images.length > 0, images }
})

// 删除某张图片（同时删除磁盘文件）
ipcMain.handle('image:remove', (_, id) => {
  const result = removeJournalImage(id)

  if (result.success && result.filename) {
    try {
      fs.rmSync(path.join(getImagesDir(), result.filename), { force: true })
    } catch (error) {
      console.warn('删除图片文件失败：', error)
    }
  }

  return { success: result.success }
})

// 一次性获取所有日记图片
ipcMain.handle('image:listAll', () => {
  return getAllJournalImages()
})

// Electron 启动
app.whenReady().then(() => {

  // 初始化 SQLite
  // 必须在 IPC 真正使用数据库之前完成
  initDatabase()

  // 自动清理超过 30 天的回收站日记
  cleanupExpiredJournals()

  // 清理没有任何日记使用的标签
  cleanupUnusedTags()

  // 注册图片协议：journal-image://local/<filename>
  protocol.handle(IMAGE_SCHEME, (request) => {
    try {
      const url = new URL(request.url)
      const rawName = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      const filePath = path.join(getImagesDir(), path.basename(rawName))

      return net.fetch(pathToFileURL(filePath).toString())
    } catch (error) {
      console.warn('读取图片失败：', error)
      return new Response('Not found', { status: 404 })
    }
  })

  // 创建窗口
  createWindow()

  // macOS 下点击 Dock 图标时，
  // 如果没有窗口，就重新创建窗口
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

// 所有窗口关闭后的处理
app.on('window-all-closed', () => {

  // Windows / Linux：
  // 关闭窗口后退出 Electron
  // macOS：
  // 通常保持应用继续运行
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

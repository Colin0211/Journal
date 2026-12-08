// Apple 手记（Journal）导出包的读取工具
// 导出结构：每篇日记一个 .html，另有 index.html 需跳过
// 参考：https://github.com/obsidianmd/obsidian-importer/blob/master/src/formats/apple-journal.ts

const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const ZIP_EOCD_SIGNATURE = 0x06054b50
const ZIP_CENTRAL_SIGNATURE = 0x02014b50
const ZIP_LOCAL_SIGNATURE = 0x04034b50

// 解析 ZIP 的 DOS 日期时间
function parseDosDateTime(timeValue, dateValue) {
  const seconds = (timeValue & 0x1f) * 2
  const minutes = (timeValue >> 5) & 0x3f
  const hours = (timeValue >> 11) & 0x1f

  const day = dateValue & 0x1f
  const month = ((dateValue >> 5) & 0x0f) - 1
  const year = ((dateValue >> 9) & 0x7f) + 1980

  const date = new Date(year, month, day, hours, minutes, seconds)

  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}

// 统一路径分隔符（ZIP 条目名可能用 / 或 \）
function normalizeEntryPath(name) {
  return String(name).replace(/\\/g, '/')
}

// 取路径最后一段（小写）
function entryBaseName(name) {
  const parts = normalizeEntryPath(name).split('/')

  return (parts[parts.length - 1] ?? '').toLowerCase()
}

// 判断是否为手记条目文件（跳过 index.html 与 macOS 元数据文件）
function isJournalEntryFile(name) {
  const base = entryBaseName(name)

  // 跳过 macOS 的 AppleDouble 文件（._xxx）和 .DS_Store
  if (base.startsWith('._') || base === '.ds_store') {
    return false
  }

  if (base === 'index.html') {
    return false
  }

  return base.endsWith('.html') || base.endsWith('.htm')
}

// 支持的图片扩展名（HEIC 会在导入时转码成 JPEG）
const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.bmp',
  '.avif',
  '.heic',
  '.heif',
])

function isImageFile(name) {
  const base = String(name).toLowerCase()

  // 跳过 macOS 的 AppleDouble 元数据文件（._xxx.jpeg 之类）
  if (base.split(/[\\/]/).pop()?.startsWith('._')) {
    return false
  }

  return IMAGE_EXTENSIONS.has(path.extname(base))
}

// 支持的视频扩展名
const VIDEO_EXTENSIONS = new Set(['.mov', '.mp4', '.m4v', '.webm'])

function isVideoFile(name) {
  const base = String(name).toLowerCase()

  if (base.split(/[\\/]/).pop()?.startsWith('._')) {
    return false
  }

  return VIDEO_EXTENSIONS.has(path.extname(base))
}

function isMediaFile(name) {
  return isImageFile(name) || isVideoFile(name)
}

// 媒体类型
function mediaKindOf(name) {
  return isVideoFile(name) ? 'video' : 'image'
}

// 取出 HTML 里所有媒体引用（img / video / source）
function extractMediaSrcs(html) {
  const srcs = new Set()
  const re =
    /<(?:img|video|source)\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi

  let match

  while ((match = re.exec(html)) !== null) {
    const value = match[1] ?? match[2]

    if (value) {
      srcs.add(value)
    }
  }

  return Array.from(srcs)
}

// 从 src 里取出文件名（去掉路径、查询串并解码）
function imageBasename(src) {
  const cleaned = String(src).split(/[?#]/)[0]

  let decoded = cleaned

  try {
    decoded = decodeURIComponent(cleaned)
  } catch {
    // 保持原样
  }

  const parts = decoded.split(/[\\/]/)

  return parts[parts.length - 1] ?? ''
}

// 读取 ZIP 中央目录
function readZipDirectory(buffer) {
  const minOffset = Math.max(0, buffer.length - 22 - 65535)

  let eocdOffset = -1

  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === ZIP_EOCD_SIGNATURE) {
      eocdOffset = i
      break
    }
  }

  if (eocdOffset === -1) {
    throw new Error('不是有效的 ZIP 文件')
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10)
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16)

  if (entryCount === 0xffff || centralOffset === 0xffffffff) {
    throw new Error('暂不支持 ZIP64 格式，请解压后改用文件夹导入')
  }

  const entries = []
  let offset = centralOffset

  for (let i = 0; i < entryCount; i++) {
    if (
      offset + 46 > buffer.length ||
      buffer.readUInt32LE(offset) !== ZIP_CENTRAL_SIGNATURE
    ) {
      break
    }

    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength)

    entries.push({ name, method, compressedSize, localOffset })

    offset += 46 + nameLength + extraLength + commentLength
  }

  return entries
}

// 解压单个 ZIP 条目，同时取回修改时间
function extractZipEntry(buffer, entry) {
  const offset = entry.localOffset

  if (
    offset + 30 > buffer.length ||
    buffer.readUInt32LE(offset) !== ZIP_LOCAL_SIGNATURE
  ) {
    throw new Error('ZIP 本地文件头损坏')
  }

  const timeValue = buffer.readUInt16LE(offset + 10)
  const dateValue = buffer.readUInt16LE(offset + 12)
  const nameLength = buffer.readUInt16LE(offset + 26)
  const extraLength = buffer.readUInt16LE(offset + 28)

  const dataStart = offset + 30 + nameLength + extraLength
  const data = buffer.subarray(dataStart, dataStart + entry.compressedSize)

  let content

  if (entry.method === 0) {
    content = data
  } else if (entry.method === 8) {
    content = zlib.inflateRawSync(data)
  } else {
    throw new Error(`不支持的 ZIP 压缩方式：${entry.method}`)
  }

  return {
    data: content,
    mtime: parseDosDateTime(timeValue, dateValue),
  }
}

// 从 ZIP 中收集手记 HTML
function collectEntriesFromZip(buffer) {
  const allEntries = readZipDirectory(buffer)

  // 解压结构通常为 AppleJournalEntries/{ entries, resources }
  // 若压缩包内存在 entries/ 前缀，则只取其中的文件，
  // 避免把 resources 里的内容误当成日记
  const hasEntriesDir = allEntries.some((entry) => {
    const lower = normalizeEntryPath(entry.name).toLowerCase()

    return lower.startsWith('entries/') || lower.includes('/entries/')
  })

  const inEntriesDir = (name) => {
    const lower = normalizeEntryPath(name).toLowerCase()

    return lower.startsWith('entries/') || lower.includes('/entries/')
  }

  // 建立「图片文件名 -> ZIP 条目」索引（resources 里的媒体）
  const imageIndex = new Map()

  for (const entry of allEntries) {
    const base = normalizeEntryPath(entry.name).split('/').pop() ?? ''

    if (!isMediaFile(base)) {
      continue
    }

    const key = base.toLowerCase()

    if (!imageIndex.has(key)) {
      imageIndex.set(key, entry)
    }
  }

  const result = []

  for (const entry of allEntries) {
    if (!isJournalEntryFile(entry.name)) {
      continue
    }

    if (hasEntriesDir && !inEntriesDir(entry.name)) {
      continue
    }

    try {
      const { data, mtime } = extractZipEntry(buffer, entry)
      const html = data.toString('utf8')

      if (!html.trim()) {
        continue
      }

      // 取出这篇日记引用到的媒体
      const images = []

      for (const src of extractMediaSrcs(html)) {
        const base = imageBasename(src)
        const imageEntry = imageIndex.get(base.toLowerCase())

        if (!imageEntry) {
          continue
        }

        try {
          images.push({
            source: base,
            kind: mediaKindOf(base),
            data: extractZipEntry(buffer, imageEntry).data,
          })
        } catch (error) {
          console.warn(`跳过无法读取的媒体：${base}`, error)
        }
      }

      result.push({
        name: normalizeEntryPath(entry.name).split('/').pop() ?? entry.name,
        mtime,
        html,
        images,
      })
    } catch (error) {
      console.warn(`跳过无法读取的条目：${entry.name}`, error)
    }
  }

  return result
}

// 从一个已经解压的文件夹中收集手记 HTML
function collectEntriesFromFolder(rootDir) {
  // 解压后通常是 AppleJournalEntries/{ entries, resources }
  // 优先只扫描 entries 子目录，避免把 resources 里的文件当成日记
  let scanRoot = rootDir

  try {
    const entriesDir = path.join(rootDir, 'entries')

    if (fs.statSync(entriesDir).isDirectory()) {
      scanRoot = entriesDir
    }
  } catch {
    // 没有 entries 子目录时，直接从所选目录开始递归
  }

  const result = []
  const pending = [scanRoot]

  // 建立「图片文件名 -> 本地路径」索引
  // 图片通常在 resources 目录；若选中的是 entries，则找上一级的 resources
  const imageRoots = [rootDir]
  const resourcesDir = path.join(rootDir, 'resources')
  const siblingResources = path.join(rootDir, '..', 'resources')

  if (fs.existsSync(resourcesDir)) {
    imageRoots.push(resourcesDir)
  }

  if (fs.existsSync(siblingResources)) {
    imageRoots.push(siblingResources)
  }

  const imageIndex = new Map()
  const imageQueue = [...imageRoots]

  while (imageQueue.length > 0) {
    const dir = imageQueue.pop()

    let items = []

    try {
      items = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }

    for (const item of items) {
      const full = path.join(dir, item.name)

      if (item.isDirectory()) {
        imageQueue.push(full)
        continue
      }

      if (!isMediaFile(item.name)) {
        continue
      }

      const key = item.name.toLowerCase()

      if (!imageIndex.has(key)) {
        imageIndex.set(key, full)
      }
    }
  }

  while (pending.length > 0) {
    const current = pending.pop()

    let items = []

    try {
      items = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }

    for (const item of items) {
      const fullPath = path.join(current, item.name)

      if (item.isDirectory()) {
        pending.push(fullPath)
        continue
      }

      if (!isJournalEntryFile(item.name)) {
        continue
      }

      try {
        const stat = fs.statSync(fullPath)
        const html = fs.readFileSync(fullPath, 'utf8')

        if (!html.trim()) {
          continue
        }

        // 取出这篇日记引用到的媒体
        const images = []

        for (const src of extractMediaSrcs(html)) {
          const base = imageBasename(src)
          const filePath = imageIndex.get(base.toLowerCase())

          if (!filePath) {
            continue
          }

          try {
            images.push({
              source: base,
              kind: mediaKindOf(base),
              data: fs.readFileSync(filePath),
            })
          } catch (error) {
            console.warn(`跳过无法读取的媒体：${base}`, error)
          }
        }

        result.push({ name: item.name, mtime: stat.mtimeMs, html, images })
      } catch (error) {
        console.warn(`跳过无法读取的条目：${fullPath}`, error)
      }
    }
  }

  return result
}

module.exports = {
  collectEntriesFromZip,
  collectEntriesFromFolder,
  isJournalEntryFile,
}

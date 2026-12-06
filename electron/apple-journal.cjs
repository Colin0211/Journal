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

// 判断是否为手记条目文件（跳过 index.html）
function isJournalEntryFile(name) {
  const lower = normalizeEntryPath(name).toLowerCase()

  if (lower === 'index.html' || lower.endsWith('/index.html')) {
    return false
  }

  return lower.endsWith('.html') || lower.endsWith('.htm')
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

      result.push({
        name: normalizeEntryPath(entry.name).split('/').pop() ?? entry.name,
        mtime,
        html,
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

        result.push({ name: item.name, mtime: stat.mtimeMs, html })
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

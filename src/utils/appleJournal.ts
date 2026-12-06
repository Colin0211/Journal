// 解析 Apple 手记（Journal）导出包中的单条 HTML
//
// 文件命名规则（来自实际导出）：
//   2024-01-20_晚上，去了墨田区_Kua_Aina_Sky_Tree_Town_Soramachi附近.html
//   2024-03-27.html                    ← 没有标题，只有日期
// 即：日期 + 可选 `_标题`，标题里的下划线是原始空格被替换的结果。
//
// 正文结构：正文段落 class 为 p2 / p3，日期页眉在 .pageHeader，
// 反思提示在 .reflectionPrompt（参考 Obsidian 的导入实现）。

export interface AppleJournalEntry {
  title: string
  content: string
  createdAt: number
  updatedAt: number
}

const MONTH_NAMES: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
}

// 从文件名解析出日期与标题
export const parseFileNameStem = (
  fileName: string,
): { date: number | null; title: string } => {
  const stem = fileName.replace(/\.html?$/i, '').trim()
  const matched = stem.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:_(.*))?$/)

  if (!matched) {
    return { date: null, title: '' }
  }

  const date = new Date(
    Number(matched[1]),
    Number(matched[2]) - 1,
    Number(matched[3]),
  ).getTime()

  // 标题部分的下划线还原为空格
  const title = (matched[4] ?? '').replace(/_/g, ' ').trim()

  return {
    date: Number.isNaN(date) ? null : date,
    title,
  }
}

// 从页眉解析日期（英文 / 中文 / 数字三种格式）
const parseHeaderDate = (text: string): number | null => {
  if (!text) {
    return null
  }

  // 英文：Monday, 4 October 2026
  const english = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/)
  const englishMonthName = english?.[2]?.toLowerCase()
  const englishMonth = englishMonthName
    ? MONTH_NAMES[englishMonthName]
    : undefined

  if (english && englishMonth) {
    const date = new Date(
      Number(english[3]),
      englishMonth - 1,
      Number(english[1]),
    )

    if (!Number.isNaN(date.getTime())) {
      return date.getTime()
    }
  }

  // 中文：2026年10月4日
  const chinese = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
  if (chinese) {
    const date = new Date(
      Number(chinese[1]),
      Number(chinese[2]) - 1,
      Number(chinese[3]),
    )

    if (!Number.isNaN(date.getTime())) {
      return date.getTime()
    }
  }

  // 兜底：2026-10-04 / 2026/10/04
  const numeric = text.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (numeric) {
    const date = new Date(
      Number(numeric[1]),
      Number(numeric[2]) - 1,
      Number(numeric[3]),
    )

    if (!Number.isNaN(date.getTime())) {
      return date.getTime()
    }
  }

  return null
}

// 解析单条手记 HTML，解析不出正文时返回 null
export const parseAppleJournalEntry = (
  html: string,
  fileName: string,
  mtime: number,
): AppleJournalEntry | null => {
  const doc = new DOMParser().parseFromString(html, 'text/html')

  const parts: string[] = []

  // 手记的反思提示（如果有）
  const prompt = doc.querySelector('.reflectionPrompt')?.textContent?.trim()
  if (prompt) {
    parts.push(prompt)
  }

  // 正文段落
  doc.querySelectorAll('.p2, .p3').forEach((element) => {
    const text = element.textContent?.replace(/\s+/g, ' ').trim()

    if (text) {
      parts.push(text)
    }
  })

  // 兜底：没匹配到段落时，退化为整页正文文本
  // 需要排除页眉（日期）和媒体区，且只取最内层块避免嵌套重复
  if (parts.length === 0) {
    const cloned = doc.body?.cloneNode(true) as HTMLElement | null | undefined

    if (cloned) {
      cloned
        .querySelectorAll('.pageHeader, .assetGrid, script, style')
        .forEach((element) => element.remove())

      const blockSelector = 'div, p, h1, h2, h3, h4, h5, h6, li'

      const text = Array.from(cloned.querySelectorAll(blockSelector))
        .filter((element) => element.querySelector(blockSelector) === null)
        .map((element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? '')
        .filter(Boolean)
        .join('\n\n')

      if (text) {
        parts.push(text)
      }
    }
  }

  const content = parts.join('\n\n')

  if (!content) {
    return null
  }

  // 日期优先取文件名，其次页眉，再次文件时间
  const fromFileName = parseFileNameStem(fileName)
  const headerText = doc.querySelector('.pageHeader')?.textContent?.trim() ?? ''

  const timestamp =
    fromFileName.date ?? parseHeaderDate(headerText) ?? mtime ?? Date.now()

  return {
    title: fromFileName.title,
    content,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

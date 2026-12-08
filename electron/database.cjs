const Database = require('better-sqlite3')
const { app } = require('electron')
const path = require('path')

let db = null

// 初始化 SQLite 数据库
function initDatabase() {
  // 数据库放在 Electron 的用户数据目录
  const dbPath = path.join(app.getPath('userData'), 'journal.db')

  db = new Database(dbPath)

  // 开启 WAL 模式，提高数据库读写性能
  db.pragma('journal_mode = WAL')

  // 开启 SQLite 外键约束
  db.pragma('foreign_keys = ON')

  // 创建日记表（如果还不存在）
  db.exec(`
    CREATE TABLE IF NOT EXISTS journals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  // 检查数据库字段
  const columns = db
    .prepare(`PRAGMA table_info(journals)`)
    .all()

  // favorite 字段
  const hasFavorite = columns.some(
    (column) => column.name === 'favorite',
  )

  if (!hasFavorite) {
    db.exec(`
    ALTER TABLE journals
    ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0
  `)

    console.log('SQLite: added favorite column')
  }

  // deleted 字段
  const hasDeleted = columns.some(
    (column) => column.name === 'deleted',
  )

  if (!hasDeleted) {
    db.exec(`
    ALTER TABLE journals
    ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0
  `)

    console.log('SQLite: added deleted column')
  }

  // deleted_at 字段
  const hasDeletedAt = columns.some(
    (column) => column.name === 'deleted_at',
  )

  if (!hasDeletedAt) {
    db.exec(`
    ALTER TABLE journals
    ADD COLUMN deleted_at TEXT
  `)

    console.log('SQLite: added deleted_at column')
  }

  // 创建分类表
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT
    )
  `)

  // category_id 字段：日记归属的分类
  const hasCategoryId = columns.some(
    (column) => column.name === 'category_id',
  )

  if (!hasCategoryId) {
    db.exec(`
    ALTER TABLE journals
    ADD COLUMN category_id INTEGER
  `)

    console.log('SQLite: added category_id column')
  }

  // 创建标签表
  db.exec(`
    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT
    )
  `)

  // 兼容旧版本数据库：检查 tags 表是否有 created_at 字段
  const tagColumns = db.prepare(`PRAGMA table_info(tags)`).all()

  const hasTagCreatedAt = tagColumns.some(
    (column) => column.name === 'created_at',
  )

  if (!hasTagCreatedAt) {
    db.exec(`
      ALTER TABLE tags
      ADD COLUMN created_at TEXT
    `)

    console.log('SQLite: added tags.created_at column')
  }

  // 创建日记-标签关联表
  db.exec(`
    CREATE TABLE IF NOT EXISTS journal_tags (
      journal_id INTEGER NOT NULL,
      tag_id INTEGER NOT NULL,
      PRIMARY KEY (journal_id, tag_id),
      FOREIGN KEY (journal_id) REFERENCES journals(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    )
  `)

  // 创建日记媒体表（文件存放在 userData/images，这里只存文件名与类型）
  db.exec(`
    CREATE TABLE IF NOT EXISTS journal_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journal_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'image',
      created_at TEXT,
      FOREIGN KEY (journal_id) REFERENCES journals(id) ON DELETE CASCADE
    )
  `)

  // 兼容旧库：补充 kind 字段（image / video）
  const imageColumns = db.prepare(`PRAGMA table_info(journal_images)`).all()

  const hasKind = imageColumns.some((column) => column.name === 'kind')

  if (!hasKind) {
    db.exec(`
      ALTER TABLE journal_images
      ADD COLUMN kind TEXT NOT NULL DEFAULT 'image'
    `)

    console.log('SQLite: added journal_images.kind column')
  }
}

// 获取数据库实例
function getDatabase() {
  if (!db) {
    throw new Error('Database has not been initialized')
  }

  return db
}

// 获取所有日记
function getAllJournals() {
  const db = getDatabase()

  const stmt = db.prepare(`
    SELECT
      id,
      title,
      content,
      created_at,
      updated_at,
      favorite,
      deleted,
      deleted_at,
      category_id
    FROM journals
    WHERE deleted = 0
    ORDER BY updated_at DESC
  `)

  return stmt.all()
}

// 更新日记
function updateJournal(id, data) {
  const db = getDatabase()

  const now = new Date().toISOString()

  const stmt = db.prepare(`
    UPDATE journals
    SET
      title = ?,
      content = ?,
      updated_at = ?
    WHERE id = ?
  `)

  const result = stmt.run(
    data.title ?? '',
    data.content ?? '',
    now,
    id,
  )

  return {
    success: result.changes > 0,
    updated_at: now,
  }
}

// 将日记移动到回收站
function deleteJournal(id) {
  const db = getDatabase()

  const deletedAt = new Date().toISOString()

  const stmt = db.prepare(`
    UPDATE journals
    SET
      deleted = 1,
      deleted_at = ?
    WHERE id = ?
      AND deleted = 0
  `)

  const result = stmt.run(
    deletedAt,
    id,
  )

  return {
    success: result.changes > 0,
  }
}

// 获取回收站中的日记
function getDeletedJournals() {
  const db = getDatabase()

  const stmt = db.prepare(`
    SELECT
      id,
      title,
      content,
      created_at,
      updated_at,
      favorite,
      deleted,
      deleted_at
    FROM journals
    WHERE deleted = 1
    ORDER BY deleted_at DESC
  `)

  return stmt.all()
}

// 从回收站恢复日记
function restoreJournal(id) {
  const db = getDatabase()

  const stmt = db.prepare(`
    UPDATE journals
    SET
      deleted = 0,
      deleted_at = NULL
    WHERE id = ?
      AND deleted = 1
  `)

  const result = stmt.run(id)

  return {
    success: result.changes > 0,
  }
}

// 永久删除回收站中的日记
function permanentlyDeleteJournal(id) {
  const db = getDatabase()

  const stmt = db.prepare(`
    DELETE FROM journals
    WHERE id = ?
      AND deleted = 1
  `)

  const result = stmt.run(id)

  return {
    success: result.changes > 0,
  }
}

// 自动清理超过 30 天的回收站日记
function cleanupExpiredJournals() {
  const db = getDatabase()

  const stmt = db.prepare(`
    DELETE FROM journals
    WHERE deleted = 1
      AND deleted_at IS NOT NULL
      AND deleted_at <= datetime('now', '-30 days')
  `)

  const result = stmt.run()

  console.log(
    `SQLite: 自动清理了 ${result.changes} 条超过 30 天的日记`,
  )

  return result.changes
}

//收藏日记
function toggleFavorite(id) {
  const db = getDatabase()

  const stmt = db.prepare(`
    UPDATE journals
    SET favorite = CASE
      WHEN favorite = 0 THEN 1
      ELSE 0
    END
    WHERE id = ?
  `)

  const result = stmt.run(id)

  if (result.changes === 0) {
    return {
      success: false,
    }
  }

  const row = db
    .prepare(`
      SELECT favorite
      FROM journals
      WHERE id = ?
    `)
    .get(id)

  return {
    success: true,
    favorite: Boolean(row.favorite),
  }
}

// ================================
// 标签相关操作
// ================================

// 获取所有标签
function getAllTags() {
  const db = getDatabase()

  return db.prepare(`
    SELECT id, name
    FROM tags
    ORDER BY name ASC
  `).all()
}


// 获取某篇日记的所有标签
function getJournalTags(journalId) {
  const db = getDatabase()

  return db.prepare(`
    SELECT tags.id, tags.name
    FROM tags
    INNER JOIN journal_tags
      ON tags.id = journal_tags.tag_id
    WHERE journal_tags.journal_id = ?
    ORDER BY tags.name ASC
  `).all(journalId)
}

// 一次性获取所有日记与标签的关联关系
function getAllJournalTags() {
  const db = getDatabase()

  return db.prepare(`
    SELECT
      journal_tags.journal_id,
      tags.id AS tag_id,
      tags.name
    FROM journal_tags
    INNER JOIN tags
      ON tags.id = journal_tags.tag_id
    ORDER BY tags.name ASC
  `).all()
}


// 给日记添加标签，返回新建或已存在的标签对象
function addTagToJournal(journalId, tagName) {
  const db = getDatabase()

  const name = tagName.trim()

  if (!name) {
    return null
  }

  // 如果标签不存在，就创建（补上 created_at，兼容旧表 NOT NULL 约束）
  const insertTag = db.prepare(`
    INSERT OR IGNORE INTO tags (name, created_at)
    VALUES (?, ?)
  `)

  insertTag.run(name, new Date().toISOString())

  // 获取标签
  const tag = db.prepare(`
    SELECT id, name
    FROM tags
    WHERE name = ?
  `).get(name)

  if (!tag) {
    return null
  }

  // 建立日记和标签之间的关系
  db.prepare(`
    INSERT OR IGNORE INTO journal_tags (
      journal_id,
      tag_id
    )
    VALUES (?, ?)
  `).run(journalId, tag.id)

  return tag
}


// 从日记中移除标签
function removeTagFromJournal(journalId, tagId) {
  const db = getDatabase()

  const result = db.prepare(`
    DELETE FROM journal_tags
    WHERE journal_id = ?
      AND tag_id = ?
  `).run(journalId, tagId)

  // 如果这个标签已经没有任何日记使用了，就删除标签本身
  db.prepare(`
    DELETE FROM tags
    WHERE id = ?
      AND NOT EXISTS (
        SELECT 1
        FROM journal_tags
        WHERE tag_id = ?
      )
  `).run(tagId, tagId)

  return result.changes > 0
}

// 重命名标签（全局生效，所有日记一起更新）
function renameTag(tagId, newName) {
  const db = getDatabase()

  const name = String(newName ?? '').trim()

  if (!name) {
    return { success: false, error: '标签名不能为空' }
  }

  const current = db.prepare(`
    SELECT id, name
    FROM tags
    WHERE id = ?
  `).get(tagId)

  if (!current) {
    return { success: false, error: '标签不存在' }
  }

  if (current.name === name) {
    return { success: true, tag: { id: tagId, name } }
  }

  const existing = db.prepare(`
    SELECT id
    FROM tags
    WHERE name = ?
      AND id <> ?
  `).get(name, tagId)

  if (existing) {
    return { success: false, error: '已存在同名标签' }
  }

  db.prepare(`
    UPDATE tags
    SET name = ?
    WHERE id = ?
  `).run(name, tagId)

  return { success: true, tag: { id: tagId, name } }
}

// 删除标签（全局，关联关系随外键级联删除）
function deleteTag(tagId) {
  const db = getDatabase()

  const result = db.prepare(`
    DELETE FROM tags
    WHERE id = ?
  `).run(tagId)

  return { success: result.changes > 0 }
}

// 清理没有任何日记使用的标签
function cleanupUnusedTags() {
  const db = getDatabase()

  const result = db.prepare(`
    DELETE FROM tags
    WHERE NOT EXISTS (
      SELECT 1
      FROM journal_tags
      WHERE journal_tags.tag_id = tags.id
    )
  `).run()

  if (result.changes > 0) {
    console.log(`SQLite: 清理了 ${result.changes} 个未使用的标签`)
  }

  return result.changes
}

// ================================
// 数据导出 / 导入
// ================================

// 获取全部日记（包含回收站），用于数据导出
function getAllJournalsWithDeleted() {
  const db = getDatabase()

  return db.prepare(`
    SELECT
      id,
      title,
      content,
      created_at,
      updated_at,
      favorite,
      deleted,
      deleted_at
    FROM journals
    ORDER BY created_at ASC
  `).all()
}

// 追加导入日记，返回成功导入的数量
function importJournals(list) {
  const db = getDatabase()

  const insertJournal = db.prepare(`
    INSERT INTO journals (
      title,
      content,
      created_at,
      updated_at,
      favorite,
      deleted,
      deleted_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  const insertTag = db.prepare(`
    INSERT OR IGNORE INTO tags (name, created_at)
    VALUES (?, ?)
  `)

  const selectTag = db.prepare(`
    SELECT id
    FROM tags
    WHERE name = ?
  `)

  const linkTag = db.prepare(`
    INSERT OR IGNORE INTO journal_tags (
      journal_id,
      tag_id
    )
    VALUES (?, ?)
  `)

  const insertImage = db.prepare(`
    INSERT INTO journal_images (journal_id, filename, kind, created_at)
    VALUES (?, ?, ?, ?)
  `)

  const run = db.transaction((items) => {
    const now = new Date().toISOString()

    let count = 0

    for (const item of items) {
      const result = insertJournal.run(
        item.title ?? '',
        item.content ?? '',
        item.created_at ?? now,
        item.updated_at ?? now,
        item.favorite ? 1 : 0,
        item.deleted ? 1 : 0,
        item.deleted_at ?? null,
      )

      const journalId = result.lastInsertRowid

      // 导入时携带的媒体（文件名已保存到 images 目录）
      const mediaItems = Array.isArray(item.media) ? item.media : []

      for (const media of mediaItems) {
        const filename = String(media?.filename ?? '').trim()

        if (!filename) {
          continue
        }

        insertImage.run(
          journalId,
          filename,
          media?.kind === 'video' ? 'video' : 'image',
          now,
        )
      }

      const tagNames = Array.isArray(item.tags) ? item.tags : []

      for (const rawName of tagNames) {
        const name = String(rawName ?? '').trim()

        if (!name) {
          continue
        }

        insertTag.run(name, now)

        const tag = selectTag.get(name)

        if (tag) {
          linkTag.run(journalId, tag.id)
        }
      }

      count++
    }

    return count
  })

  return run(list)
}

// ================================
// 分类相关操作
// ================================

// 获取所有分类（含未删除日记数量）
function getAllCategories() {
  const db = getDatabase()

  return db.prepare(`
    SELECT
      categories.id,
      categories.name,
      (
        SELECT COUNT(*)
        FROM journals
        WHERE journals.category_id = categories.id
          AND journals.deleted = 0
      ) AS count
    FROM categories
    ORDER BY categories.id ASC
  `).all()
}

// 新建分类
function createCategory(name) {
  const db = getDatabase()

  const value = String(name ?? '').trim()

  if (!value) {
    return { success: false, error: '分类名不能为空' }
  }

  const existing = db.prepare(`
    SELECT id FROM categories WHERE name = ?
  `).get(value)

  if (existing) {
    return { success: false, error: '已存在同名分类' }
  }

  const result = db.prepare(`
    INSERT INTO categories (name, created_at) VALUES (?, ?)
  `).run(value, new Date().toISOString())

  return {
    success: true,
    category: { id: result.lastInsertRowid, name: value, count: 0 },
  }
}

// 重命名分类
function renameCategory(id, name) {
  const db = getDatabase()

  const value = String(name ?? '').trim()

  if (!value) {
    return { success: false, error: '分类名不能为空' }
  }

  const current = db.prepare(`
    SELECT id, name FROM categories WHERE id = ?
  `).get(id)

  if (!current) {
    return { success: false, error: '分类不存在' }
  }

  const existing = db.prepare(`
    SELECT id FROM categories WHERE name = ? AND id <> ?
  `).get(value, id)

  if (existing) {
    return { success: false, error: '已存在同名分类' }
  }

  db.prepare(`
    UPDATE categories SET name = ? WHERE id = ?
  `).run(value, id)

  return { success: true, category: { id, name: value } }
}

// 删除分类（日记保留，只清除归属）
function deleteCategory(id) {
  const db = getDatabase()

  db.prepare(`
    UPDATE journals SET category_id = NULL WHERE category_id = ?
  `).run(id)

  const result = db.prepare(`
    DELETE FROM categories WHERE id = ?
  `).run(id)

  return { success: result.changes > 0 }
}

// 设置某篇日记的分类
function setJournalCategory(journalId, categoryId) {
  const db = getDatabase()

  const result = db.prepare(`
    UPDATE journals SET category_id = ? WHERE id = ?
  `).run(categoryId ?? null, journalId)

  return { success: result.changes > 0 }
}

// ================================
// 日记图片
// ================================

// 获取某篇日记的所有媒体
function getJournalImages(journalId) {
  const db = getDatabase()

  return db.prepare(`
    SELECT id, journal_id, filename, kind
    FROM journal_images
    WHERE journal_id = ?
    ORDER BY id ASC
  `).all(journalId)
}

// 获取所有日记的媒体（启动时一次性加载）
function getAllJournalImages() {
  const db = getDatabase()

  return db.prepare(`
    SELECT id, journal_id, filename, kind
    FROM journal_images
    ORDER BY id ASC
  `).all()
}

// 新增媒体记录
function addJournalImage(journalId, filename, kind = 'image') {
  const db = getDatabase()

  const result = db.prepare(`
    INSERT INTO journal_images (journal_id, filename, kind, created_at)
    VALUES (?, ?, ?, ?)
  `).run(journalId, filename, kind, new Date().toISOString())

  return {
    id: result.lastInsertRowid,
    journal_id: journalId,
    filename,
    kind,
  }
}

// 删除图片记录，返回被删除的文件名
function removeJournalImage(id) {
  const db = getDatabase()

  const row = db.prepare(`
    SELECT filename FROM journal_images WHERE id = ?
  `).get(id)

  const result = db.prepare(`
    DELETE FROM journal_images WHERE id = ?
  `).run(id)

  return {
    success: result.changes > 0,
    filename: row?.filename ?? null,
  }
}

module.exports = {
  initDatabase,
  getDatabase,
  getAllJournals,
  getDeletedJournals,
  getAllJournalsWithDeleted,
  importJournals,
  updateJournal,
  deleteJournal,
  restoreJournal,
  permanentlyDeleteJournal,
  toggleFavorite,
  cleanupExpiredJournals,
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
  removeJournalImage,
}

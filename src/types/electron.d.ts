export { }

interface JournalData {
  title: string
  content: string
}

interface Journal {
  id: number
  title: string
  content: string
  created_at: string
  updated_at: string
  favorite: number
  deleted_at: string | null
}

declare global {
  interface Window {
    electronAPI: {
      createJournal(data: JournalData): Promise<Journal>

      listJournals(): Promise<Journal[]>

      updateJournal(
        id: number,
        data: {
          title: string
          content: string
        },
      ): Promise<{
        success: boolean
        updated_at: string
      }>

      deleteJournal(
        id: number,
      ): Promise<{
        success: boolean
      }>

      listDeletedJournals(): Promise<Journal[]>

      restoreJournal(
        id: number,
      ): Promise<{
        success: boolean
      }>

      permanentlyDeleteJournal(
        id: number,
      ): Promise<{
        success: boolean
      }>

      toggleFavorite(
        id: number,
      ): Promise<{
        success: boolean
        favorite?: boolean
      }>

      // 获取所有标签
      getAllTags(): Promise<{
        id: number
        name: string
      }[]>

      // 获取某篇日记的标签
      getJournalTags(
        journalId: number,
      ): Promise<{
        id: number
        name: string
      }[]>

      // 获取所有日记与标签的关联关系
      listAllJournalTags(): Promise<{
        journal_id: number
        tag_id: number
        name: string
      }[]>

      // 给日记添加标签
      addTagToJournal(
        journalId: number,
        tagName: string,
      ): Promise<{
        id: number
        name: string
      } | null>

      // 从日记中移除标签
      removeTagFromJournal(
        journalId: number,
        tagId: number,
      ): Promise<boolean>

      // 重命名标签
      renameTag(
        tagId: number,
        newName: string,
      ): Promise<{
        success: boolean
        tag?: {
          id: number
          name: string
        }
        error?: string
      }>

      // 删除标签
      deleteTag(
        tagId: number,
      ): Promise<{
        success: boolean
      }>

      // ===== 分类 =====

      listCategories(): Promise<{
        id: number
        name: string
        count: number
      }[]>

      createCategory(name: string): Promise<{
        success: boolean
        category?: {
          id: number
          name: string
          count: number
        }
        error?: string
      }>

      renameCategory(
        id: number,
        name: string,
      ): Promise<{
        success: boolean
        category?: {
          id: number
          name: string
        }
        error?: string
      }>

      deleteCategory(
        id: number,
      ): Promise<{
        success: boolean
      }>

      setJournalCategory(
        journalId: number,
        categoryId: number | null,
      ): Promise<{
        success: boolean
      }>

      // ===== 日记图片 =====

      pickJournalImages(journalId: number): Promise<{
        success: boolean
        canceled?: boolean
        images: {
          id: number
          journal_id: number
          filename: string
          kind: string
        }[]
      }>

      removeJournalImage(
        id: number,
      ): Promise<{
        success: boolean
      }>

      listAllJournalImages(): Promise<{
        id: number
        journal_id: number
        filename: string
        kind: string
      }[]>

      // 导出为 Markdown
      exportMarkdown(): Promise<{
        success: boolean
        canceled?: boolean
        count?: number
        dir?: string
        error?: string
      }>

      // 导出 JSON 备份
      exportJson(): Promise<{
        success: boolean
        canceled?: boolean
        count?: number
        file?: string
        error?: string
      }>

      // 从 JSON 备份导入
      importJson(): Promise<{
        success: boolean
        canceled?: boolean
        count?: number
        error?: string
      }>

      // 备份数据库文件
      backupDatabase(): Promise<{
        success: boolean
        canceled?: boolean
        file?: string
        error?: string
      }>

      // 选择并读取 Apple 手记导出内容
      pickAppleJournal(kind: 'zip' | 'folder'): Promise<{
        success: boolean
        canceled?: boolean
        entries?: {
          name: string
          mtime: number
          html: string
          media?: {
            filename: string
            kind: string
          }[]
        }[]
        error?: string
      }>

      // 批量导入已解析好的外部日记
      importEntries(
        list: {
          title: string
          content: string
          created_at: string
          updated_at: string
          media?: {
            filename: string
            kind: string
          }[]
        }[],
      ): Promise<{
        success: boolean
        count?: number
        error?: string
      }>
    }
  }
}

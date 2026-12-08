import { computed, ref, watch } from 'vue'

export interface Category {
    id: number
    name: string
}

export interface JournalImage {
    id: number
    url: string
    kind: 'image' | 'video'
}

export interface JournalEntry {
    id: number
    title: string
    content: string
    createdAt: number
    updatedAt: number
    favorite: boolean
    deletedAt: number | null
    categoryId: number | null
    images: JournalImage[]
}

export function useJournal() {
    const entries = ref<JournalEntry[]>([])
    const deletedEntries = ref<JournalEntry[]>([])
    const selectedId = ref<number | null>(null)

    const searchText = ref('')
    const showFavoritesOnly = ref(false)
    const showDeletedOnly = ref(false)

    // 分类相关状态
    const categories = ref<Category[]>([])
    const selectedCategoryId = ref<number | null>(null)

    // 保存状态：saving 保存中 / saved 已保存 / error 保存失败
    const saveStatus = ref<'saved' | 'saving' | 'error'>('saved')

    // 计算当前选中的日记条目
    const selectedEntry = computed(() => {
        if (showDeletedOnly.value) {
            return (
                deletedEntries.value.find(
                    (entry) => entry.id === selectedId.value,
                ) ?? null
            )
        }

        return (
            entries.value.find(
                (entry) => entry.id === selectedId.value,
            ) ?? null
        )
    })

    // 计算两个时间戳之间的天数差
    const getDayDifference = (timestamp: number) => {
        const date = new Date(timestamp)
        const current = new Date()

        const startOfDay = (value: Date) =>
            new Date(
                value.getFullYear(),
                value.getMonth(),
                value.getDate(),
            ).getTime()

        return Math.floor(
            (startOfDay(current) - startOfDay(date)) / 86400000,
        )
    }

    // 根据搜索关键词过滤日记，并按更新时间降序排序
    const filteredEntries = computed(() => {
        const keyword = searchText.value.trim().toLowerCase()

        let result = [...entries.value].sort(
            (a, b) => b.updatedAt - a.updatedAt,
        )

        // 只显示收藏
        if (showFavoritesOnly.value) {
            result = result.filter((entry) => entry.favorite)
        }

        // 只显示选中分类下的日记
        if (selectedCategoryId.value !== null) {
            result = result.filter(
                (entry) => entry.categoryId === selectedCategoryId.value,
            )
        }

        // 搜索：标题、正文
        if (!keyword) {
            return result
        }

        return result.filter((entry) => {
            return (
                entry.title.toLowerCase().includes(keyword) ||
                entry.content.toLowerCase().includes(keyword)
            )
        })
    })

    // 搜索或过滤条件变化时，保证编辑器与列表保持一致：
    // 当前日记仍符合条件就保持不动，否则自动切到第一条结果。
    // 只监听筛选条件（不监听 filteredEntries），
    // 避免用户正在编辑正文时被"切换走"。
    watch(
        [
            searchText,
            showFavoritesOnly,
            showDeletedOnly,
            selectedCategoryId,
        ],
        () => {
            // 回收站使用独立列表
            if (showDeletedOnly.value) {
                return
            }

            const list = filteredEntries.value

            const stillVisible =
                selectedId.value !== null &&
                list.some((entry) => entry.id === selectedId.value)

            if (stillVisible) {
                return
            }

            selectedId.value = list[0]?.id ?? null
        },
    )

    // 今天
    const todayEntries = computed(() => {
        return filteredEntries.value.filter(
            (entry) => getDayDifference(entry.updatedAt) === 0,
        )
    })

    // 昨天
    const yesterdayEntries = computed(() => {
        return filteredEntries.value.filter(
            (entry) => getDayDifference(entry.updatedAt) === 1,
        )
    })

    // 更早
    const olderEntries = computed(() => {
        return filteredEntries.value.filter(
            (entry) => getDayDifference(entry.updatedAt) > 1,
        )
    })

    // 当前选中的标签
    // 当前选中的分类
    const selectedCategory = computed(() => {
        return (
            categories.value.find(
                (item) => item.id === selectedCategoryId.value,
            ) ?? null
        )
    })

    // 所有分类及其对应的日记数量
    const categoriesWithCount = computed(() => {
        return categories.value.map((item) => ({
            id: item.id,
            name: item.name,
            count: entries.value.filter(
                (entry) => entry.categoryId === item.id,
            ).length,
        }))
    })

    // 侧边栏统计：连续记录天数、今年篇数、今年字数
    const journalStats = computed(() => {
        const now = new Date()
        const currentYear = now.getFullYear()

        let entriesThisYear = 0
        let charsThisYear = 0

        // 用创建日期判断，导入的历史日记也能正确计入
        const dayKeys = new Set<string>()

        const dayKey = (date: Date) =>
            `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`

        for (const entry of entries.value) {
            const date = new Date(entry.createdAt)

            if (Number.isNaN(date.getTime())) {
                continue
            }

            dayKeys.add(dayKey(date))

            if (date.getFullYear() === currentYear) {
                entriesThisYear++
                charsThisYear += entry.content.replace(/\s/g, '').length
            }
        }

        // 连续记录：从今天（或昨天）往前数
        let streak = 0
        const cursor = new Date()
        cursor.setHours(0, 0, 0, 0)

        if (!dayKeys.has(dayKey(cursor))) {
            cursor.setDate(cursor.getDate() - 1)
        }

        while (dayKeys.has(dayKey(cursor))) {
            streak++
            cursor.setDate(cursor.getDate() - 1)
        }

        return {
            streak,
            entriesThisYear,
            charsThisYear,
            total: entries.value.length,
            favorites: entries.value.filter((entry) => entry.favorite).length,
        }
    })

    // 将 SQLite 数据转换成 Vue 使用的 JournalEntry
    const convertJournal = (journal: {
        id: number
        title: string
        content: string
        created_at: string
        updated_at: string
        favorite: number
        deleted_at: string | null
        category_id?: number | null
    }): JournalEntry => {
        return {
            id: journal.id,
            title: journal.title,
            content: journal.content,
            createdAt: new Date(journal.created_at).getTime(),
            updatedAt: new Date(journal.updated_at).getTime(),
            favorite: Boolean(journal.favorite),
            deletedAt: journal.deleted_at
                ? new Date(journal.deleted_at).getTime()
                : null,
            categoryId: journal.category_id ?? null,
            images: [],
        }
    }

    // 从 SQLite 加载日记
    const loadEntries = async () => {
        try {
            const journals = await window.electronAPI.listJournals()

            // 一次性加载所有图片，避免逐条查询
            let imageRows: {
                id: number
                journal_id: number
                filename: string
                kind: string
            }[] = []

            try {
                imageRows = await window.electronAPI.listAllJournalImages()
            } catch (error) {
                console.warn('加载图片失败：', error)
            }

            const imageMap = new Map<
                number,
                { id: number; url: string; kind: 'image' | 'video' }[]
            >()

            for (const row of imageRows) {
                const list = imageMap.get(row.journal_id) ?? []
                list.push({
                    id: row.id,
                    url: `journal-image://local/${row.filename}`,
                    kind: row.kind === 'video' ? 'video' : 'image',
                })
                imageMap.set(row.journal_id, list)
            }

            entries.value = journals.map((journal) => ({
                ...convertJournal(journal),
                images: imageMap.get(journal.id) ?? [],
            }))

            selectedId.value = entries.value[0]?.id ?? null
            saveStatus.value = 'saved'

            console.log('SQLite 日记加载成功：', entries.value)
        } catch (error) {
            console.error('加载 SQLite 日记失败：', error)
        }
    }

    // 从 SQLite 加载回收站日记
    const loadDeletedEntries = async () => {
        try {
            const journals = await window.electronAPI.listDeletedJournals()

            deletedEntries.value = journals.map(convertJournal)
        } catch (error) {
            console.error('加载回收站日记失败：', error)
            return []
        }
    }

    // 加载所有分类
    const loadCategories = async () => {
        try {
            categories.value = await window.electronAPI.listCategories()
        } catch (error) {
            console.error('加载分类失败：', error)
        }
    }

    // 创建新的日记条目（若当前选中了分类，则自动归入该分类）
    const createEntry = async (): Promise<JournalEntry> => {
        const journal = await window.electronAPI.createJournal({
            title: '',
            content: '',
        })

        const categoryId = selectedCategoryId.value

        if (categoryId !== null) {
            await window.electronAPI.setJournalCategory(journal.id, categoryId)
        }

        return {
            id: journal.id,
            title: journal.title,
            content: journal.content,
            createdAt: new Date(journal.created_at).getTime(),
            updatedAt: new Date(journal.updated_at).getTime(),
            favorite: Boolean(journal.favorite),
            deletedAt: null,
            categoryId,
            images: [],
        }
    }

    // 删除当前选中的日记到回收站
    const deleteEntry = async () => {
        const current = selectedEntry.value

        if (!current) {
            return
        }

        // 过滤视图（收藏或分类过滤）下，记录当前日记在过滤结果中的位置
        const currentId = current.id

        const isFilteredView =
            showFavoritesOnly.value || selectedCategoryId.value !== null

        const filteredIndex = isFilteredView
            ? filteredEntries.value.findIndex(
                (entry) => entry.id === currentId,
            )
            : -1

        // 先从 SQLite 删除
        try {
            const result = await window.electronAPI.deleteJournal(current.id)

            if (!result.success) {
                console.error('SQLite 删除失败：没有找到对应日记')
                return
            }
        } catch (error) {
            console.error('SQLite 删除失败：', error)
            return
        }

        // SQLite 删除成功后，加入回收站列表
        deletedEntries.value.unshift(current)

        // SQLite 删除成功后，再更新 Vue 列表
        const index = entries.value.findIndex(
            (entry) => entry.id === current.id,
        )

        entries.value = entries.value.filter(
            (entry) => entry.id !== current.id,
        )

        // 当前在过滤视图（收藏或标签）
        if (isFilteredView) {
            const remainingEntries = filteredEntries.value

            if (remainingEntries.length === 0) {
                selectedId.value = null
            } else if (remainingEntries[filteredIndex]) {
                // 优先选择当前日记后面的下一篇
                selectedId.value = remainingEntries[filteredIndex].id
            } else {
                // 当前已经是最后一篇，选择上一篇
                selectedId.value =
                    remainingEntries[remainingEntries.length - 1]?.id ?? null
            }

            return
        }

        // 当前在所有日记
        if (entries.value.length === 0) {
            selectedId.value = null
        } else if (entries.value[index]) {
            // 优先选择当前日记后面的下一篇
            selectedId.value = entries.value[index].id
        } else {
            // 当前已经是最后一篇，选择上一篇
            selectedId.value =
                entries.value[entries.value.length - 1]?.id ?? null
        }
    }

    // 恢复回收站中的日记条目
    const restoreEntry = async (id: number) => {
        try {
            const result = await window.electronAPI.restoreJournal(id)

            if (!result.success) {
                console.error('恢复日记失败')
                return false
            }

            const entry = deletedEntries.value.find(
                (entry) => entry.id === id,
            )

            if (!entry) {
                return false
            }

            // 记录当前日记在回收站中的位置
            const currentIndex = deletedEntries.value.findIndex(
                (entry) => entry.id === id,
            )

            // 从回收站移除
            deletedEntries.value = deletedEntries.value.filter(
                (entry) => entry.id !== id,
            )

            // 放回正常日记列表
            entries.value.unshift(entry)

            // 恢复后自动选择回收站中的相邻日记
            const remainingEntries = deletedEntries.value

            if (remainingEntries.length === 0) {
                selectedId.value = null
            } else if (remainingEntries[currentIndex]) {
                // 优先选择原来位置后面的下一篇
                selectedId.value = remainingEntries[currentIndex].id
            } else {
                // 如果当前已经是最后一篇，就选择上一篇
                selectedId.value =
                    remainingEntries[remainingEntries.length - 1]?.id ?? null
            }

            return true
        } catch (error) {
            console.error('恢复日记失败：', error)
            return false
        }
    }

    // 永久删除回收站中的日记条目
    const permanentlyDeleteEntry = async (id: number) => {
        try {
            const result =
                await window.electronAPI.permanentlyDeleteJournal(id)

            if (!result.success) {
                console.error('永久删除日记失败')
                return false
            }

            // 记录当前日记在回收站中的位置
            const currentIndex = deletedEntries.value.findIndex(
                (entry) => entry.id === id,
            )

            // 从回收站列表中移除
            deletedEntries.value = deletedEntries.value.filter(
                (entry) => entry.id !== id,
            )

            const remainingEntries = deletedEntries.value

            // 如果当前选中的正好是被永久删除的日记
            if (selectedId.value === id) {
                if (remainingEntries.length === 0) {
                    selectedId.value = null
                } else if (remainingEntries[currentIndex]) {
                    // 优先选择原来位置后面的下一篇
                    selectedId.value = remainingEntries[currentIndex].id
                } else {
                    // 如果当前已经是最后一篇，就选择上一篇
                    selectedId.value =
                        remainingEntries[remainingEntries.length - 1]?.id ?? null
                }
            }

            return true
        } catch (error) {
            console.error('永久删除日记失败：', error)
            return false
        }
    }

    // 切换收藏状态
    const toggleFavorite = async () => {
        const current = selectedEntry.value

        if (!current) {
            return
        }

        try {
            const result = await window.electronAPI.toggleFavorite(current.id)

            if (!result.success || result.favorite === undefined) {
                console.error('SQLite 收藏状态更新失败')
                return
            }

            const currentIndex = filteredEntries.value.findIndex(
                (entry) => entry.id === current.id,
            )

            // SQLite 更新成功后，再更新 Vue
            current.favorite = result.favorite

            // 如果当前处于收藏夹，并且刚刚取消了收藏
            if (showFavoritesOnly.value && !current.favorite) {
                const remainingEntries = filteredEntries.value

                // 优先选择当前日记后面的下一篇
                if (remainingEntries[currentIndex]) {
                    selectedId.value = remainingEntries[currentIndex].id
                } else {
                    // 如果当前已经是最后一篇，就选择上一页最后一篇
                    selectedId.value =
                        remainingEntries[remainingEntries.length - 1]?.id ?? null
                }
            }

        } catch (error) {
            console.error('更新收藏状态失败：', error)
        }
    }

    // ===== 分类操作 =====

    // 新建分类
    const createCategory = async (name: string) => {
        try {
            const result = await window.electronAPI.createCategory(name)

            if (result.success) {
                await loadCategories()
            }

            return result
        } catch (error) {
            console.error('新建分类失败：', error)
            return { success: false, error: '新建分类失败' }
        }
    }

    // 重命名分类
    const renameCategory = async (id: number, name: string) => {
        try {
            const result = await window.electronAPI.renameCategory(id, name)

            if (result.success) {
                await loadCategories()
            }

            return result
        } catch (error) {
            console.error('重命名分类失败：', error)
            return { success: false, error: '重命名失败' }
        }
    }

    // 删除分类（日记保留，只清除归属）
    const deleteCategory = async (id: number) => {
        try {
            const result = await window.electronAPI.deleteCategory(id)

            if (!result.success) {
                return result
            }

            for (const entry of [...entries.value, ...deletedEntries.value]) {
                if (entry.categoryId === id) {
                    entry.categoryId = null
                }
            }

            await loadCategories()

            // 如果正在按这个分类过滤，退回所有日记
            if (selectedCategoryId.value === id) {
                selectedCategoryId.value = null
                selectedId.value = null
            }

            return result
        } catch (error) {
            console.error('删除分类失败：', error)
            return { success: false }
        }
    }

    // 设置某篇日记的分类
    const setEntryCategory = async (
        journalId: number,
        categoryId: number | null,
    ) => {
        try {
            const result = await window.electronAPI.setJournalCategory(
                journalId,
                categoryId,
            )

            if (!result.success) {
                return result
            }

            const entry =
                entries.value.find((item) => item.id === journalId) ??
                deletedEntries.value.find((item) => item.id === journalId)

            if (entry) {
                entry.categoryId = categoryId
            }

            return result
        } catch (error) {
            console.error('设置分类失败：', error)
            return { success: false }
        }
    }

    // ===== 图片 =====

    // 为某篇日记添加图片
    const addImages = async (journalId: number) => {
        try {
            const result =
                await window.electronAPI.pickJournalImages(journalId)

            if (!result.success) {
                return result
            }

            const entry =
                entries.value.find((item) => item.id === journalId) ??
                deletedEntries.value.find((item) => item.id === journalId)

            if (entry) {
                entry.images = [
                    ...entry.images,
                    ...result.images.map((row) => ({
                        id: row.id,
                        url: `journal-image://local/${row.filename}`,
                        kind: (row.kind === 'video' ? 'video' : 'image') as
                            | 'image'
                            | 'video',
                    })),
                ]
            }

            return result
        } catch (error) {
            console.error('添加图片失败：', error)
            return { success: false, images: [] }
        }
    }

    // 删除某张图片
    const removeImage = async (journalId: number, imageId: number) => {
        try {
            const result =
                await window.electronAPI.removeJournalImage(imageId)

            if (!result.success) {
                return false
            }

            const entry =
                entries.value.find((item) => item.id === journalId) ??
                deletedEntries.value.find((item) => item.id === journalId)

            if (entry) {
                entry.images = entry.images.filter(
                    (image) => image.id !== imageId,
                )
            }

            return true
        } catch (error) {
            console.error('删除图片失败：', error)
            return false
        }
    }

    // 更新日记条目
    const updateEntry = async (
        id: number,
        title: string,
        content: string,
    ) => {
        try {
            const result = await window.electronAPI.updateJournal(id, {
                title,
                content,
            })

            if (!result.success) {
                console.error('SQLite 更新失败：没有找到对应日记')
                return false
            }

            const entry = entries.value.find((entry) => entry.id === id)

            if (entry) {
                entry.title = title
                entry.content = content
                entry.updatedAt = new Date(result.updated_at).getTime()
            }

            return true
        } catch (error) {
            console.error('SQLite 更新失败：', error)
            return false
        }
    }

    let saveTimer: ReturnType<typeof setTimeout> | null = null

    // 记录哪篇日记还有未落盘的改动。
    // 不依赖"当前选中项"，避免切换日记后把改动写到错误的日记上。
    let pendingEntryId: number | null = null

    // 立即写入待保存的改动
    const flushPendingSave = async () => {
        if (saveTimer) {
            clearTimeout(saveTimer)
            saveTimer = null
        }

        if (pendingEntryId === null) {
            return
        }

        const id = pendingEntryId
        pendingEntryId = null

        const entry = entries.value.find((item) => item.id === id)

        if (entry) {
            const ok = await updateEntry(entry.id, entry.title, entry.content)
            saveStatus.value = ok ? 'saved' : 'error'
        }
    }

    // 保存当前选中的日记条目
    const saveCurrentEntry = async () => {
        // 先把挂起的改动落盘，再保存当前条目
        await flushPendingSave()

        const entry = selectedEntry.value

        if (!entry) {
            saveStatus.value = 'saved'
            return
        }

        const ok = await updateEntry(
            entry.id,
            entry.title,
            entry.content,
        )

        saveStatus.value = ok ? 'saved' : 'error'
    }

    // 处理内容变化，延迟保存
    const scheduleSave = () => {
        if (saveTimer) {
            clearTimeout(saveTimer)
        }

        saveTimer = setTimeout(() => {
            flushPendingSave()
        }, 500)
    }

    // 处理内容变化，更新更新时间并延迟保存
    const handleContentChange = () => {
        const entry = selectedEntry.value

        if (!entry) {
            return
        }

        entry.updatedAt = Date.now()
        pendingEntryId = entry.id
        saveStatus.value = 'saving'

        scheduleSave()
    }

    // ===== 浏览 / 编辑模式 =====

    // 正在编辑的日记 id；与 selectedId 不一致即表示处于只读浏览态
    const editingEntryId = ref<number | null>(null)

    const isEditing = computed(
        () =>
            editingEntryId.value !== null &&
            editingEntryId.value === selectedId.value,
    )

    // 进入编辑模式
    const startEditing = () => {
        const entry = selectedEntry.value

        if (!entry) {
            return
        }

        editingEntryId.value = entry.id
    }

    // 退出编辑模式（先把待保存的改动落盘）
    const stopEditing = async () => {
        editingEntryId.value = null

        await flushPendingSave()
    }

    // 切换编辑模式
    const toggleEditing = async () => {
        if (isEditing.value) {
            await stopEditing()
            return
        }

        startEditing()
    }

    return {
        entries,
        deletedEntries,
        selectedId,
        selectedEntry,

        searchText,
        filteredEntries,
        showFavoritesOnly,
        showDeletedOnly,
        saveStatus,
        isEditing,
        todayEntries,
        yesterdayEntries,
        olderEntries,

        categories,
        selectedCategoryId,
        selectedCategory,
        categoriesWithCount,
        journalStats,

        loadEntries,
        createEntry,
        updateEntry,
        deleteEntry,
        loadDeletedEntries,
        restoreEntry,
        permanentlyDeleteEntry,
        handleContentChange,
        saveCurrentEntry,
        startEditing,
        stopEditing,
        toggleEditing,
        toggleFavorite,
        loadCategories,
        createCategory,
        renameCategory,
        deleteCategory,
        setEntryCategory,
        addImages,
        removeImage,
    }
}

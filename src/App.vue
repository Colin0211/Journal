<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { useJournal } from './composables/useJournal'
import Editor from './components/Editor.vue'
import Sidebar from './components/Sidebar.vue'
import EntryList from './components/EntryList.vue'
import DataPanel from './components/DataPanel.vue'
import { useKeyboardShortcuts } from './composables/useKeyboardShortcuts'

const {

  entries,
  deletedEntries,
  selectedId,
  selectedEntry,

  loadEntries,
  loadDeletedEntries,

  createEntry,
  deleteEntry,
  restoreEntry,
  permanentlyDeleteEntry,

  handleContentChange,
  saveCurrentEntry,
  toggleFavorite,
  searchText,
  filteredEntries,
  showFavoritesOnly,
  showDeletedOnly,
  saveStatus,

  categories,
  selectedCategoryId,
  selectedCategory,
  categoriesWithCount,
  journalStats,

  loadCategories,
  createCategory,
  renameCategory,
  deleteCategory,
  setEntryCategory,
  addImages,
  removeImage,
  isEditing,
  startEditing,
  toggleEditing,
} = useJournal()

const editorRef = ref<InstanceType<typeof Editor> | null>(null)

//EntryList 组件引用
const entryListRef = ref<InstanceType<typeof EntryList> | null>(null)

// 数据与备份面板
const showSettings = ref(false)

// 两栏结构：右栏显示「气泡列表」还是「单篇详情」
const view = ref<'list' | 'detail'>('list')

// 选择某篇日记 → 进入详情
const selectEntry = async (id: number) => {
  selectedId.value = id
  view.value = 'detail'

  await nextTick()
}

// 返回列表
const backToList = () => {
  view.value = 'list'
}

// 详情页失去选中日记（例如被删除）时，退回列表
watch(selectedEntry, (entry) => {
  if (!entry && view.value === 'detail') {
    view.value = 'list'
  }
})

// 新建日记
const newEntry = async () => {
  // 清空搜索，保证新建的日记一定可见
  searchText.value = ''

  const entry = await createEntry()

  entries.value.unshift(entry)
  selectedId.value = entry.id
  view.value = 'detail'

  await nextTick()

  // 新建的日记直接进入编辑模式
  startEditing()

  editorRef.value?.focusTitle()
}

// 处理过滤器变化
const handleFilterChange = async (
  type: 'all' | 'favorites' | 'deleted',
) => {
  showFavoritesOnly.value = type === 'favorites'
  showDeletedOnly.value = type === 'deleted'
  selectedCategoryId.value = null
  view.value = 'list'

  // 回收站没有搜索框，清空搜索避免"看不见的过滤"
  if (type === 'deleted') {
    searchText.value = ''
    await loadDeletedEntries()

    selectedId.value = deletedEntries.value[0]?.id ?? null

    return
  }

  if (type === 'favorites') {
    selectedId.value = filteredEntries.value[0]?.id ?? null

    return
  }

  selectedId.value = entries.value[0]?.id ?? null
}

// 选中某个分类，只显示该分类下的日记
const selectCategory = (categoryId: number) => {
  showFavoritesOnly.value = false
  showDeletedOnly.value = false
  searchText.value = ''
  selectedCategoryId.value = categoryId
  view.value = 'list'

  selectedId.value = filteredEntries.value[0]?.id ?? null
}

// 设置当前日记所属分类
const handleSetCategory = async (categoryId: number | null) => {
  const entry = selectedEntry.value

  if (!entry) {
    return
  }

  await setEntryCategory(entry.id, categoryId)
}

// 新建 / 重命名 / 删除分类
const handleCreateCategory = async (name: string) => {
  await createCategory(name)
}
const handleRenameCategory = async (id: number, name: string) => {
  await renameCategory(id, name)
}

const handleDeleteCategory = async (id: number) => {
  await deleteCategory(id)
}

// 导入备份后重新加载数据
const handleImported = async () => {
  await loadEntries()
  await loadCategories()
}

// 给当前日记添加 / 移除图片
const handleAddImage = async () => {
  const entry = selectedEntry.value

  if (!entry) {
    return
  }

  await addImages(entry.id)
}

const handleRemoveImage = async (imageId: number) => {
  const entry = selectedEntry.value

  if (!entry) {
    return
  }

  await removeImage(entry.id, imageId)
}

// 删除当前日记后回到列表
const handleDeleteCurrent = async () => {
  await deleteEntry()
  view.value = 'list'
}

// 恢复后回到列表
const handleRestore = async (id: number) => {
  await restoreEntry(id)
  view.value = 'list'
}

// 永久删除后回到列表
const handlePermanentDelete = async (id: number) => {
  await permanentlyDeleteEntry(id)
  view.value = 'list'
}

// 处理键盘快捷键
useKeyboardShortcuts({
  onNewEntry: newEntry,

  onSearch: async () => {
    view.value = 'list'
    await nextTick()
    entryListRef.value?.searchInput?.focus()
  },

  onSave: () => {
    saveCurrentEntry()
  },

  onEscape: () => {
    if (
      document.activeElement ===
      entryListRef.value?.searchInput
    ) {
      searchText.value = ''
      entryListRef.value?.searchInput?.blur()
    }
  },
})

//加载SQLite数据库
onMounted(async () => {
  await loadEntries()
  await loadCategories()
})
</script>

<template>
  <div class="journal-app">

    <!-- 左栏：侧边栏（统计 + 日记 + 分类） -->
    <Sidebar :entry-count="entries.length" :show-favorites-only="showFavoritesOnly" :show-deleted-only="showDeletedOnly"
      :selected-category-id="selectedCategoryId" :stats="journalStats" :categories="categoriesWithCount"
      @new-entry="newEntry" @filter-change="handleFilterChange" @select-category="selectCategory"
      @create-category="handleCreateCategory" @rename-category="handleRenameCategory"
      @delete-category="handleDeleteCategory" @open-settings="showSettings = true" />

    <!-- 右栏：气泡列表 -->
    <EntryList v-if="view === 'list'" ref="entryListRef" :entries="entries" :selected-id="selectedId"
      :search-text="searchText" :filtered-entries="filteredEntries" :deleted-entries="deletedEntries"
      :show-deleted-only="showDeletedOnly" :show-favorites-only="showFavoritesOnly"
      :selected-category-id="selectedCategoryId" :selected-category-name="selectedCategory?.name ?? null"
      @update:search-text="searchText = $event" @select-entry="selectEntry" @new-entry="newEntry" />

    <!-- 右栏：单篇详情 / 编辑器 -->
    <Editor v-else ref="editorRef" :entry="selectedEntry" :is-deleted="showDeletedOnly"
      :is-favorites="showFavoritesOnly" :is-searching="searchText.trim().length > 0" :save-status="saveStatus"
      :is-editing="isEditing" :categories="categories" @back="backToList" @toggle-favorite="toggleFavorite"
      @delete="handleDeleteCurrent" @restore="handleRestore" @toggle-edit="toggleEditing"
      @permanently-delete="handlePermanentDelete" @content-change="handleContentChange" @new-entry="newEntry"
      @set-category="handleSetCategory" @add-image="handleAddImage" @remove-image="handleRemoveImage" />

    <!-- 数据与备份面板 -->
    <DataPanel v-if="showSettings" @close="showSettings = false" @imported="handleImported" />
  </div>
</template>

<style scoped>
.journal-app {
  width: 100vw;
  height: 100vh;
  display: flex;
  overflow: hidden;
  color: #1d1d1f;
  background: #f6f5fa;
}
</style>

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
  showTagsOnly,
  saveStatus,
  todayEntries,
  yesterdayEntries,
  olderEntries,

  tags,
  selectedTagId,
  selectedTag,
  tagsWithCount,
  journalStats,

  loadTags,
  addTagToEntry,
  removeTagFromEntry,
  renameTag,
  deleteTag,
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
  showTagsOnly.value = false
  selectedTagId.value = null
  view.value = 'list'

  // 回收站没有搜索框，清空搜索避免"看不见的过滤"
  if (type === 'deleted') {
    searchText.value = ''
  }

  if (type === 'deleted') {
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

// 选中某个标签，过滤出该标签下的日记
const selectTag = (tagId: number) => {
  showFavoritesOnly.value = false
  showDeletedOnly.value = false
  showTagsOnly.value = true
  searchText.value = ''
  selectedTagId.value = tagId
  view.value = 'list'

  selectedId.value = filteredEntries.value[0]?.id ?? null
}

// 给当前日记添加标签
const handleAddTag = async (name: string) => {
  const entry = selectedEntry.value

  if (!entry) {
    return
  }

  await addTagToEntry(entry.id, name)
}

// 从当前日记移除标签
const handleRemoveTag = async (tagId: number) => {
  const entry = selectedEntry.value

  if (!entry) {
    return
  }

  await removeTagFromEntry(entry.id, tagId)
}

// 导入备份后重新加载数据
const handleImported = async () => {
  await loadEntries()
  await loadTags()
}

// 重命名标签
const handleRenameTag = async (tagId: number, name: string) => {
  await renameTag(tagId, name)
}

// 删除标签
const handleDeleteTag = async (tagId: number) => {
  await deleteTag(tagId)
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
  await loadTags()
})
</script>

<template>
  <div class="journal-app">

    <!-- 左栏：侧边栏（统计 + 分类 + 标签） -->
    <Sidebar :entry-count="entries.length" :show-favorites-only="showFavoritesOnly" :show-deleted-only="showDeletedOnly"
      :selected-tag-id="selectedTagId" :stats="journalStats" :tags="tagsWithCount" @new-entry="newEntry"
      @filter-change="handleFilterChange" @select-tag="selectTag" @rename-tag="handleRenameTag"
      @delete-tag="handleDeleteTag" @open-settings="showSettings = true" />

    <!-- 右栏：气泡列表 -->
    <EntryList v-if="view === 'list'" ref="entryListRef" :entries="entries" :selected-id="selectedId"
      :search-text="searchText" :today-entries="todayEntries" :yesterday-entries="yesterdayEntries"
      :older-entries="olderEntries" :filtered-entries="filteredEntries" :deleted-entries="deletedEntries"
      :show-deleted-only="showDeletedOnly" :show-favorites-only="showFavoritesOnly" :selected-tag-id="selectedTagId"
      :selected-tag-name="selectedTag?.name ?? null" @update:search-text="searchText = $event"
      @select-entry="selectEntry" @new-entry="newEntry" />

    <!-- 右栏：单篇详情 / 编辑器 -->
    <Editor v-else ref="editorRef" :entry="selectedEntry" :is-deleted="showDeletedOnly"
      :is-favorites="showFavoritesOnly" :is-tags="showTagsOnly" :is-searching="searchText.trim().length > 0"
      :save-status="saveStatus" :is-editing="isEditing" :all-tags="tags" @back="backToList"
      @toggle-favorite="toggleFavorite" @delete="handleDeleteCurrent" @restore="handleRestore"
      @toggle-edit="toggleEditing" @permanently-delete="handlePermanentDelete" @content-change="handleContentChange"
      @new-entry="newEntry" @add-tag="handleAddTag" @remove-tag="handleRemoveTag" />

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

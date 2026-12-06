<script setup lang="ts">
import { computed, ref } from 'vue'
import type { JournalEntry } from '../composables/useJournal'
import TagIcon from './TagIcon.vue'
import TrashIcon from './TrashIcon.vue'

const props = defineProps<{
  entries: JournalEntry[]
  deletedEntries: JournalEntry[]
  selectedId: number | null
  searchText: string
  todayEntries: JournalEntry[]
  yesterdayEntries: JournalEntry[]
  olderEntries: JournalEntry[]
  filteredEntries: JournalEntry[]
  showFavoritesOnly: boolean
  showDeletedOnly: boolean
  selectedTagId: number | null
  selectedTagName: string | null
}>()

const emit = defineEmits<{
  'update:searchText': [value: string]
  selectEntry: [id: number]
  newEntry: []
}>()

const searchInput = ref<HTMLInputElement | null>(null)

const formatListDate = (timestamp: number) => {
  return new Date(timestamp).toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
  })
}

const formatDeletedDate = (timestamp: number | null) => {
  if (!timestamp) {
    return '未知'
  }

  return formatListDate(timestamp)
}

const getRemainingDays = (deletedAt: number) => {
  const expireTime = deletedAt + 30 * 24 * 60 * 60 * 1000
  const remaining = Math.ceil(
    (expireTime - Date.now()) / (24 * 60 * 60 * 1000),
  )

  return Math.max(remaining, 0)
}

// 卡片正文预览：压平换行并截断
const previewOf = (entry: JournalEntry, length = 120) => {
  const text = entry.content.replace(/\s*\n+\s*/g, ' ').trim()

  return text.slice(0, length) || '暂无内容'
}

const pageTitle = computed(() => {
  if (props.showDeletedOnly) {
    return '最近删除'
  }

  if (props.selectedTagId !== null) {
    return props.selectedTagName ? `#${props.selectedTagName}` : '标签'
  }

  if (props.showFavoritesOnly) {
    return '收藏'
  }

  return '所有日记'
})

const pageCount = computed(() => {
  if (props.showDeletedOnly) {
    return `${props.deletedEntries.length} 篇日记`
  }

  if (props.selectedTagId !== null) {
    return `${props.filteredEntries.length} 篇日记`
  }

  if (props.showFavoritesOnly) {
    return `${props.filteredEntries.length} 篇收藏`
  }

  return `${props.entries.length} 篇日记`
})

defineExpose({
  searchInput,
})
</script>

<template>
  <section class="main-panel">
    <header class="main-header">
      <div class="main-heading">
        <h1>{{ pageTitle }}</h1>
        <div class="main-total">{{ pageCount }}</div>
      </div>

      <button v-if="!props.showDeletedOnly" class="new-bubble" title="新建日记" @click="emit('newEntry')">
        ＋
      </button>
    </header>

    <div v-if="!props.showDeletedOnly" class="search-container">
      <div class="search-field">
        <span class="search-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.6-3.6" />
          </svg>
        </span>

        <input ref="searchInput" :value="searchText" type="text" placeholder="搜索标题、正文、标签"
          @input="emit('update:searchText', ($event.target as HTMLInputElement).value)" />

        <kbd v-if="!searchText">Ctrl K</kbd>

        <button v-else class="clear-search" title="清除搜索" @click="emit('update:searchText', '')">
          ×
        </button>
      </div>
    </div>

    <div class="main-scroll">
      <!-- 最近删除 -->
      <section v-if="props.showDeletedOnly" class="bubble-grid">
        <button v-for="entry in props.deletedEntries" :key="entry.id" class="bubble deleted"
          :class="{ selected: props.selectedId === entry.id }" @click="emit('selectEntry', entry.id)">
          <div class="bubble-top">
            <span class="bubble-date">移除于 {{ formatDeletedDate(entry.deletedAt) }}</span>

            <span v-if="entry.deletedAt" class="bubble-hint">
              还剩 {{ getRemainingDays(entry.deletedAt) }} 天
            </span>
          </div>

          <div class="bubble-title">
            {{ entry.title || '无标题' }}
          </div>

          <div class="bubble-preview">
            {{ previewOf(entry) }}
          </div>
        </button>

        <div v-if="props.deletedEntries.length === 0" class="no-results">
          <div class="no-results-icon"><TrashIcon /></div>
          <div>回收站为空</div>
          <small>删除的日记会在 30 天后自动永久删除</small>
        </div>
      </section>

      <!-- 今天 -->
      <template v-if="!props.showDeletedOnly">
        <section v-if="todayEntries.length" class="bubble-group">
          <div class="group-title">今天</div>

          <div class="bubble-grid">
            <button v-for="entry in todayEntries" :key="entry.id" class="bubble"
              :class="{ selected: selectedId === entry.id }" @click="emit('selectEntry', entry.id)">
              <div class="bubble-top">
                <span class="bubble-date">{{ formatListDate(entry.updatedAt) }}</span>
                <span v-if="entry.favorite" class="bubble-star">★</span>
              </div>

              <div class="bubble-title">{{ entry.title || '无标题' }}</div>
              <div class="bubble-preview">{{ previewOf(entry) }}</div>

              <div v-if="entry.tags.length" class="bubble-tags">
                <span v-for="tag in entry.tags.slice(0, 3)" :key="tag.id" class="bubble-tag">
                  #{{ tag.name }}
                </span>
              </div>
            </button>
          </div>
        </section>

        <section v-if="yesterdayEntries.length" class="bubble-group">
          <div class="group-title">昨天</div>

          <div class="bubble-grid">
            <button v-for="entry in yesterdayEntries" :key="entry.id" class="bubble"
              :class="{ selected: selectedId === entry.id }" @click="emit('selectEntry', entry.id)">
              <div class="bubble-top">
                <span class="bubble-date">{{ formatListDate(entry.updatedAt) }}</span>
                <span v-if="entry.favorite" class="bubble-star">★</span>
              </div>

              <div class="bubble-title">{{ entry.title || '无标题' }}</div>
              <div class="bubble-preview">{{ previewOf(entry) }}</div>

              <div v-if="entry.tags.length" class="bubble-tags">
                <span v-for="tag in entry.tags.slice(0, 3)" :key="tag.id" class="bubble-tag">
                  #{{ tag.name }}
                </span>
              </div>
            </button>
          </div>
        </section>

        <section v-if="olderEntries.length" class="bubble-group">
          <div class="group-title">更早</div>

          <div class="bubble-grid">
            <button v-for="entry in olderEntries" :key="entry.id" class="bubble"
              :class="{ selected: selectedId === entry.id }" @click="emit('selectEntry', entry.id)">
              <div class="bubble-top">
                <span class="bubble-date">{{ formatListDate(entry.updatedAt) }}</span>
                <span v-if="entry.favorite" class="bubble-star">★</span>
              </div>

              <div class="bubble-title">{{ entry.title || '无标题' }}</div>
              <div class="bubble-preview">{{ previewOf(entry) }}</div>

              <div v-if="entry.tags.length" class="bubble-tags">
                <span v-for="tag in entry.tags.slice(0, 3)" :key="tag.id" class="bubble-tag">
                  #{{ tag.name }}
                </span>
              </div>
            </button>
          </div>
        </section>

        <!-- 空状态 -->
        <div v-if="filteredEntries.length === 0" class="no-results">
          <div class="no-results-icon">
            <TagIcon v-if="props.selectedTagId !== null" />
            <span v-else>⌕</span>
          </div>

          <div>{{ props.selectedTagId !== null ? '该标签下暂无日记' : '没有找到日记' }}</div>

          <small>
            {{
              props.selectedTagId !== null
                ? '给日记添加这个标签后就会显示在这里'
                : '试试其他搜索关键词'
            }}
          </small>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.main-panel {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: #f7f6fb;
}

/* ===== 头部 ===== */
.main-header {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 20px 26px 10px;
}

.main-heading {
  min-width: 0;
}

.main-header h1 {
  margin: 0;
  overflow: hidden;
  color: #1d1d1f;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.6px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.main-total {
  margin-top: 3px;
  color: #8e8e93;
  font-size: 11.5px;
}

.new-bubble {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: #efedf8;
  color: #6f5ce8;
  font-size: 19px;
  line-height: 1;
  cursor: pointer;
  transition: transform 0.15s, background 0.15s;
}

.new-bubble:hover {
  background: #e4dff5;
  transform: scale(1.05);
}

/* ===== 搜索 ===== */
.search-container {
  padding: 0 26px 12px;
}

.search-field {
  height: 34px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 11px;
  border: 1px solid #e8e8ee;
  border-radius: 10px;
  background: #fff;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.search-field:focus-within {
  border-color: #c9bffa;
  box-shadow: 0 0 0 3px rgba(111, 92, 232, 0.12);
}

.search-icon {
  display: flex;
  color: #9a94ad;
}

.search-icon svg {
  width: 14px;
  height: 14px;
}

.search-field input {
  min-width: 0;
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: #1d1d1f;
  font-size: 13px;
}

.search-field input::placeholder {
  color: #a9a4b8;
}

.search-field kbd {
  color: #b3aec4;
  font-size: 9px;
  white-space: nowrap;
}

.clear-search {
  width: 17px;
  height: 17px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: #c8c4d6;
  color: #fff;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}

/* ===== 滚动区 ===== */
.main-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 26px 26px;
}

.main-scroll::-webkit-scrollbar {
  width: 7px;
}

.main-scroll::-webkit-scrollbar-thumb {
  border-radius: 10px;
  background: #dedbea;
}

/* ===== 分组 ===== */
.bubble-group {
  margin-bottom: 20px;
}

.group-title {
  padding: 6px 2px 9px;
  color: #9a94ad;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.4px;
}

/* ===== 气泡格子 ===== */
.bubble-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 10px;
}

.bubble {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 13px 14px;
  border: 1px solid #eeecf4;
  border-radius: 16px;
  background: #fff;
  text-align: left;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(28, 24, 51, 0.04);
  transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
}

.bubble:hover {
  border-color: #e3def6;
  box-shadow: 0 6px 16px rgba(28, 24, 51, 0.08);
  transform: translateY(-1px);
}

.bubble.selected {
  border-color: #b9aaf9;
  box-shadow: 0 8px 22px rgba(111, 92, 232, 0.18);
}

.bubble-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bubble-date {
  color: #9a94ad;
  font-size: 10px;
  white-space: nowrap;
}

.bubble-star {
  color: #ffb02e;
  font-size: 11px;
  line-height: 1;
}

.bubble-hint {
  color: #b3aec4;
  font-size: 9.5px;
  white-space: nowrap;
}

.bubble-title {
  overflow: hidden;
  color: #1d1d1f;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.bubble-preview {
  overflow: hidden;
  color: #8e8a9c;
  font-size: 11.5px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.bubble-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.bubble-tag {
  padding: 2px 7px;
  border-radius: 999px;
  background: #eceaf6;
  color: #7a6fa8;
  font-size: 9.5px;
}

.bubble.selected .bubble-tag {
  background: #f2effb;
  color: #6f5ce8;
}

/* ===== 空状态 ===== */
.no-results {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 72px 0;
  color: #8e8a9c;
  font-size: 13px;
  text-align: center;
}

.no-results-icon {
  margin-bottom: 12px;
  color: #b9b4c9;
  font-size: 30px;
}

.no-results-icon svg {
  width: 28px;
  height: 28px;
}

.no-results small {
  margin-top: 5px;
  color: #b3aec4;
  font-size: 11px;
}
</style>

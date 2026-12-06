<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import TagIcon from './TagIcon.vue'
import TrashIcon from './TrashIcon.vue'

const props = defineProps<{
  entryCount: number
  showFavoritesOnly: boolean
  showDeletedOnly: boolean
  selectedTagId: number | null
  stats: {
    streak: number
    entriesThisYear: number
    charsThisYear: number
    total: number
    favorites: number
  }
  tags: {
    id: number
    name: string
    count: number
  }[]
}>()

const emit = defineEmits<{
  newEntry: []
  openSettings: []
  filterChange: [filter: 'all' | 'favorites' | 'deleted']
  selectTag: [tagId: number]
  renameTag: [tagId: number, name: string]
  deleteTag: [tagId: number]
}>()

const isAll = computed(
  () =>
    !props.showFavoritesOnly &&
    !props.showDeletedOnly &&
    props.selectedTagId === null,
)

const formattedChars = computed(() =>
  props.stats.charsThisYear.toLocaleString('zh-CN'),
)

// ===== 标签重命名 / 删除 =====
const renamingTagId = ref<number | null>(null)
const renameValue = ref('')
const renameError = ref('')
const deletingTagId = ref<number | null>(null)
const renameInputEl = ref<HTMLInputElement | null>(null)

const setRenameInput = (el: unknown) => {
  renameInputEl.value = (el as HTMLInputElement | null) ?? null
}

const startRename = (tag: { id: number; name: string }) => {
  renamingTagId.value = tag.id
  deletingTagId.value = null
  renameValue.value = tag.name
  renameError.value = ''

  nextTick(() => renameInputEl.value?.focus())
}

const cancelRename = () => {
  renamingTagId.value = null
  renameValue.value = ''
  renameError.value = ''
}

const commitRename = (tag: { id: number }) => {
  const name = renameValue.value.trim()

  if (!name) {
    renameError.value = '标签名不能为空'
    return
  }

  if (props.tags.some((item) => item.id !== tag.id && item.name === name)) {
    renameError.value = '已存在同名标签'
    return
  }

  emit('renameTag', tag.id, name)
  cancelRename()
}

const startDelete = (tag: { id: number }) => {
  deletingTagId.value = tag.id
  renamingTagId.value = null
  renameError.value = ''
}

const cancelDelete = () => {
  deletingTagId.value = null
}

const commitDelete = (tag: { id: number }) => {
  emit('deleteTag', tag.id)
  deletingTagId.value = null
}
</script>

<template>
  <aside class="sidebar">
    <div class="sidebar-head">
      <div class="brand">
        <div class="brand-mark">J</div>

        <div class="brand-info">
          <div class="brand-name">Journal</div>
          <div class="brand-caption">私人日记</div>
        </div>
      </div>

      <button class="add-button" title="新建日记" @click="emit('newEntry')">
        ＋
      </button>
    </div>

    <!-- 统计卡 -->
    <section class="insight-card">
      <div class="insight-main">
        <div class="insight-value">{{ props.stats.streak }}</div>
        <div class="insight-label">天连续记录</div>
      </div>

      <div class="insight-side">
        <div class="insight-row">
          <span class="insight-row-value">{{ formattedChars }}</span>
          <span class="insight-row-label">今年字数</span>
        </div>

        <div class="insight-row">
          <span class="insight-row-value">{{ props.stats.entriesThisYear }}</span>
          <span class="insight-row-label">今年日记</span>
        </div>
      </div>
    </section>

    <div class="sidebar-scroll">
      <!-- 分类 -->
      <nav class="side-nav">
        <div class="nav-title">分类</div>

        <button class="nav-item" :class="{ active: isAll }" @click="emit('filterChange', 'all')">
          <span class="nav-tile tile-blue">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
              stroke-linejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
          </span>

          <span class="nav-label">所有日记</span>
          <span class="nav-count">{{ props.entryCount }}</span>
        </button>

        <button class="nav-item" :class="{ active: props.showFavoritesOnly && !props.showDeletedOnly }"
          @click="emit('filterChange', 'favorites')">
          <span class="nav-tile tile-red">
            <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
              <path d="M12 20.5s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 7.5 3.3c0 5.4-7.5 10-7.5 10Z" />
            </svg>
          </span>

          <span class="nav-label">收藏</span>
          <span class="nav-count">{{ props.stats.favorites }}</span>
        </button>

        <button class="nav-item" :class="{ active: props.showDeletedOnly }"
          @click="emit('filterChange', 'deleted')">
          <span class="nav-tile tile-gray">
            <TrashIcon />
          </span>

          <span class="nav-label">最近删除</span>
        </button>
      </nav>

      <!-- 标签列表 -->
      <nav class="side-nav tags-nav">
        <div class="nav-title">
          标签
          <span class="nav-title-count">{{ props.tags.length }}</span>
        </div>

        <div v-for="tag in props.tags" :key="tag.id" class="tag-row"
          :class="{ active: props.selectedTagId === tag.id }">
          <!-- 重命名中 -->
          <template v-if="renamingTagId === tag.id">
            <input :ref="setRenameInput" v-model="renameValue" class="tag-rename-input" type="text" placeholder="标签名"
              @keydown.enter="commitRename(tag)" @keydown.esc="cancelRename" />

            <button class="tag-mini confirm" title="保存" @click="commitRename(tag)">
              ✓
            </button>

            <button class="tag-mini" title="取消" @click="cancelRename">
              ×
            </button>
          </template>

          <!-- 删除确认中 -->
          <template v-else-if="deletingTagId === tag.id">
            <span class="tag-delete-label">删除「{{ tag.name }}」？</span>

            <button class="tag-mini danger" title="确认删除" @click="commitDelete(tag)">
              删除
            </button>

            <button class="tag-mini" title="取消" @click="cancelDelete">
              取消
            </button>
          </template>

          <!-- 正常显示 -->
          <template v-else>
            <button class="tag-main" @click="emit('selectTag', tag.id)">
              <span class="nav-tile tile-purple">
                <TagIcon />
              </span>

              <span class="nav-label">{{ tag.name }}</span>
              <span class="nav-count">{{ tag.count }}</span>
            </button>

            <div class="tag-actions">
              <button class="tag-mini" title="重命名标签" @click="startRename(tag)">
                ✎
              </button>

              <button class="tag-mini danger" title="删除标签" @click="startDelete(tag)">
                <TrashIcon />
              </button>
            </div>
          </template>
        </div>

        <div v-if="props.tags.length === 0" class="tags-empty">
          还没有标签，在编辑器里添加后会显示在这里
        </div>

        <div v-if="renameError" class="tag-rename-error">
          {{ renameError }}
        </div>
      </nav>
    </div>

    <div class="sidebar-bottom">
      <button class="nav-item" @click="emit('openSettings')">
        <span class="nav-tile tile-gray">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
            stroke-linejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
          </svg>
        </span>

        <span class="nav-label">设置</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  width: 244px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  padding: 18px 12px 12px;
  background: #f7f5fc;
  border-right: 1px solid rgba(0, 0, 0, 0.05);
}

/* ===== 顶部 ===== */
.sidebar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 6px;
  margin-bottom: 16px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand-mark {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: 10px;
  background: linear-gradient(150deg, #8d7bf7, #6f5ce8);
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  box-shadow: 0 4px 12px rgba(111, 92, 232, 0.32);
}

.brand-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.2px;
  color: #1d1d1f;
}

.brand-caption {
  margin-top: 1px;
  color: #8e8e93;
  font-size: 10px;
}

.add-button {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.95);
  color: #6f5ce8;
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
  transition: transform 0.15s;
}

.add-button:hover {
  transform: scale(1.06);
}

.add-button:active {
  transform: scale(0.95);
}

/* ===== 统计卡 ===== */
.insight-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  margin-bottom: 16px;
  border-radius: 16px;
  background: linear-gradient(140deg, #a99bf7, #c6b9fb);
  color: #fff;
  box-shadow: 0 8px 20px rgba(141, 123, 247, 0.25);
}

.insight-main {
  flex-shrink: 0;
  padding-right: 12px;
  border-right: 1px solid rgba(255, 255, 255, 0.35);
}

.insight-value {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -1px;
}

.insight-label {
  margin-top: 2px;
  color: rgba(255, 255, 255, 0.82);
  font-size: 10px;
}

.insight-side {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.insight-row {
  display: flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}

.insight-row-value {
  font-size: 12px;
  font-weight: 600;
}

.insight-row-label {
  color: rgba(255, 255, 255, 0.78);
  font-size: 9.5px;
}

/* ===== 滚动区 ===== */
.sidebar-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 2px;
}

.sidebar-scroll::-webkit-scrollbar {
  width: 5px;
}

.sidebar-scroll::-webkit-scrollbar-thumb {
  border-radius: 10px;
  background: #dcd7ea;
}

.side-nav {
  margin-bottom: 14px;
}

.nav-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px 6px;
  color: #9a94ad;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.3px;
}

.nav-title-count {
  color: #b3aec4;
  font-weight: 500;
}

.nav-item {
  width: 100%;
  height: 34px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 9px;
  margin-bottom: 2px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: #4a4658;
  text-align: left;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.15s;
}

.nav-item:hover {
  background: rgba(120, 90, 240, 0.07);
}

.nav-item.active {
  background: rgba(120, 90, 240, 0.13);
  color: #2c2340;
  font-weight: 600;
}

.nav-tile {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  font-size: 13px;
}

.nav-tile svg {
  width: 14px;
  height: 14px;
}

.tile-blue {
  background: #e2edff;
  color: #2f7bf5;
}

.tile-red {
  background: #ffe6ec;
  color: #ff3b5c;
}

.tile-purple {
  background: #ece6ff;
  color: #7a5af8;
}

.tile-gray {
  background: #ebeaf1;
  color: #6b6878;
}

.nav-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.nav-count {
  color: #9a94ad;
  font-size: 11px;
  font-weight: 500;
}

/* ===== 标签行 ===== */
.tags-nav {
  margin-bottom: 8px;
}

.tag-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  margin-bottom: 1px;
  border-radius: 9px;
  transition: background 0.15s;
}

.tag-row:hover {
  background: rgba(120, 90, 240, 0.07);
}

.tag-row.active {
  background: rgba(120, 90, 240, 0.13);
}

.tag-main {
  flex: 1;
  min-width: 0;
  height: 32px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 4px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #4a4658;
  text-align: left;
  font-size: 12.5px;
  cursor: pointer;
}

.tag-row.active .tag-main {
  color: #2c2340;
  font-weight: 600;
}

.tag-actions {
  display: flex;
  gap: 1px;
  opacity: 0;
  transition: opacity 0.15s;
}

.tag-row:hover .tag-actions {
  opacity: 1;
}

.tag-mini {
  min-width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #9a94ad;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
}

.tag-mini:hover {
  background: #e9e5f6;
  color: #4a4658;
}

.tag-mini.danger:hover {
  background: #ffe8e8;
  color: #d34a4a;
}

.tag-mini.confirm:hover {
  background: #e4f6ea;
  color: #2f8a52;
}

.tag-rename-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1.5px solid #c9bffa;
  border-radius: 8px;
  outline: none;
  background: #fff;
  color: #1d1d1f;
  font-size: 12.5px;
}

.tag-delete-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding-left: 6px;
  color: #d34a4a;
  font-size: 11.5px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tag-rename-error {
  padding: 4px 10px;
  color: #d34a4a;
  font-size: 10.5px;
}

.tags-empty {
  padding: 3px 12px 6px;
  color: #b3aec4;
  font-size: 10.5px;
  line-height: 1.6;
}

.sidebar-bottom {
  padding-top: 8px;
  margin-top: 4px;
  border-top: 1px solid rgba(120, 90, 240, 0.1);
}

/* 窄窗口：折叠成图标栏 */
@media (max-width: 900px) {
  .sidebar {
    width: 74px;
    padding-left: 8px;
    padding-right: 8px;
  }

  .brand-info,
  .insight-card,
  .nav-title,
  .nav-label,
  .nav-count,
  .tags-empty {
    display: none;
  }

  .sidebar-head {
    justify-content: center;
    padding: 0;
  }

  .nav-item,
  .tag-main {
    justify-content: center;
    padding: 0;
  }

  .tag-row {
    padding: 1px 0;
  }

  .tag-actions {
    display: none;
  }
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Category, JournalEntry } from '../composables/useJournal'
import TrashIcon from './TrashIcon.vue'

const props = defineProps<{
  entry: JournalEntry | null
  isFavorites: boolean
  isDeleted: boolean
  isSearching: boolean
  isEditing: boolean
  saveStatus: 'saved' | 'saving' | 'error'
  categories: Category[]
}>()

const emit = defineEmits<{
  toggleFavorite: []
  delete: []
  restore: [id: number]
  permanentlyDelete: [id: number]
  contentChange: []
  newEntry: []
  toggleEdit: []
  back: []
  setCategory: [categoryId: number | null]
  addImage: []
  removeImage: [imageId: number]
}>()

// 保存状态文案
const saveLabel = computed(() => {
  if (props.saveStatus === 'saving') {
    return '保存中…'
  }

  if (props.saveStatus === 'error') {
    return '保存失败'
  }

  return '已保存'
})

// 只读：回收站日记，或尚未进入编辑模式
const isReadonly = computed(() => props.isDeleted || !props.isEditing)

// 标题输入框
const titleInput = ref<HTMLInputElement | null>(null)

// 分类菜单
const showCategoryMenu = ref(false)

const currentCategoryName = computed(() => {
  const id = props.entry?.categoryId

  if (id === null || id === undefined) {
    return '未分类'
  }

  return props.categories.find((item) => item.id === id)?.name ?? '未分类'
})

const toggleCategoryMenu = () => {
  showCategoryMenu.value = !showCategoryMenu.value
}

const chooseCategory = (categoryId: number | null) => {
  showCategoryMenu.value = false
  emit('setCategory', categoryId)
}

// 暴露给 App.vue 调用
const focusTitle = () => {
  titleInput.value?.focus()
}

defineExpose({
  focusTitle,
})

// 切换日记时关闭分类菜单
watch(
  () => props.entry?.id,
  () => {
    showCategoryMenu.value = false
  },
)

const formatDateLabel = (timestamp: number) => {
  return new Date(timestamp).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
}

const formatTime = (timestamp: number) => {
  return new Date(timestamp).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

// 计算删除日期
const formatDeleteDate = (timestamp: number | null) => {
  if (!timestamp) {
    return ''
  }

  const deleteDate = new Date(timestamp)

  deleteDate.setDate(deleteDate.getDate() + 30)

  return deleteDate.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

</script>

<template>
  <main class="editor">
    <template v-if="props.entry">
      <header class="editor-top">
        <div class="editor-meta">
          <button class="back-button" title="返回列表" @click="emit('back')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
              stroke-linejoin="round">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>

          <div class="editor-info">
            <div class="editor-date">{{ formatDateLabel(props.entry.updatedAt) }}</div>

            <div v-if="!props.isDeleted" class="editor-status" :class="props.saveStatus">
              <span class="status-dot"></span>
              {{ saveLabel }}
            </div>

            <div v-else class="editor-status deleted">
              <span class="status-dot"></span>
              已移至最近删除
            </div>
          </div>
        </div>

        <div class="editor-actions">
          <button v-if="!props.isDeleted" class="category-btn" :class="{ open: showCategoryMenu }"
            :title="`分类：${currentCategoryName}`" @click="toggleCategoryMenu">
            <span class="category-dot"></span>
            <span class="category-name">{{ currentCategoryName }}</span>
            <span class="category-caret">▾</span>
          </button>

          <div class="action-pill">
            <template v-if="!props.isDeleted">
              <button class="action-btn" :class="{ on: props.entry.favorite }" title="收藏"
                @click="emit('toggleFavorite')">
                {{ props.entry.favorite ? '★' : '☆' }}
              </button>

              <button class="action-btn danger" title="删除" @click="emit('delete')">
                <TrashIcon />
              </button>
            </template>

            <template v-else>
              <button class="action-btn" title="恢复日记" @click="emit('restore', props.entry.id)">
                ↩
              </button>

              <button class="action-btn danger" title="永久删除"
                @click="emit('permanentlyDelete', props.entry.id)">
                <TrashIcon />
              </button>
            </template>
          </div>

          <button v-if="!props.isDeleted" class="done-btn" :class="{ editing: props.isEditing }"
            @click="emit('toggleEdit')">
            {{ props.isEditing ? '完成' : '编辑' }}
          </button>
        </div>

        <!-- 分类下拉 -->
        <div v-if="showCategoryMenu && !props.isDeleted" class="category-menu">
          <button class="category-option" :class="{ active: !props.entry.categoryId }"
            @click="chooseCategory(null)">
            未分类
          </button>

          <button v-for="item in props.categories" :key="item.id" class="category-option"
            :class="{ active: props.entry.categoryId === item.id }" @click="chooseCategory(item.id)">
            {{ item.name }}
          </button>

          <div v-if="props.categories.length === 0" class="category-empty">
            还没有分类，可在左侧新建
          </div>
        </div>
      </header>

      <article class="editor-document" :class="{ 'view-mode': !props.isEditing && !props.isDeleted }">
        <div v-if="props.isDeleted" class="deleted-notice">
          此日记已移至最近删除，将于
          {{ formatDeleteDate(props.entry.deletedAt) }}
          自动永久删除
        </div>

        <!-- 图片 -->
        <div v-if="props.entry.images.length > 0 || !props.isDeleted" class="gallery">
          <div v-for="(image, index) in props.entry.images" :key="image.id" class="gallery-item"
            :class="{ featured: index === 0 && props.entry.images.length >= 3 }">
            <video v-if="image.kind === 'video'" :src="image.url" class="gallery-video" controls
              preload="metadata"></video>

            <img v-else :src="image.url" alt="" loading="lazy" />

            <button v-if="!props.isDeleted" class="gallery-remove" title="移除"
              @click="emit('removeImage', image.id)">
              ×
            </button>
          </div>

          <button v-if="!props.isDeleted" class="gallery-add" title="添加图片或视频" @click="emit('addImage')">
            ＋
          </button>
        </div>

        <input :value="props.entry.title" class="document-title" type="text" placeholder="无标题"
          :readonly="isReadonly" @input="
            props.entry.title = ($event.target as HTMLInputElement).value,
            emit('contentChange')
            " />

        <textarea :value="props.entry.content" class="document-body" placeholder="今天发生了什么？" :readonly="isReadonly"
          @input="
            props.entry.content = ($event.target as HTMLTextAreaElement).value,
            emit('contentChange')
            "></textarea>

        <div class="document-meta">
          最后编辑于 {{ formatTime(props.entry.updatedAt) }}
        </div>
      </article>
    </template>

    <div v-else class="empty-editor">
      <!-- 最近删除为空 -->
      <template v-if="props.isDeleted">
        <div class="empty-editor-icon"><TrashIcon /></div>

        <h2>最近删除为空</h2>

        <p>
          被删除的日记会显示在这里，
          <br />
          并在 30 天后自动永久删除。
        </p>
      </template>

      <!-- 搜索无结果 -->
      <template v-else-if="props.isSearching">
        <div class="empty-editor-icon">⌕</div>

        <h2>没有找到日记</h2>

        <p>
          没有符合当前关键词的日记，
          <br />
          试试其他关键词。
        </p>
      </template>

      <!-- 收藏夹为空 -->
      <template v-else-if="props.isFavorites">
        <div class="empty-editor-icon">☆</div>

        <h2>暂无收藏</h2>

        <p>
          收藏你喜欢的日记，
          <br />
          它们会显示在这里。
        </p>
      </template>

      <!-- 正常状态没有选中日记 -->
      <template v-else>
        <div class="empty-editor-icon">✎</div>

        <h2>开始记录</h2>

        <p>
          写下今天的故事，
          <br />
          留住那些值得记住的瞬间。
        </p>

        <button class="empty-editor-button" @click="emit('newEntry')">
          新建日记
        </button>
      </template>
    </div>
  </main>
</template>

<style scoped>
.editor {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  background: #fff;
}

/* ===== 顶部栏 ===== */
.editor-top {
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 26px 8px;
}

.editor-meta {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}

.editor-info {
  min-width: 0;
}

.back-button {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid #f0eff5;
  border-radius: 50%;
  background: #fff;
  color: #6d6a7c;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(28, 24, 51, 0.06);
  transition: background 0.15s;
}

.back-button:hover {
  background: #f3f1f9;
}

.back-button svg {
  width: 16px;
  height: 16px;
}

.editor-date {
  color: #1d1d1f;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.2px;
  white-space: nowrap;
}

.editor-status {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 3px;
  color: #a9a4b8;
  font-size: 10px;
}

.status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #c8c4d6;
}

.editor-status.saving .status-dot {
  background: #e0a030;
}

.editor-status.error {
  color: #d34a4a;
}

.editor-status.error .status-dot {
  background: #d34a4a;
}

.editor-status.deleted .status-dot {
  background: #b9b4c9;
}

/* ===== 操作区 ===== */
.editor-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.action-pill {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid #f0eff5;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 2px 10px rgba(28, 24, 51, 0.07);
}

.action-btn {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: #6d6a7c;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.action-btn:hover {
  background: #f3f1f9;
}

.action-btn.on {
  background: #f3f1f9;
  color: #6f5ce8;
}

.action-btn.danger:hover {
  background: #ffeaea;
  color: #d34a4a;
}

.done-btn {
  height: 30px;
  padding: 0 14px;
  border: none;
  border-radius: 15px;
  background: #6f5ce8;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 3px 10px rgba(111, 92, 232, 0.32);
  transition: transform 0.15s, background 0.15s;
}

.done-btn:hover {
  background: #5f4ddc;
  transform: translateY(-1px);
}

.done-btn.editing {
  background: #2f8a52;
  box-shadow: 0 3px 10px rgba(47, 138, 82, 0.3);
}

/* ===== 分类选择 ===== */
.category-btn {
  height: 30px;
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 160px;
  padding: 0 11px;
  border: 1px solid #eeecf4;
  border-radius: 15px;
  background: #fff;
  color: #4a4658;
  font-size: 11.5px;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(28, 24, 51, 0.05);
  transition: background 0.15s, border-color 0.15s;
}

.category-btn:hover,
.category-btn.open {
  background: #f7f5fd;
  border-color: #ddd5f8;
}

.category-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #8d7bf7;
}

.category-name {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.category-caret {
  color: #a9a4b8;
  font-size: 9px;
}

.category-menu {
  position: absolute;
  top: 56px;
  right: 26px;
  z-index: 20;
  width: 190px;
  max-height: 260px;
  overflow-y: auto;
  padding: 6px;
  border: 1px solid #efedf6;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 16px 40px rgba(28, 24, 51, 0.16);
}

.category-option {
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #4a4658;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.category-option:hover {
  background: #f4f2fb;
}

.category-option.active {
  background: #ede9fb;
  color: #5f4ddc;
  font-weight: 600;
}

.category-empty {
  padding: 8px 10px;
  color: #b3aec4;
  font-size: 10.5px;
  line-height: 1.5;
}

/* ===== 标签面板 ===== */
.tag-panel {
  position: absolute;
  top: 56px;
  right: 26px;
  z-index: 20;
  width: 268px;
  padding: 14px;
  border: 1px solid #efedf6;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 16px 40px rgba(28, 24, 51, 0.16);
}

.tag-panel-header {
  margin-bottom: 10px;
  color: #9a94ad;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.3px;
}

.tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  border-radius: 999px;
  background: #f4f3f9;
  color: #5a566c;
  font-size: 11.5px;
}

.tag-remove {
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: #cfcbdd;
  color: #fff;
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
}

.tag-remove:hover {
  background: #a9a4b8;
}

.tags-empty {
  color: #b3aec4;
  font-size: 11.5px;
}

.tag-input-row {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 11px;
}

.tag-input {
  height: 30px;
  min-width: 0;
  flex: 1;
  padding: 0 10px;
  border: 1px solid #e8e8ee;
  border-radius: 9px;
  outline: none;
  background: #fff;
  color: #1d1d1f;
  font-size: 12px;
}

.tag-input:focus {
  border-color: #c9bffa;
  box-shadow: 0 0 0 3px rgba(111, 92, 232, 0.1);
}

.tag-input::placeholder {
  color: #b3aec4;
}

.tag-add-button {
  height: 30px;
  padding: 0 12px;
  flex-shrink: 0;
  border: none;
  border-radius: 9px;
  background: #6f5ce8;
  color: #fff;
  font-size: 12px;
  cursor: pointer;
}

.tag-add-button:hover {
  background: #5f4ddc;
}

.tag-suggestions {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #f2f0f8;
}

.tag-panel-subheader {
  margin-bottom: 8px;
  color: #b3aec4;
  font-size: 10px;
  font-weight: 600;
}

.tag-chip-clickable {
  border: none;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.tag-chip-clickable:hover {
  background: #eceaf6;
}

.tag-chip-clickable.selected {
  background: #6f5ce8;
  color: #fff;
}

/* ===== 正文 ===== */
.editor-document {
  width: min(720px, calc(100% - 56px));
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin: 0 auto;
  padding: 14px 0 32px;
}

.document-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.doc-tag {
  padding: 3px 10px;
  border-radius: 999px;
  background: #f2effb;
  color: #6f5ce8;
  font-size: 11.5px;
}

.deleted-notice {
  margin-bottom: 18px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f7f6fb;
  color: #8e8a9c;
  font-size: 11.5px;
  line-height: 1.6;
}

.document-title {
  width: 100%;
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  color: #1d1d1f;
  font-size: 30px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.9px;
}

/* ===== 图片网格 ===== */
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 8px;
  margin-bottom: 20px;
}

.gallery-item {
  position: relative;
  overflow: hidden;
  aspect-ratio: 1 / 1;
  border-radius: 14px;
  background: #f4f2fb;
}

.gallery-item.featured {
  grid-column: span 2;
  grid-row: span 2;
}

.gallery-item img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}

.gallery-video {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
  background: #0d0b16;
}

.gallery-remove {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s;
}

.gallery-item:hover .gallery-remove {
  opacity: 1;
}

.gallery-add {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1 / 1;
  border: 1.5px dashed #d8d2ee;
  border-radius: 14px;
  background: #faf9fe;
  color: #a9a4b8;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.gallery-add:hover {
  background: #f3f0fd;
  border-color: #b9aaf9;
  color: #6f5ce8;
}

.document-title::placeholder {
  color: #d5d2e0;
}

.document-body {
  width: 100%;
  flex: 1;
  min-height: 260px;
  margin-top: 18px;
  padding: 0;
  resize: none;
  border: none;
  outline: none;
  background: transparent;
  color: #3a3648;
  font-family: inherit;
  font-size: 14.5px;
  line-height: 1.95;
}

.document-body::placeholder {
  color: #b9b4c9;
}

.document-meta {
  padding-top: 18px;
  color: #b9b4c9;
  font-size: 10px;
  text-align: center;
}

.editor-document.view-mode .document-title,
.editor-document.view-mode .document-body {
  cursor: default;
}

/* ===== 空状态 ===== */
.empty-editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0 24px;
}

.empty-editor-icon {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 18px;
  border-radius: 20px;
  background: #f4f2fb;
  color: #8d87a3;
  font-size: 28px;
}

.empty-editor-icon svg {
  width: 26px;
  height: 26px;
}

.empty-editor h2 {
  margin: 0;
  color: #1d1d1f;
  font-size: 19px;
  font-weight: 600;
}

.empty-editor p {
  margin: 8px 0 20px;
  color: #9a94ad;
  font-size: 12.5px;
  line-height: 1.7;
}

.empty-editor-button {
  height: 34px;
  padding: 0 18px;
  border: none;
  border-radius: 17px;
  background: #6f5ce8;
  color: #fff;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(111, 92, 232, 0.3);
}

.empty-editor-button:hover {
  background: #5f4ddc;
}
</style>

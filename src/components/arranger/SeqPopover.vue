<template>
  <!-- The sequencer clips its overflow, so this is rendered at the end of <body>. -->
  <Teleport to="body">
    <div ref="box" class="seq-popover" :role="role" :aria-label="label" :style="style" @keydown="onKeyDown">
      <slot />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { focusMenuItem } from '../toolbar/menuKeyboard'

/** A small window hanging on something in the sequencer: menus (arrow keys) and little forms. */
const props = withDefaults(
  defineProps<{
    label: string
    /** what it hangs on; focus goes back there */
    anchor: HTMLElement
    role?: 'menu' | 'dialog'
    /** left edge when it opens at the pointer */
    x?: number
  }>(),
  { role: 'menu', x: undefined },
)
const emit = defineEmits<{ close: [] }>()

const box = ref<HTMLElement | null>(null)
const style = ref<Record<string, string>>({ visibility: 'hidden' })

/** Above the anchor where there is room (the sequencer is at the bottom), inside the window. */
function place(): void {
  const el = box.value
  if (el == null) return
  const rect = props.anchor.getBoundingClientRect()
  const left = Math.max(8, Math.min(props.x ?? rect.left, window.innerWidth - el.offsetWidth - 8))
  const above = rect.top - 12
  const below = window.innerHeight - rect.bottom - 12
  const up = above >= Math.min(el.scrollHeight, below) || above > below
  style.value = {
    left: `${left}px`,
    maxHeight: `${Math.max(120, up ? above : below)}px`,
    ...(up ? { bottom: `${window.innerHeight - rect.top + 4}px` } : { top: `${rect.bottom + 4}px` }),
  }
}

function focusFirst(): void {
  if (props.role === 'menu' && focusMenuItem(box.value, 'first')) return
  box.value?.querySelector<HTMLElement>('input, select, button')?.focus()
}

function close(returnFocus: boolean): void {
  emit('close')
  if (returnFocus) props.anchor.focus()
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close(true)
  } else if (event.key === 'Tab') {
    keepTabInside(event)
  } else if ((event.target as HTMLElement).tagName !== 'INPUT' && focusMenuItem(box.value, event.key)) {
    event.preventDefault()
  }
}

/** In a menu Tab leaves it, in a form it goes around. */
function keepTabInside(event: KeyboardEvent): void {
  if (props.role === 'menu') {
    event.preventDefault()
    event.stopPropagation()
    close(true)
    return
  }
  const fields = Array.from(
    box.value?.querySelectorAll<HTMLElement>('input, select, button:not(:disabled)') ?? [],
  ).filter((field) => field.tabIndex >= 0)
  const edge = event.shiftKey ? fields[0] : fields[fields.length - 1]
  if (document.activeElement !== edge) return
  event.preventDefault()
  fields[event.shiftKey ? fields.length - 1 : 0]?.focus()
}

function onPointerDown(event: PointerEvent): void {
  const target = event.target as Node
  // A click on the opener closes it there.
  if (!box.value?.contains(target) && !props.anchor.contains(target)) close(false)
}

const onResize = () => close(false)
/** The content grew or shrank (another view of the menu). */
let sizes: ResizeObserver | null = null

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('resize', onResize)
  place()
  sizes = new ResizeObserver(place)
  if (box.value) sizes.observe(box.value)
  void nextTick(focusFirst)
})
onBeforeUnmount(() => {
  sizes?.disconnect()
  document.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('resize', onResize)
})

defineExpose({ focusFirst })
</script>

<style>
.seq-popover {
  position: fixed;
  z-index: 1000;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-width: 220px;
  max-width: min(360px, calc(100vw - 16px));
  padding: 4px;
  overflow-y: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-ui);
  font-size: var(--text-md);
  box-shadow: var(--shadow-popover);
}

.seq-popover__title {
  padding: 6px 8px 4px;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.seq-popover__item {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
}

.seq-popover__item > svg {
  width: 16px;
  height: 16px;
  flex: none;
}

.seq-popover__item > kbd {
  margin-left: auto;
  padding-left: 16px;
  color: var(--color-text-muted);
  font: inherit;
  font-size: var(--text-sm);
}

.seq-popover__item:hover:not(:disabled),
.seq-popover__item:focus-visible {
  background: var(--color-hover);
  outline: none;
}

.seq-popover__item:disabled {
  color: var(--color-text-faint);
  cursor: default;
}

.seq-popover__item--danger {
  color: var(--color-danger);
}

/* menuitemcheckbox: a tick in the icon's place */
.seq-popover__check {
  width: 16px;
  flex: none;
  text-align: center;
}

.seq-popover__separator {
  flex: none;
  height: 1px;
  margin: 4px 2px;
  background: var(--color-border);
}

.seq-popover__form {
  display: grid;
  gap: 8px;
  padding: 8px;
}

.seq-popover__form label {
  display: grid;
  gap: 4px;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.seq-popover__form input {
  box-sizing: border-box;
  width: 100%;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-field);
  color: var(--color-text);
  font: inherit;
  font-size: var(--text-md);
}

.seq-popover__buttons {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.seq-popover__button {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface-raised);
  color: var(--color-text);
  font: inherit;
  cursor: pointer;
}

.seq-popover__button:hover {
  background: var(--color-hover);
}

.seq-popover__button--primary,
.seq-popover__button--primary:hover {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.seq-popover__button:focus-visible,
.seq-popover__form input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>

<template>
  <button
    :id="action.id"
    type="button"
    class="tb-button"
    :class="{ 'is-pressed': pressed === true, 'tb-button--labelled': labelled, 'tb-button--text': icon == null, 'tb-button--music-font': action.musicFont }"
    :aria-label="action.label"
    :aria-pressed="pressed"
    :data-tip="actionTooltip(action)"
    :disabled="disabled"
    @click="action.run()"
  >
    <AppIcon v-if="icon != null" :name="icon" :size="iconSize" />
    <span v-else aria-hidden="true">{{ action.text }}</span>
    <span v-if="labelled" class="tb-button__label" aria-hidden="true" :data-fold="labelFold">{{ name ?? action.label }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'
import { actionTooltip, type ToolbarAction } from '../../services/editor/toolbarActions'

const props = withDefaults(
  defineProps<{
    action: ToolbarAction
    /** Undefined for buttons that aren't toggles (no aria-pressed). */
    pressed?: boolean
    disabled?: boolean
    iconSize?: number
    /** The action's name next to the icon; `labelFold` is its group for `useToolbarFit`. */
    labelled?: boolean
    /** Shorter than the action's label. */
    name?: string
    labelFold?: string
  }>(),
  { pressed: undefined, disabled: false, iconSize: 20, labelled: false, name: undefined, labelFold: undefined },
)

const icon = computed(() => props.action.currentIcon?.() ?? props.action.icon)
</script>

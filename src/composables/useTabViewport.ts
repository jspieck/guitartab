import Settings from '../stores/settingsState'
import { computed, onMounted, onUnmounted, type ComputedRef, type Ref } from 'vue'
import {
  applyViewportPageMode,
  DIN_A4_WIDTH_CM,
  registerMainContentElement,
  syncViewportZoom,
  tabViewportState,
} from '../stores/tabViewportState'
import { typedEventBus } from '../utils/typedEventBus'
import { TAB_SHEET } from '../utils/tabSheetConstants'

interface TabViewportBindings {
  completeTabClass: ComputedRef<Record<string, boolean>>
  completeTabStyle: ComputedRef<Record<string, string>>
  tabViewClass: ComputedRef<Record<string, boolean>>
  tabViewStyle: ComputedRef<Record<string, string>>
  sheetWidth: ComputedRef<number>
  sheetHeight: ComputedRef<number>
  registerMainContent: (element: HTMLElement | null) => void
}

export function useTabViewport(mainContentRef?: Ref<HTMLElement | null>): TabViewportBindings {
  const completeTabClass = computed(() => ({
    dinA4Size: tabViewportState.pageMode,
  }))

  // The sheet is drawn at zoom 1 and scaled with a transform, which layout doesn't see. The box
  // around it takes the scaled width, so `margin: auto` centres what is on screen (a zoom other
  // than 100 % used to leave the sheet off-centre until page mode was toggled, which resets it).
  const completeTabStyle = computed(() => {
    const zoom = tabViewportState.zoom || 1
    if (!tabViewportState.pageMode) {
      return {
        width: `${tabViewportState.sheetWidthPx * zoom}px`,
        minHeight: 'auto',
      }
    }

    return {
      width: `${DIN_A4_WIDTH_CM * zoom}cm`,
      minHeight: '44.55cm',
    }
  })

  const tabViewClass = computed(() => ({
    'guitar-tab-view': true,
    svgMainFullscreen: !tabViewportState.pageMode,
  }))

  const tabViewStyle = computed(() => ({
    // unscaled width, as the box around it is the scaled one
    width: `${tabViewportState.sheetWidthPx}px`,
    transform: `scale(${tabViewportState.zoom})`,
    transformOrigin: '0 0',
  }))

  const sheetWidth = computed(() => tabViewportState.sheetWidthPx)
  const sheetHeight = computed(() => TAB_SHEET.completeHeight)

  function registerMainContent(element: HTMLElement | null): void {
    registerMainContentElement(element)
  }

  function handleZoomChanged(zoom: number): void {
    const previousZoom = tabViewportState.zoom
    syncViewportZoom(zoom, previousZoom)
  }

  onMounted(() => {
    if (mainContentRef?.value) {
      registerMainContent(mainContentRef.value)
      // Without page mode the sheet fills the window; the default width is the A4 page's, which
      // left the sheet narrow and against the left edge. Runs before startUp() lays the song out.
      if (!tabViewportState.pageMode && mainContentRef.value.clientWidth > 0) {
        applyViewportPageMode(false, mainContentRef.value.clientWidth, false)
      }
    }

    tabViewportState.zoom = Settings.currentZoom
    typedEventBus.on('ui.zoomChanged', handleZoomChanged)
  })

  onUnmounted(() => {
    typedEventBus.off('ui.zoomChanged', handleZoomChanged)
    registerMainContentElement(null)
  })

  return {
    completeTabClass,
    completeTabStyle,
    tabViewClass,
    tabViewStyle,
    sheetWidth,
    sheetHeight,
    registerMainContent,
  }
}

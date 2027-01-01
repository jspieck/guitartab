<template>
  <g class="chord-diagram" :transform="`translate(${xOffset}, ${yOffset})`">
    <!-- Chord name -->
    <text
      :x="diagramWidth / 2"
      y="-20"
      font-family="Source Sans Pro"
      font-size="14px"
      font-weight="bold"
      text-anchor="middle"
      class="chord-name"
    >
      {{ chordData.name }}
    </text>
    
    <!-- Only the name when no fingering is known (e.g. a chord symbol from MusicXML). -->
    <template v-if="hasFingering">
      <!-- Chord diagram grid -->
      <g class="diagram-grid">
        <!-- Fret lines (horizontal) -->
        <line
          v-for="fret in visibleFrets"
          :key="`fret-${fret}`"
          :x1="0"
          :x2="diagramWidth"
          :y1="(fret - startFret) * fretHeight"
          :y2="(fret - startFret) * fretHeight"
          :stroke-width="fret === 0 ? 3 : 1"
          class="grid-line"
        />
      
        <!-- String lines (vertical) -->
        <line
          v-for="stringIndex in numStrings"
          :key="`string-${stringIndex}`"
          :x1="(stringIndex - 1) * stringSpacing"
          :x2="(stringIndex - 1) * stringSpacing"
          :y1="0"
          :y2="diagramHeight"
          stroke-width="1"
          class="grid-line"
        />
      </g>
    
      <!-- Finger positions -->
      <g class="finger-positions">
        <circle
          v-for="(position, index) in fingerPositions"
          :key="`finger-${index}`"
          :cx="position.x"
          :cy="position.y"
          :r="6"
          stroke-width="1"
          class="finger-dot"
        />
      
        <!-- Finger numbers -->
        <template v-for="(position, index) in fingerPositions" :key="`finger-num-${index}`">
          <text
            :x="position.x"
            :y="position.y + 4"
            font-family="Source Sans Pro"
            font-size="10px"
            font-weight="bold"
            text-anchor="middle"
            class="finger-number"
            v-if="position.finger > 0"
          >
            {{ position.finger }}
          </text>
        </template>
      </g>
    
      <!-- Muted/Open string indicators -->
      <g class="string-indicators">
        <text
          v-for="(indicator, index) in stringIndicators"
          :key="`indicator-${index}`"
          :x="indicator.x"
          :y="indicator.y"
          font-family="Source Sans Pro"
          font-size="12px"
          font-weight="bold"
          text-anchor="middle"
          class="string-indicator"
          :class="{ 'muted-indicator': indicator.type === 'muted', 'open-indicator': indicator.type !== 'muted' }"
        >
          {{ indicator.symbol }}
        </text>
      </g>
    
      <!-- Fret number indicator -->
      <text
        v-if="startFret > 0"
        :x="-10"
        :y="fretHeight + 4"
        font-family="Source Sans Pro"
        font-size="10px"
        text-anchor="middle"
        class="fret-number"
      >
        {{ startFret + 1 }}fr
      </text>
    </template>
  </g>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface ChordData {
  name: string
  frets: number[]
  fingers?: number[]
  capo?: number
  display?: boolean
}

// Props
interface Props {
  chordData: ChordData
  xOffset: number
  yOffset: number
  numStrings?: number
}

const props = withDefaults(defineProps<Props>(), {
  numStrings: 6
})

// Constants
const stringSpacing = 12
const fretHeight = 15
const diagramWidth = computed(() => (props.numStrings - 1) * stringSpacing)
const diagramHeight = 4 * fretHeight
const numFrets = 4

const hasFingering = computed(() => props.chordData.frets.some((fret) => fret >= 0))

// Chord frets are stored highest string first (as Guitar Pro does); a diagram shows the
// lowest string on the left.
function stringX(stringIndex: number): number {
  return (props.numStrings - 1 - stringIndex) * stringSpacing
}

// Computed properties
const startFret = computed(() => {
  if (!props.chordData.frets) return 0
  
  const playedFrets = props.chordData.frets.filter(fret => fret > 0)
  if (playedFrets.length === 0) return 0
  
  const minFret = Math.min(...playedFrets)
  // also x5453x: from the nut its 5th fret would fall off the diagram's four frets
  return Math.max(...playedFrets) > numFrets ? minFret - 1 : 0
})

const visibleFrets = computed(() => {
  const frets = []
  for (let i = startFret.value; i <= startFret.value + numFrets; i++) {
    frets.push(i)
  }
  return frets
})

const fingerPositions = computed(() => {
  if (!props.chordData.frets) return []
  
  const positions: Array<{x: number, y: number, finger: number}> = []
  
  props.chordData.frets.forEach((fret, stringIndex) => {
    if (stringIndex >= props.numStrings) return
    if (fret > 0) {
      const x = stringX(stringIndex)
      const y = (fret - startFret.value - 0.5) * fretHeight
      const finger = props.chordData.fingers?.[stringIndex] || 0
      
      // Only show if within diagram bounds
      if (y >= 0 && y <= diagramHeight) {
        positions.push({ x, y, finger })
      }
    }
  })
  
  return positions
})

const stringIndicators = computed(() => {
  if (!props.chordData.frets) return []
  
  const indicators: Array<{x: number, y: number, symbol: string, type: string}> = []
  
  props.chordData.frets.forEach((fret, stringIndex) => {
    if (stringIndex >= props.numStrings) return
    const x = stringX(stringIndex)
    // Just above the nut; the chord name sits above these markers.
    const y = -4
    
    if (fret === 0) {
      // Open string
      indicators.push({
        x,
        y,
        symbol: 'o',
        type: 'open'
      })
    } else if (fret === -1) {
      // Muted string
      indicators.push({
        x,
        y,
        symbol: 'x',
        type: 'muted'
      })
    }
  })
  
  return indicators
})
</script>

<style scoped>
.chord-diagram {
  /* SVG styles handled by attributes */
}

.chord-name {
  fill: var(--tab-primary);
  font-weight: bold;
}

.grid-line {
  stroke: var(--tab-muted);
}

.finger-dot {
  fill: var(--tab-chord-dot);
  stroke: var(--tab-chord-finger);
}

.finger-number {
  fill: var(--tab-chord-finger);
  font-weight: bold;
  font-size: 10px;
}

.muted-indicator {
  fill: var(--tab-muted-string);
}

.open-indicator {
  fill: var(--tab-primary);
}

.string-indicator {
  font-weight: bold;
}

.fret-number {
  fill: var(--tab-secondary);
  font-size: 10px;
  opacity: 0.7;
}
</style> 
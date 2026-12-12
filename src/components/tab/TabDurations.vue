<template>
  <g class="tab-durations">
    <!-- Duration beams connecting notes -->
    <g v-if="beams.length > 0" class="duration-beams">
      <path
        v-for="(beam, index) in beams"
        :key="`beam-${index}`"
        :d="beam.path"
        :stroke-width="BEAM_THICKNESS"
        fill="none"
        class="beam-path"
      />
    </g>
    
    <!-- Note stems (vertical lines from note to beam/flag) -->
    <g v-if="stems.length > 0" class="note-stems">
      <line
        v-for="(stem, index) in stems"
        :key="`stem-${index}`"
        :x1="stem.x"
        :x2="stem.x"
        :y1="stem.y1"
        :y2="stem.y2"
        stroke-width="1"
        class="stem-line"
      />
    </g>
    
    <!-- Note flags (tails for single eighth/sixteenth notes) -->
    <g v-if="flags.length > 0" class="note-flags">
      <g v-for="(flag, index) in flags" :key="`flag-${index}`">
        <path
          v-for="(flagPath, fIndex) in flag.paths"
          :key="`flag-${index}-${fIndex}`"
          :d="flagPath"
          :stroke-width="BEAM_THICKNESS"
          fill="none"
          class="flag-path"
        />
      </g>
    </g>
    
    <!-- Rest signs: paths, not music-font text (utils/restGlyphs.ts says why) -->
    <g v-if="rests.length > 0" class="rests">
      <g v-for="(rest, index) in rests" :key="`rest-${index}`" class="rest-symbol" :transform="`translate(${rest.x} ${rest.y})`">
        <path v-for="(part, partIndex) in rest.paths" :key="partIndex" :d="part.d" :transform="part.dx || part.dy ? `translate(${part.dx} ${part.dy})` : undefined" />
      </g>
    </g>
    
    <!-- Tuplet brackets -->
    <g v-if="tuplets.length > 0" class="tuplets">
      <g v-for="(tuplet, index) in tuplets" :key="`tuplet-${index}`">
        <path
          :d="tuplet.bracketPath"
          stroke-width="1"
          fill="none"
          class="tuplet-bracket"
        />
        <text
          :x="tuplet.textX"
          :y="tuplet.textY"
          font-family="Source Sans Pro"
          font-size="12px"
          text-anchor="middle"
          class="tuplet-number"
        >
          {{ tuplet.number }}
        </text>
      </g>
    </g>
  </g>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { TabBeat } from '../../types/tab'
import type { RowLanes } from '../../utils/tabRowLanes'
import { getMeasureBeatNoteX } from '../../utils/measureBeatLayout'
import { getBeamCount, beatShowsRhythm } from '../../utils/durationUtils'
import { BAR_REST_HEIGHT, restShape, type RestShape } from '../../utils/restGlyphs'
import { getBeamedBeatGroups, getBeamedBeatIndices } from '../../utils/tabBeaming'
import { stringLine } from '../../utils/tabStrings'
import { STEMS_UP_BEAM_Y } from '../../utils/tabRowLanes'
import Settings from '../../stores/settingsState'

// =============================================================================
// Types
// =============================================================================

interface Beam {
  path: string
}

interface Stem {
  x: number
  y1: number
  y2: number
}

interface Flag {
  x: number
  paths: string[]  // Multiple paths for multiple flags (16th = 2 flags, etc.)
}

interface Rest {
  /** Centre of the sign */
  x: number
  y: number
  paths: RestShape['paths']
}

interface Tuplet {
  bracketPath: string
  textX: number
  textY: number
  number: number
}

interface BeatPosition {
  beatIndex: number
  x: number
  beamCount: number
}

interface Props {
  measureData: TabBeat[]
  trackId: number
  voiceId: number
  blockId: number
  stringSpacing: number
  numStrings: number
  measureWidth: number
  lanes?: RowLanes
  /** Rhythm on stems with a second voice in the bar: this (first) voice's stems go up. */
  stemsUp?: boolean
}

const props = defineProps<Props>()

const BEAM_OFFSET_FROM_BOTTOM = 15  // Distance below the last string
const BEAM_SPACING = 6  // Vertical spacing between multiple beams (needs room for 2+ beams)
const BEAM_THICKNESS = 2  // Thickness of beam lines

/** The primary beam: below the strings, or above them for stems going up. */
function getBeamY(): number {
  return props.stemsUp ? STEMS_UP_BEAM_Y : (props.numStrings - 1) * props.stringSpacing + BEAM_OFFSET_FROM_BOTTOM
}

/** Secondary beams and flags stack away from the strings. */
const away = computed(() => (props.stemsUp ? -1 : 1))

/**
 * Where a stem starts. In the rhythm band: below the last string. On stems: at the digit
 * nearest the beam (the lowest one, or the highest for stems going up; a slash's middle).
 */
function stemStartY(beat: TabBeat): number {
  const lastStringY = (props.numStrings - 1) * props.stringSpacing
  if (!Settings.tabRhythmOnStems) return lastStringY + 5
  const ys = beat.slash
    ? [lastStringY / 2]
    : (beat.notes ?? []).flatMap((note, string) =>
        note != null ? [stringLine(string, props.numStrings) * props.stringSpacing] : [],
      )
  if (ys.length === 0) return lastStringY + 5
  return props.stemsUp ? Math.min(...ys) - 8 : Math.max(...ys) + 7
}

function getNoteCenterX(beatIndex: number): number {
  return getMeasureBeatNoteX(props.trackId, props.voiceId, props.blockId, beatIndex, props.measureData)
}

/**
 * Create beam paths for a group of connected notes
 * Properly handles multiple beam levels (8th=1, 16th=2, 32nd=3, 64th=4)
 * 
 * Beaming rules:
 * - Primary beam (level 0) spans all notes in the group
 * - Secondary beams only connect ADJACENT pairs of notes that share that level
 * - For a note with fewer beams, secondary beams break at that note
 */
function createBeamPaths(beamGroup: BeatPosition[]): Beam[] {
  if (beamGroup.length < 2) return []
  
  const maxBeamCount = Math.max(...beamGroup.map(b => b.beamCount))
  if (maxBeamCount <= 0) return []
  
  const beams: Beam[] = []
  const beamY = getBeamY()
  
  // Primary beam (level 0) always spans the entire group
  const primaryY = beamY
  beams.push({ 
    path: `M${beamGroup[0].x} ${primaryY}L${beamGroup[beamGroup.length - 1].x} ${primaryY}` 
  })
  
  // Secondary beams (level 1+) - only connect adjacent notes that BOTH have this level
  for (let level = 1; level < maxBeamCount; level++) {
    const y = beamY + away.value * level * BEAM_SPACING
    
    for (let i = 0; i < beamGroup.length - 1; i++) {
      const current = beamGroup[i]
      const next = beamGroup[i + 1]
      
      // Both notes must have at least this many beams
      if (current.beamCount > level && next.beamCount > level) {
        beams.push({ path: `M${current.x} ${y}L${next.x} ${y}` })
      } else if (current.beamCount > level) {
        // Current note has more beams than next - draw a short "flag" beam
        // This is a partial beam pointing toward the next note
        const flagLength = Math.min(8, (next.x - current.x) / 3)
        beams.push({ path: `M${current.x} ${y}L${current.x + flagLength} ${y}` })
      } else if (next.beamCount > level && i === 0) {
        // First note doesn't have this level but next does - draw partial beam pointing back
        const flagLength = Math.min(8, (next.x - current.x) / 3)
        beams.push({ path: `M${next.x - flagLength} ${y}L${next.x} ${y}` })
      }
    }
    
    // Handle last note if it has more beams than second-to-last
    const lastIdx = beamGroup.length - 1
    const last = beamGroup[lastIdx]
    const secondLast = beamGroup[lastIdx - 1]
    if (last.beamCount > level && secondLast.beamCount <= level) {
      const flagLength = Math.min(8, (last.x - secondLast.x) / 3)
      beams.push({ path: `M${last.x - flagLength} ${y}L${last.x} ${y}` })
    }
  }
  
  return beams
}

function createTupletBracket(group: { beatIndex: number; x: number }[], number: number): Tuplet {
  const startX = group[0].x - 5
  const endX = group[group.length - 1].x + 5
  // Tuplets live in their own lane below the rhythm band.
  const lane = props.lanes?.below.tuplet
  const y = lane ? lane.top + 3 : getBeamY() + 25
  const bracketHeight = 6
  
  return {
    bracketPath: `M${startX} ${y}L${startX} ${y + bracketHeight}L${endX} ${y + bracketHeight}L${endX} ${y}`,
    textX: (startX + endX) / 2,
    textY: y + bracketHeight + 11,
    number
  }
}

const beamGroups = computed(() =>
  getBeamedBeatGroups(props.measureData).map((group) =>
    group.map(({ beatIndex, beamCount }) => ({
      beatIndex,
      beamCount,
      x: getNoteCenterX(beatIndex),
    }))
  )
)

const beamedBeatIndices = computed((): Set<number> => {
  return getBeamedBeatIndices(props.measureData)
})

/**
 * Calculate beam paths for connected eighth/sixteenth/etc notes
 * Groups consecutive beamable notes and creates beams for groups of 2+
 */
const beams = computed((): Beam[] => {
  return beamGroups.value.flatMap((group) => createBeamPaths(group))
})

/**
 * Calculate stems for notes that need them
 * Stems are shown for all notes except whole notes
 * - Half notes get a short stem (half the height, on the beam side)
 * - Quarter notes get just a stem (no flag)
 * - Eighth notes get stem + 1 flag/beam
 * - Sixteenth notes get stem + 2 flags/beams
 */
const stems = computed((): Stem[] => {
  const result: Stem[] = []
  const beamY = getBeamY()
  
  props.measureData.forEach((beat, beatIndex) => {
    if (!beat) return
    
    if (!beatShowsRhythm(beat)) return
    
    // Get base duration (without 'r' suffix)
    const baseDuration = beat.duration?.replace('r', '') || 'q'
    
    // Whole notes have no stem in tab
    if (baseDuration === 'w' || baseDuration === 'whole') {
      return
    }
    const isHalf = baseDuration === 'h' || baseDuration === 'half'
    
    const x = getNoteCenterX(beatIndex)
    // Stem goes from its start (stemStartY) to the beam line; a half note's is half as long
    const stemTop = stemStartY(beat)
    const y1 = isHalf ? (stemTop + beamY) / 2 : stemTop
    const y2 = beamY
    
    result.push({ x, y1, y2 })
  })
  
  return result
})

/**
 * Calculate flags for single notes that aren't connected by beams
 * Flags are the "tails" on eighth/sixteenth notes when not beamed
 */
const flags = computed((): Flag[] => {
  const result: Flag[] = []
  const FLAG_LENGTH = 10  // Length of the flag curve
  const beamY = getBeamY()
  
  props.measureData.forEach((beat, beatIndex) => {
    if (!beat) return
    
    const beamCount = getBeamCount(beat.duration)
    const hasNotes = beatShowsRhythm(beat)
    
    // Only add flags for notes that:
    // 1. Have a beam count > 0 (eighth notes or shorter)
    // 2. Have notes (not a rest)
    // 3. Are NOT part of a beam group
    if (beamCount === 0 || !hasNotes || beamedBeatIndices.value.has(beatIndex)) return
    
    const x = getNoteCenterX(beatIndex)
    const paths: string[] = []
    
    // Create curved flag paths (one for each beam level)
    const dir = away.value
    for (let level = 0; level < beamCount; level++) {
      const startY = beamY + dir * level * BEAM_SPACING
      // A curved flag to the right, away from the strings
      const path = `M${x} ${startY}Q${x + FLAG_LENGTH} ${startY + dir * 3} ${x + FLAG_LENGTH - 2} ${startY + dir * 10}`
      paths.push(path)
    }
    
    result.push({ x, paths })
  })
  
  return result
})

/**
 * Calculate rest symbols to display
 * Shows rests ONLY when beat has no notes at all
 * Never show rest if any note exists on the beat
 */
const rests = computed((): Rest[] => {
  const result: Rest[] = []
  const spacing = props.stringSpacing
  const centerY = ((props.numStrings - 1) * spacing) / 2
  // As in notation: the whole rest hangs from the line at or above the middle, the half rest
  // sits on the line at or below it, so the two bars stay apart.
  const lineAbove = Math.floor(centerY / spacing + 1e-6) * spacing
  const lineBelow = Math.ceil(centerY / spacing - 1e-6) * spacing

  props.measureData.forEach((beat, beatIndex) => {
    if (!beat?.duration) return

    // Never show a rest over notes or a slash
    if (beatShowsRhythm(beat)) return

    const shape = restShape(beat.duration)
    const y =
      shape.kind === 'whole'
        ? lineAbove + BAR_REST_HEIGHT / 2
        : shape.kind === 'half'
          ? lineBelow - BAR_REST_HEIGHT / 2
          : centerY
    result.push({ x: getNoteCenterX(beatIndex), y, paths: shape.paths })
  })
  
  return result
})

/**
 * Calculate tuplet brackets
 */
const tuplets = computed((): Tuplet[] => {
  const result: Tuplet[] = []
  let currentGroup: { beatIndex: number; x: number }[] = []
  let currentTupletValue = 0
  let currentTupletId: number | undefined
  
  props.measureData.forEach((beat, beatIndex) => {
    if (!beat) return
    
    const tupletValue = beat.tuplet || 0
    
    if (tupletValue > 0) {
      // One bracket per tuplet group: two triplets in a row are two groups (`tupletId`, numbered on load).
      const sameGroup = currentTupletValue === tupletValue && beat.tupletId === currentTupletId
      currentTupletId = beat.tupletId
      if (currentTupletValue === 0 || sameGroup) {
        // Continue or start group
        currentTupletValue = tupletValue
        currentGroup.push({
          beatIndex,
          x: getNoteCenterX(beatIndex)
        })
      } else {
        // Different tuplet value - end current and start new
        if (currentGroup.length > 1) {
          result.push(createTupletBracket(currentGroup, currentTupletValue))
        }
        currentTupletValue = tupletValue
        currentGroup = [{ beatIndex, x: getNoteCenterX(beatIndex) }]
      }
    } else if (currentGroup.length > 0) {
      // End current tuplet group
      if (currentGroup.length > 1) {
        result.push(createTupletBracket(currentGroup, currentTupletValue))
      }
      currentGroup = []
      currentTupletValue = 0
    }
  })
  
  // Handle remaining group
  if (currentGroup.length > 1) {
    result.push(createTupletBracket(currentGroup, currentTupletValue))
  }
  
  return result
})
</script>

<style scoped>
.beam-path {
  stroke: var(--tab-muted);
}

.stem-line {
  stroke: var(--tab-muted);
}

.flag-path {
  stroke: var(--tab-muted);
}

.rest-symbol {
  fill: var(--tab-muted);
  user-select: none;
}

.tuplet-bracket {
  stroke: var(--tab-muted);
}

.tuplet-number {
  fill: var(--tab-muted);
}
</style>

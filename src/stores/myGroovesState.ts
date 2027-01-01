import { reactive } from 'vue'
import type { Groove } from '../data/grooves/format'

/** The user's own grooves, newest first (`services/grooves/myGrooves.ts` keeps them in this browser). */
export const myGroovesState = reactive({ loaded: false, grooves: [] as Groove[] })

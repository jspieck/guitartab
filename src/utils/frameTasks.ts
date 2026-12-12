/**
 * Work for the next animation frame, batched: what the app used `fastdom.mutate` for (it
 * never used `measure`). Replaces the fastdom package, which cost ~1.5 KB of startup JS for
 * this one function (Big win 37 needed the room).
 */

type Task = () => void

const raf: (callback: () => void) => unknown =
  typeof requestAnimationFrame === 'function'
    ? (callback) => requestAnimationFrame(callback)
    : (callback) => setTimeout(callback, 16)

let queue: Task[] = []

function flush(): void {
  const tasks = queue
  queue = []
  let failure: unknown = null
  for (const task of tasks) {
    try {
      task()
    } catch (error) {
      // the other tasks still run, as with fastdom; the first error is reported afterwards
      failure ??= error
    }
  }
  if (failure != null) throw failure
}

/** Runs `task` in the next frame, after the tasks queued before it. */
function mutate(task: Task): void {
  queue.push(task)
  if (queue.length === 1) raf(flush)
}

export default { mutate }

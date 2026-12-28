/**
 * Recordings kept in this browser (Big win 27): IndexedDB, by the SHA-256 of the file, so a
 * song's link (`RecordingLink.hash`) finds its recording again after a reload or when the
 * .gt file is opened again. Nothing is uploaded.
 */

export interface StoredRecording {
  hash: string
  name: string
  type: string
  size: number
  data: Blob
  addedAt: number
}

const DB_NAME = 'guitartab-recordings'
const STORE = 'files'

let database: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'hash' })
      }
    }
    request.onsuccess = () => {
      // Closed by the browser (site data cleared): the next request opens it again.
      request.result.onclose = () => (database = null)
      resolve(request.result)
    }
    request.onerror = () => {
      database = null
      reject(request.error ?? new Error('The recordings storage could not be opened.'))
    }
  })
  return database
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Storage request failed.'))
  })
}

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return (await open()).transaction(STORE, mode).objectStore(STORE)
}

/** SHA-256 of the bytes, hex. */
export async function hashBytes(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function saveRecording(recording: StoredRecording): Promise<void> {
  await done((await store('readwrite')).put(recording))
}

export async function findRecording(hash: string): Promise<StoredRecording | null> {
  return ((await done((await store('readonly')).get(hash))) as StoredRecording | undefined) ?? null
}

export async function listRecordings(): Promise<StoredRecording[]> {
  const all = (await done((await store('readonly')).getAll())) as StoredRecording[]
  return all.sort((a, b) => b.addedAt - a.addedAt)
}

export async function deleteRecording(hash: string): Promise<void> {
  await done((await store('readwrite')).delete(hash))
}

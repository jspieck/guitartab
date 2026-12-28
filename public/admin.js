// The admin page for reported share links (Big win 49, audit decision 4). Plain script, no
// build step: it calls the server's /api/admin/shares/* endpoints with the ADMIN_TOKEN, kept in
// sessionStorage (this tab only). Text from reports is untrusted: it only ever goes into
// textContent, never into HTML.

const TOKEN_KEY = 'serenetab_admin_token'
const $ = (id) => document.getElementById(id)

function token() {
  return sessionStorage.getItem(TOKEN_KEY) || ''
}

function setStatus(text) {
  $('status').textContent = text
}

async function api(method, path, body) {
  const response = await fetch(`/api/admin/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  })
  if (response.status === 401) throw new Error('The token is wrong.')
  if (response.status === 404) throw new Error('Not found (or the server has no ADMIN_TOKEN).')
  if (response.status === 429) throw new Error('Too many requests; wait a few minutes.')
  if (!response.ok) throw new Error(`The server answered ${response.status}.`)
  return response.json()
}

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (className) node.className = className
  return node
}

function when(iso) {
  return iso ? new Date(iso).toLocaleString() : ''
}

const REASONS = { copyright: 'Copyright', abuse: 'Abuse', other: 'Other' }

function renderShare(details) {
  const { share, url, song, owner, reports } = details
  const box = element('section', null, `share${share.takenDownAt ? ' share--down' : ''}`)
  const title = song ? `${song.title}${song.artist ? ` – ${song.artist}` : ''}` : '(song deleted)'
  box.append(element('h2', title))
  const link = element('a', url)
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  const meta = element('p', null, 'share__meta')
  meta.append(
    link,
    document.createTextNode(` · ${share.views === 1 ? '1 view' : `${share.views} views`} · created ${when(share.createdAt)}`),
  )
  box.append(meta)
  box.append(
    element('p', `Owner: ${owner ? `${owner.email}${owner.displayName ? ` (${owner.displayName})` : ''}` : '–'}`, 'share__meta'),
  )
  if (share.takenDownAt) {
    box.append(
      element(
        'p',
        `Taken down ${when(share.takenDownAt)}${share.takedownReason ? `: ${share.takedownReason}` : ''}`,
        'share__meta',
      ),
    )
  }
  for (const report of reports) {
    const item = element('div', null, 'report')
    const status = report.resolvedAt ? ` · ${report.resolution} ${when(report.resolvedAt)}` : ' · open'
    item.append(element('p', `${REASONS[report.reason] || report.reason} · ${when(report.createdAt)}${status}`, 'report__meta'))
    item.append(element('p', report.message))
    if (report.contact) item.append(element('p', `Contact: ${report.contact}`, 'report__meta'))
    box.append(item)
  }

  const actions = element('div', null, 'share__actions')
  if (share.takenDownAt) {
    const restore = element('button', 'Restore the link')
    restore.type = 'button'
    restore.addEventListener('click', () => act(`shares/${share.id}/restore`))
    actions.append(restore)
  } else {
    const reason = element('input')
    reason.placeholder = 'Reason (shown to nobody but you)'
    reason.maxLength = 200
    reason.setAttribute('aria-label', 'Reason for taking the link down')
    const takedown = element('button', 'Take down', 'site-button')
    takedown.type = 'button'
    takedown.addEventListener('click', () => {
      if (window.confirm(`Take down ${url}? It stops opening at once.`))
        act(`shares/${share.id}/takedown`, { reason: reason.value })
    })
    actions.append(reason, takedown)
  }
  if (reports.some((report) => !report.resolvedAt)) {
    const dismiss = element('button', 'Dismiss reports, keep the link')
    dismiss.type = 'button'
    dismiss.addEventListener('click', () => act(`shares/${share.id}/dismiss`))
    actions.append(dismiss)
  }
  box.append(actions)
  return box
}

function show(list, emptyText) {
  const target = $('list')
  target.replaceChildren(...list.map(renderShare))
  setStatus(list.length ? `${list.length} link${list.length === 1 ? '' : 's'}` : emptyText)
}

async function load() {
  if (!token()) return setStatus('Enter the admin token.')
  setStatus('Loading…')
  try {
    show(await api('GET', `shares/reports${$('showAll').checked ? '?all=1' : ''}`), 'No open reports.')
  } catch (error) {
    setStatus(error.message)
  }
}

/** One row per event, one column per month (oldest first), the most used on top. */
function usageTable(months) {
  const columns = [...months].reverse()
  const names = [...new Set(columns.flatMap(({ counts }) => Object.keys(counts)))]
  const total = (name) => columns.reduce((sum, { counts }) => sum + (counts[name] || 0), 0)
  names.sort((a, b) => total(b) - total(a))
  const table = element('table')
  const head = element('tr')
  head.append(...['Event', ...columns.map(({ month }) => month)].map((text) => element('th', text)))
  table.append(head)
  for (const name of names) {
    const row = element('tr')
    row.append(element('th', name), ...columns.map(({ counts }) => element('td', String(counts[name] || 0))))
    table.append(row)
  }
  return table
}

async function loadUsage() {
  if (!token()) return
  try {
    const months = await api('GET', 'usage?months=6')
    $('usage').replaceChildren(months.length ? usageTable(months) : element('p', 'Nothing counted yet.'))
  } catch (error) {
    $('usage').replaceChildren(element('p', error.message))
  }
}

async function act(path, body) {
  try {
    await api('POST', path, body || {})
    await load()
  } catch (error) {
    setStatus(error.message)
  }
}

$('tokenForm').addEventListener('submit', (event) => {
  event.preventDefault()
  sessionStorage.setItem(TOKEN_KEY, $('token').value.trim())
  $('token').value = ''
  void load()
  void loadUsage()
})

$('lookupForm').addEventListener('submit', async (event) => {
  event.preventDefault()
  const id = /([A-Za-z0-9_-]{16})\/?$/.exec($('lookup').value.trim().split(/[?#]/)[0])?.[1]
  if (!id) return setStatus('That is not a share link.')
  try {
    show([await api('GET', `shares/${id}`)], '')
  } catch (error) {
    setStatus(error.message)
  }
})

$('showAll').addEventListener('change', () => void load())

void load()
void loadUsage()

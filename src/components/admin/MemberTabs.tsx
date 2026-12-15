'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

export interface MemberTab {
  id: string
  label: string
  /** Small count/status shown next to the label, e.g. "12/40". */
  badge?: string | null
  /** Amber dot = something here needs attention. */
  alert?: boolean
  content: ReactNode
}

// Tabs for the admin member profile so staff jump straight to a section instead
// of scrolling. The active tab lives in the URL hash (#payments, #homework…), so
// links from the bell, the popup and the stat cards open the right tab, and a
// reload keeps it. A tab mounts the first time it's opened and then stays
// mounted (hidden), so its data loads once and unsaved edits survive switching.
export default function MemberTabs({ tabs, defaultTab }: { tabs: MemberTab[]; defaultTab?: string }) {
  const first = defaultTab ?? tabs[0]?.id
  const [active, setActive] = useState(first)
  const [visited, setVisited] = useState<Set<string>>(() => new Set(first ? [first] : []))
  const barRef = useRef<HTMLDivElement>(null)

  const ids = tabs.map((t) => t.id).join('|')

  // scroll: 'always' brings the tab bar into view (deep links, stat cards);
  // 'ifStuck' only re-aligns when the bar is already pinned at the top, so a
  // tab switch never leaves you halfway down the previous section.
  const show = useCallback((id: string, scroll: 'always' | 'ifStuck') => {
    if (!ids.split('|').includes(id)) return
    setActive(id)
    setVisited((v) => (v.has(id) ? v : new Set(v).add(id)))
    const bar = barRef.current
    if (!bar) return
    if (scroll === 'always' || bar.getBoundingClientRect().top < 90) bar.scrollIntoView({ block: 'start' })
  }, [ids])

  useEffect(() => {
    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1))
      if (id) show(id, 'always')
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [show])

  // Keep the active tab visible in the strip when it overflows sideways (phones).
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const strip = stripRef.current
    const tab = strip?.querySelector<HTMLElement>(`#tab-${CSS.escape(active ?? '')}`)
    if (!strip || !tab) return
    const left = tab.offsetLeft - strip.offsetLeft
    if (left < strip.scrollLeft || left + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: Math.max(0, left - 16), behavior: 'smooth' })
    }
  }, [active])

  function select(id: string) {
    show(id, 'ifStuck')
    window.history.replaceState(null, '', `#${id}`)
  }

  return (
    <div>
      <div
        ref={barRef}
        className="sticky top-14 md:top-[71px] z-[4] -mx-4 sm:-mx-8 px-4 sm:px-8 mb-6 bg-[var(--bg)] border-b border-[var(--border-color)] scroll-mt-14 md:scroll-mt-[71px]"
      >
        <div ref={stripRef} role="tablist" aria-label="Member sections" className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => {
            const on = t.id === active
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={on}
                aria-controls={`panel-${t.id}`}
                onClick={() => select(t.id)}
                className={`relative flex-none flex items-center gap-1.5 px-3.5 py-3 text-[13px] whitespace-nowrap transition-colors border-b-2 -mb-px ${
                  on
                    ? 'border-[var(--gold)] text-[var(--text)]'
                    : 'border-transparent text-[var(--text-3)] hover:text-[var(--text)]'
                }`}
              >
                {t.label}
                {t.badge ? (
                  <span className={`text-[11px] rounded-full px-1.5 py-px ${on ? 'bg-[var(--gold-soft)] text-[var(--gold-text)]' : 'bg-[var(--surface)] text-[var(--text-3)]'}`}>
                    {t.badge}
                  </span>
                ) : null}
                {t.alert ? <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-label="needs attention" /> : null}
              </button>
            )
          })}
        </div>
      </div>

      {tabs.map((t) =>
        visited.has(t.id) ? (
          <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={t.id !== active}>
            {t.content}
          </div>
        ) : null
      )}
    </div>
  )
}

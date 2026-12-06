/**
 * Entrata dei blocchi allo scorrimento. Il contenuto è visibile di default:
 * solo i blocchi sotto la piega, a pagina pronta, partono nascosti.
 */
export function useReveal() {
  onMounted(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'))
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          const t = e.target as HTMLElement
          t.classList.remove('rv-pre')
          t.classList.add('rv-in')
          io.unobserve(t)
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    )
    for (const el of els) {
      if (el.getBoundingClientRect().top > window.innerHeight * 0.92) {
        el.classList.add('rv-pre')
        io.observe(el)
      }
    }
  })
}

/** true quando l'elemento è visibile: serve a far partire le animazioni a tempo */
export function useInView(target: Ref<HTMLElement | null>) {
  const seen = ref(false)
  onMounted(() => {
    if (!target.value) return
    const io = new IntersectionObserver(
      ([e]) => {
        seen.value = e.isIntersecting
      },
      { threshold: 0.35 },
    )
    io.observe(target.value)
    onBeforeUnmount(() => io.disconnect())
  })
  return seen
}

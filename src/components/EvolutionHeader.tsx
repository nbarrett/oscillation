"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { SiteLinks } from "@/components/SiteLinks"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import { cn } from "@/lib/cn"
import { EVOLUTION_SECTIONS } from "@/lib/evolution-stats"
import styles from "./EvolutionHeader.module.css"

const READING_LINE = 160

function sectionInView(): string | null {
  return [...EVOLUTION_SECTIONS].reverse().find(({ id }) => {
    const section = document.getElementById(id)
    return section !== null && section.getBoundingClientRect().top <= READING_LINE
  })?.id ?? null
}

export function EvolutionHeader() {
  const [scrolled, setScrolled] = useState(false)
  const [current, setCurrent] = useState<string | null>(null)

  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > 24)
      setCurrent(sectionInView())
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      window.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [])

  return (
    <header className={cn(styles.header, scrolled && styles.scrolled)}>
      <Link href="/" className={styles.brand} aria-label="Oscillation home">
        <Image src="/favicon.ico" alt="" width={46} height={42} unoptimized /><span>Oscillation</span>
      </Link>
      <nav className={styles.sections} aria-label="On this page">
        {EVOLUTION_SECTIONS.map(({ id, label }) => (
          <a key={id} href={`#${id}`} aria-current={current === id ? "location" : "false"}>{label}</a>
        ))}
      </nav>
      <div className={styles.tools}><SiteLinks current="evolution" /><ThemeToggle /></div>
    </header>
  )
}

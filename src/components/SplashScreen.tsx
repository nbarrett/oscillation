"use client"

import dynamic from "next/dynamic"
import Image from "next/image"
import { ArrowRight, BookOpen, Flag, MapPinned } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { SiteLinks } from "@/components/SiteLinks"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"
import { CATEGORY_TO_COLOUR, POI_CATEGORIES, POST_NAMES } from "@/lib/poi-categories"
import { colouredSvg, POI_COLOURS } from "@/stores/poi-icons"
import styles from "./SplashScreen.module.css"

const MapExample = dynamic(() => import("./SplashMap"), { ssr: false })

export function HowToPlay({ compact = false }: { compact?: boolean }) {
  const icons = useCategoryIconSvgs()
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" className={compact ? "size-9 p-0" : styles.guide} aria-label="How to play">
          <BookOpen size={19} />{!compact && "How to play"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[94vw] max-w-xl overflow-y-auto rounded-2xl bg-card">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">How to play</DialogTitle>
          <DialogDescription>Collect all five colours, then move to the Finishing Point, marked with a red flag.</DialogDescription>
        </DialogHeader>
        <MapExample />
        <div className="grid grid-cols-5 gap-1 text-center text-xs">
          {POI_CATEGORIES.map(category => (
            <div key={category}>
              <div className="mx-auto mb-2 grid size-12 place-items-center rounded-full bg-white shadow-sm" style={{ borderBottom: "5px solid " + POI_COLOURS[category] }} dangerouslySetInnerHTML={{ __html: colouredSvg(icons[category], POI_COLOURS[category], 34) }} />
              <strong>{POST_NAMES[category]}</strong>
              <div className="capitalize text-muted-foreground">{CATEGORY_TO_COLOUR[category]}</div>
            </div>
          ))}
        </div>
        <div className="space-y-3 text-sm leading-relaxed">
          <p><strong>Set the course.</strong> Choose a car and an area. Take turns placing the five staging posts or have the game place them for you.</p>
          <p><strong>Drive.</strong> Roll two dice. Each square counts once per crossing. Follow connected A and B roads without cutting diagonally. Use the arrows to compare routes or select a highlighted destination on the map.</p>
          <p><strong>Collect.</strong> Drive through a post to pick up its token. You can pass other cars, the start and staging posts, but you can’t park there. Reach the finish with all five colours to win.</p>
          <p><strong>Doubles.</strong> With double ones to fours, place a roadblock at a matching crossing. With double fives or sixes, remove one. If there’s no legal action, add a second roll to your move.</p>
          <p><strong>Travel cards.</strong> An exit leads to another road on the edge. Spend the rest of your roll heading inland. Landing on a station or motorway junction can give you a free ride.</p>
          <p><strong>Leapfrogging.</strong> If enabled, overtaking takes the other car’s top token. They can reclaim it and the next token by passing you on their next turn. A player with nothing to lose misses a throw.</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default function SplashScreen({ onStart }: { onStart: () => void }) {
  return (
    <div className={styles.screen}>
      <Image src="/oscillation-coast.webp" fill preload alt="" className={styles.board} />
      <main className={styles.content}>
        <div className={styles.topRow}>
          <div className={styles.credit}><Image src="/favicon.ico" alt="OS" width={46} height={42} unoptimized /> A game by Kerry Barrett</div>
          <SiteLinks current="home" />
        </div>
        <section className={styles.intro}>
          <h1>Oscillation<span>.</span></h1>
          <p>Move across real Ordnance Survey maps on A and B roads. Collect five different tokens and be first to the Finishing Point.</p>
          <div className={styles.actions}>
            <Button className={styles.start} onClick={onStart}>
              <Flag size={20} fill="currentColor" /> Start game <ArrowRight className="ml-2" size={21} />
            </Button>
            <HowToPlay />
          </div>
        </section>
        <footer className={styles.footer}>
          <a href="https://osdatahub.os.uk" target="_blank" rel="noopener noreferrer">
            <MapPinned size={17} /> Maps by Ordnance Survey
          </a>
          <span>In memory of Kerry Barrett</span>
        </footer>
      </main>
    </div>
  )
}

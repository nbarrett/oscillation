"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import Image from "next/image"
import { Pause, Play } from "lucide-react"
import styles from "./PhotoStory.module.css"

const HOLD_MS = 6500

const PHOTOS = [
  { src: "/prototype-box.webp", caption: "The only prototype ever made", alt: "The original Oscillation box, covered in an Ordnance Survey map, with the words exciting, educational, every game is different", whole: true },
  { src: "/story/guy-and-lynds.webp", caption: "Guy and Lynds play in 2020", alt: "Two players on a sofa taking a turn on the prototype board" },
  { src: "/story/board-in-play.webp", caption: "The board in play", alt: "The prototype map board on a wooden table with its pieces, typed cards and rules" },
  { src: "/prototype-card.webp", caption: "An Edge of Roads card", alt: "A typed card reading Take 1st A Road Clockwise, held above the board and its coloured pieces" },
  { src: "/story/guy-wins.webp", caption: "Guy wins the game!", alt: "Guy with a game card stuck to his forehead while Lynds smiles beside him" },
  { src: "/story/friends-2020.webp", caption: "A game with friends in 2020", alt: "Five people around a kitchen table, one standing to read a card" },
  { src: "/story/friends-2021.webp", caption: "Denise, Rachel and Stuart play in 2021", alt: "Three smiling players around the prototype board" },
  { src: "/story/family-2023.webp", caption: "The younger family play, Christmas 2023", alt: "Five members of the family gathered behind the board at Christmas" },
]

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"

function watchMotion(changed: () => void) {
  const query = window.matchMedia(REDUCED_MOTION)
  query.addEventListener("change", changed)
  return () => query.removeEventListener("change", changed)
}

export function PhotoStory() {
  const [{ current, previous }, setSlide] = useState<{ current: number; previous: number | null }>({ current: 0, previous: null })
  const [choice, setPlaying] = useState<boolean | null>(null)
  const reducedMotion = useSyncExternalStore(watchMotion, () => window.matchMedia(REDUCED_MOTION).matches, () => true)
  const playing = choice ?? !reducedMotion

  const show = (index: number) => setSlide(slide => index === slide.current ? slide : { current: index, previous: slide.current })

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => show((current + 1) % PHOTOS.length), HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [playing, current])

  return (
    <figure className={styles.story} aria-label="Photos of the prototype being played">
      <div className={styles.frame}>
        {PHOTOS.map(({ src, alt, whole }, index) => (
          <div key={src} className={styles.photo} data-state={index === current ? "current" : index === previous ? "previous" : "waiting"} aria-hidden={index !== current}>
            {whole && <Image src={src} fill alt="" className={styles.backdrop} />}
            <Image src={src} fill alt={alt} loading="eager" className={whole ? styles.whole : styles.cover} />
          </div>
        ))}
      </div>
      <figcaption className={styles.caption}><span key={current}>{PHOTOS[current].caption}</span></figcaption>
      <div className={styles.controls}>
        <button type="button" className={styles.toggle} aria-label={playing ? "Pause the photos" : "Play the photos"} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
        </button>
        {PHOTOS.map(({ src, caption }, index) => (
          <button key={src} type="button" className={styles.dot} aria-label={"Show photo: " + caption} aria-current={index === current}
            onClick={() => { setPlaying(false); show(index) }} />
        ))}
      </div>
    </figure>
  )
}

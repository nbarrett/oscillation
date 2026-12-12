import type { CSSProperties } from "react"
import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { ArrowRight, Flag } from "lucide-react"
import { RepositoryLink, SiteLinks } from "@/components/SiteLinks"
import { ThemeToggle } from "@/components/ui/theme-toggle"
import {
  ARCHITECTURE, CONTRIBUTORS, HEADLINES, LARGEST_FILES, MAPPING, MILESTONES, MONTHLY_COMMITS, STACK_CHANGES, STATS_DATE, TECHNOLOGY,
} from "@/lib/evolution-stats"
import { TOKEN_HEX } from "@/stores/poi-icons"
import styles from "./page.module.css"

export const metadata: Metadata = {
  title: "Codebase evolution | Oscillation",
  description: "How Kerry Barrett’s 1980s board game became a multiplayer race across real Ordnance Survey maps",
}

const TOKENS = Object.values(TOKEN_HEX)
const AXIS_MAX = 60
const AXIS_TICKS = [60, 40, 20, 0]
const ROAD_LEFT = "M28 0 C28 50 72 50 72 100"
const ROAD_RIGHT = "M72 0 C72 50 28 50 28 100"

function commitTotal(month: typeof MONTHLY_COMMITS[number]): number {
  return CONTRIBUTORS.reduce((total, { key }) => total + month[key], 0)
}

function commitLabel(count: number): string {
  return `${count} ${count === 1 ? "commit" : "commits"}`
}

function Road({ index }: { index: number }) {
  const path = index % 2 === 0 ? ROAD_LEFT : ROAD_RIGHT
  return (
    <svg className={styles.road} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path className={styles.verge} d={path} />
      <path className={styles.tarmac} d={path} />
      <path className={styles.dashes} d={path} />
    </svg>
  )
}

function CommitChart() {
  return (
    <figure className={styles.chart}>
      <ul className={styles.legend} aria-label="Contributors">
        {CONTRIBUTORS.map(({ key, name }) => <li key={key}><i data-series={key} />{name}</li>)}
      </ul>
      <div className={styles.chartScroll} tabIndex={0} role="group" aria-label="Commits in each active month">
        <div className={styles.plot}>
          <div className={styles.grid} aria-hidden="true">
            {AXIS_TICKS.map(tick => <span key={tick} style={{ bottom: `${tick / AXIS_MAX * 100}%` }}>{tick}</span>)}
          </div>
          <ol className={styles.columns}>
            {MONTHLY_COMMITS.map(month => {
              const total = commitTotal(month)
              const breakdown = CONTRIBUTORS.filter(({ key }) => month[key] > 0)
              return (
                <li key={month.month + month.year} tabIndex={0} aria-label={`${month.month} ${month.year}: ${commitLabel(total)}${breakdown.length > 0 ? ". " + breakdown.map(({ key, name }) => `${name} ${month[key]}`).join(", ") : ""}`}>
                  <div className={styles.column}>
                    <div className={styles.stack} style={{ height: `${total / AXIS_MAX * 100}%` }}>
                      {total > 0 && <b>{total}</b>}
                      {[...breakdown].reverse().map(({ key }) => <i key={key} data-series={key} style={{ flexGrow: month[key] }} />)}
                    </div>
                    <div className={styles.tip} aria-hidden="true">
                      <strong>{month.month} {month.year}</strong>
                      {breakdown.length === 0 && <span>No commits</span>}
                      {breakdown.map(({ key, name }) => <span key={key}><i data-series={key} />{name}<b>{month[key]}</b></span>)}
                    </div>
                  </div>
                  <span className={styles.month}>{month.month}<small>{month.year}</small></span>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
      <figcaption>The gaps between January 2024, September 2025 and January 2026 are left out.</figcaption>
    </figure>
  )
}

export default function EvolutionPage() {
  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <Image src="/oscillation-coast.webp" fill preload alt="" className={styles.heroImage} />
        <div className={styles.topRow}>
          <Link href="/" className={styles.brand}><Image src="/favicon.ico" alt="" width={46} height={42} unoptimized /> Oscillation</Link>
          <div className={styles.tools}><SiteLinks current="evolution" /><ThemeToggle /></div>
        </div>
        <div className={styles.intro}>
          <h1>Codebase evolution<span>.</span></h1>
          <p>How a handmade 1980s board game became a multiplayer race across real Ordnance Survey maps.</p>
        </div>
        <dl className={styles.headlines}>
          {HEADLINES.map(({ value, label, detail }) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd><dd>{detail}</dd></div>
          ))}
        </dl>
      </header>

      <main>
        <section className={styles.kerry}>
          <figure>
            <Image src="/prototype-box.webp" width={1182} height={665} alt="The original Oscillation box, covered in an Ordnance Survey map, with the words exciting, educational, every game is different" />
            <figcaption>The only prototype ever made</figcaption>
          </figure>
          <div>
            <h2>It started with Kerry</h2>
            <p>Kerry Barrett was an Ordnance Survey surveyor all his working life. He was convinced that a fun and interesting game could be found inside every map, and he spent years designing one. He even took it to Waddingtons.</p>
            <p>Kerry died in 2012. This version is a tribute to his creativity and his love of maps, played on the maps he devoted his career to.</p>
          </div>
        </section>

        <section className={styles.journey}>
          <div className={styles.journeyIntro}>
            <h2>The road so far</h2>
            <p>The 2026 rebuild was playable within five weeks. It has kept moving ever since.</p>
            <figure>
              <Image src="/prototype-card.webp" width={1024} height={768} alt="A typed card reading Take 1st A Road Clockwise, held above the prototype board and its coloured pieces" />
              <figcaption>One of Kerry’s typed cards. The same decks are in the game today.</figcaption>
            </figure>
          </div>
          <ol className={styles.milestones}>
            {MILESTONES.map(({ date, title, text, commits }, index) => {
              const finish = index === MILESTONES.length - 1
              return (
                <li key={title} data-side={index % 2 === 0 ? "left" : "right"}>
                  {!finish && <Road index={index} />}
                  <span className={finish ? styles.finish : styles.token} style={{ "--token": TOKENS[index % TOKENS.length] } as CSSProperties} aria-hidden="true">
                    {finish && <Flag size={22} fill="currentColor" />}
                  </span>
                  <div className={styles.milestone}>
                    <time>{date}</time>
                    <h3>{title}</h3>
                    <p>{text}</p>
                    {commits > 0 && <small>{commitLabel(commits)}</small>}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>

        <section className={styles.panel}>
          <h2>Who drove, and when</h2>
          <CommitChart />
          <div className={styles.drivers}>
            {CONTRIBUTORS.map(({ key, name, commits, added, removed, active, focus }) => (
              <article key={key}>
                <h3><i data-series={key} />{name}</h3>
                <p>{focus}</p>
                <dl>
                  <div><dt>Commits</dt><dd>{commits}</dd></div>
                  <div><dt>Lines added</dt><dd>{added.toLocaleString("en-GB")}</dd></div>
                  <div><dt>Lines removed</dt><dd>{removed.toLocaleString("en-GB")}</dd></div>
                  <div><dt>Active</dt><dd>{active}</dd></div>
                </dl>
              </article>
            ))}
          </div>
          <p className={styles.note}>Line counts leave out package lock files.</p>
        </section>

        <section className={styles.bonnet}>
          <div>
            <h2>Under the bonnet</h2>
            <dl className={styles.parts}>
              {ARCHITECTURE.map(({ count, name, text }) => (
                <div key={name}><dt><b>{count}</b>{name}</dt><dd>{text}</dd></div>
              ))}
            </dl>
          </div>
          <div>
            <h2>Longest files</h2>
            <ol className={styles.files}>
              {LARGEST_FILES.map(({ name, lines }) => (
                <li key={name}>
                  <span>{name}</span><b>{lines.toLocaleString("en-GB")} lines</b>
                  <i style={{ width: `${lines / LARGEST_FILES[0].lines * 100}%` }} aria-hidden="true" />
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={styles.panel}>
          <h2>Then and now</h2>
          <table className={styles.changes}>
            <thead><tr><th scope="col">Part</th><th scope="col">2024 prototype</th><th scope="col">2026 game</th></tr></thead>
            <tbody>
              {STACK_CHANGES.map(({ part, before, after }) => (
                <tr key={part}><th scope="row">{part}</th><td>{before}</td><td>{after}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className={styles.bonnet}>
          <div>
            <h2>Where the map comes from</h2>
            <dl className={styles.mapping}>
              {MAPPING.map(({ name, text }) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
            </dl>
          </div>
          <div>
            <h2>Built with</h2>
            <dl className={styles.mapping}>
              {TECHNOLOGY.map(({ area, tools }) => <div key={area}><dt>{area}</dt><dd>{tools.join(", ")}</dd></div>)}
            </dl>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <h2>Every game is different<span>.</span></h2>
        <div className={styles.footerActions}>
          <Link href="/" className={styles.play}><Flag size={20} fill="currentColor" /> Play Oscillation <ArrowRight size={20} /></Link>
          <RepositoryLink />
        </div>
        <p><span>Figures from {STATS_DATE}</span><span>In memory of Kerry Barrett</span></p>
      </footer>
    </div>
  )
}

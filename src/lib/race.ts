import { type GameCard, type ObstructionColor, type ObstructionToken } from "@/lib/card-decks"
import { type PoiCategory, POI_CATEGORIES } from "@/lib/poi-categories"
import { pluraliseWithCount } from "@/lib/utils"
import { latLngToGridKey } from "@/lib/road-data"

export interface RoadNode {
  key: string
  links: number[]
  exit: string | null
}

export interface TransitLine {
  nodes: RoadNode[]
  stops: Record<number, string>
}

export interface RaceBoard {
  nodes: RoadNode[]
  start: number
  finish: number
  perimeter: string[]
  crossings: Record<ObstructionColor, string[]>
  railway: TransitLine
  motorway: TransitLine
}

export interface Post {
  category: PoiCategory
  osmId: number
  lat: number
  lng: number
  name: string | null
}

export interface Drive {
  player: string
  car: string
  start: string
  path: string[]
  roll?: number[]
  previousSquares?: number
  revision?: number
}

export function squareLabel(key: string) {
  const [east, north] = key.split("-").map(n => Number(n) / 1000)
  return east + "E " + north + "N"
}

export function driveSummary(drive: Drive, wholeTurn = true) {
  const destination = squareLabel(drive.path[drive.path.length - 1])
  if (drive.previousSquares && !wholeTurn) {
    return drive.player + " continued inland for " + pluraliseWithCount(drive.path.length, "square") + " to " + destination + "."
  }
  const count = (drive.previousSquares ?? 0) + drive.path.length
  const via = drive.previousSquares ? " via the edge" : ""
  const roll = drive.roll?.length ? " rolled " + drive.roll.join(" + ") + " and" : ""
  return drive.player + roll + " drove " + pluraliseWithCount(count, "square") + via + " to " + destination + "."
}

export interface RuleOptions {
  leapfrog: boolean
  travel: boolean
  chance: boolean
}

export interface RouteHint {
  won: boolean
  exit: boolean
  collected: PoiCategory[]
  target: PoiCategory | null
  distance: number | null
  tied: boolean
}

export interface RaceView {
  routeHint?: RouteHint | null
  recap?: { player: string; message: string } | null
  revision: number
  start: string
  finish: string
  drive: Drive | null
  recentDrives?: Drive[]
  remaining: number
  bonus: number[]
  routes: string[][]
  blocks: ObstructionToken[]
  rides: string[]
  drawn: GameCard | null
  opening: string
}

export function postId(p: Post) {
  return p.category + ":" + p.osmId
}

export function postKey(p: Pick<Post, "lat" | "lng">) {
  return latLngToGridKey(p.lat, p.lng)
}

export function distances(nodes: RoadNode[], from: number[], blocked = new Set<string>()) {
  const queue = [...from]
  const result = new Map(from.map(n => [n, 0]))
  for (const index of queue) {
    for (const next of nodes[index].links) {
      if (result.has(next) || blocked.has(nodes[next].key)) continue
      queue.push(next)
      result.set(next, result.get(index)! + 1)
    }
  }
  return result
}

export function inlandDistances(nodes: RoadNode[], from: number[], blocked = new Set<string>()) {
  return distances(nodes.map(node => node.exit ? { ...node, links: [] } : node), from, blocked)
}

export function rankedRoutes(board: RaceBoard, origin: number, steps: number, posts: Post[], held: string[], occupied: Set<string>, blocked: Set<string>, noReturn: string | null, stock: Record<string, number> | null = null) {
  const { nodes, finish } = board
  const targets = new Map(posts.map(p => [postKey(p), postId(p)]))
  const passingOnly = new Set([...targets.keys(), nodes[board.start].key, ...occupied])
  const missing = new Set(posts.map(postId).filter(id => !held.includes(id)))
  const toFinish = distances(nodes, [finish], blocked)
  const toPost = [...missing].map(id => {
    const locations = nodes.flatMap((node, i) => targets.get(node.key) === id ? [i] : [])
    return { id, distance: distances(nodes, locations, blocked) }
  })
  const found = new Map<string, { route: number[]; score: number; hint: Omit<RouteHint, "tied"> }>()
  const queue = [{ index: origin, path: [] as number[], collected: new Set<string>(), returning: false }]
  const seen = new Set<string>()
  for (const { index, path, collected, returning } of queue) {
    const key = nodes[index].key
    const previous = path.length > 1 ? path[path.length - 2] : origin
    const won = index === finish && !passingOnly.has(key) && collected.size === missing.size && posts.length === POI_CATEGORIES.length
    const exit = path.length > 0 && !!nodes[index].exit
    const full = path.length === steps
    const onward = nodes[index].links.filter(n => !blocked.has(nodes[n].key) && nodes[n].key !== noReturn)
    const unvisited = onward.filter(n => {
      const next = nodes[n].key
      if (n === previous && nodes[index].links.length > 1) return false
      return next === nodes[board.start].key || targets.has(next) || returning || nodes[index].links.length === 1 || ![origin, ...path].some(k => nodes[k].key === next)
    })
    const cornered = path.length > 0 && !unvisited.length && passingOnly.has(key)
    const options = cornered ? onward : unvisited
    const forcedStop = !options.length || (path.length + 1 === steps && options.every(n => passingOnly.has(nodes[n].key)))
    if (path.length && !passingOnly.has(key) && (full || won || exit || forcedStop)) {
      const remaining = toPost.filter(post => !collected.has(post.id))
      const nearest = remaining.filter(p => !stock || stock[p.id] > 0).sort((a, b) => (a.distance.get(index) ?? Infinity) - (b.distance.get(index) ?? Infinity))[0]
      const distance = remaining.length ? nearest?.distance.get(index) ?? null : toFinish.get(index) ?? null
      const score = won ? -100000 : -1000 * collected.size + (distance ?? 200) + (exit ? 25 : 0)
      const signature = index + "/" + [...collected].join(",")
      const existing = found.get(signature)
      if (!existing || existing.route.length < path.length) {
        const hint = {
          won, exit, distance,
          collected: posts.filter(p => collected.has(postId(p))).map(p => p.category),
          target: posts.find(p => postId(p) === nearest?.id)?.category ?? null,
        }
        found.set(signature, { route: path, score, hint })
      }
    }
    if (full || won || exit) continue
    for (const next of options) {
      const tokens = new Set(collected)
      const id = targets.get(nodes[next].key)
      if (id && missing.has(id) && (!stock || stock[id] > 0)) tokens.add(id)
      const signature = [index, next, path.length, ...tokens].join("/")
      if (seen.has(signature)) continue
      seen.add(signature)
      queue.push({ index: next, path: [...path, next], collected: tokens, returning: cornered || nodes[index].links.length === 1 && path.length > 0 || returning && nodes[index].links.length === 2 })
    }
  }
  const choices = [...found.values()].sort((a, b) => a.score - b.score)
  const hint = choices.length > 1 ? { ...choices[0].hint, tied: choices[0].score === choices[1].score } : null
  return { paths: choices.map(r => r.route), hint }
}

export function legalRoutes(...args: Parameters<typeof rankedRoutes>) {
  return rankedRoutes(...args).paths
}

export interface Racer {
  id: string
  name: string
  node: number
  stack: string[]
  missed: number
  redeem: string[]
  noReturn: string | null
  station: string | null
}

export function takeTokens(player: Racer, rival: Racer, stock: Record<string, number>) {
  const redeem = player.redeem.includes(rival.id)
  if (!rival.stack.length) {
    rival.missed++
    return 0
  }
  const taken = rival.stack.splice(redeem ? -2 : -1).reverse()
  if (!redeem) rival.redeem.push(player.id)
  for (const token of taken) addToken(player, token, stock)
  return taken.length
}

export function addToken(player: Racer, token: string, stock: Record<string, number>) {
  player.stack.push(token)
  if (player.stack.length < POI_CATEGORIES.length) return
  const extra = player.stack.findIndex((id, i) => player.stack.indexOf(id) !== i)
  if (extra >= 0) stock[player.stack.splice(extra, 1)[0]]++
}

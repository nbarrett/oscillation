import { type GameCard, type ObstructionColor, type ObstructionToken } from "@/lib/card-decks"
import { type PoiCategory, POI_CATEGORIES } from "@/lib/poi-categories"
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
}

export interface RuleOptions {
  leapfrog: boolean
  travel: boolean
  chance: boolean
}

export interface RaceView {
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

export function legalRoutes(board: RaceBoard, origin: number, steps: number, posts: Post[], held: string[], occupied: Set<string>, blocked: Set<string>, noReturn: string | null) {
  const { nodes, finish } = board
  const targets = new Map(posts.map(p => [postKey(p), postId(p)]))
  const passingOnly = new Set([...targets.keys(), nodes[board.start].key, ...occupied])
  const missing = new Set(posts.map(postId).filter(id => !held.includes(id)))
  const toFinish = distances(nodes, [finish], blocked)
  const toPost = [...missing].map(id => {
    const locations = nodes.flatMap((node, i) => targets.get(node.key) === id ? [i] : [])
    return { id, distance: distances(nodes, locations, blocked) }
  })
  const found = new Map<string, { route: number[]; score: number }>()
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
      const distance = remaining.length ? Math.min(...remaining.map(post => post.distance.get(index) ?? 200)) : toFinish.get(index) ?? 200
      const score = won ? -100000 : -1000 * collected.size + distance + (exit ? 25 : 0)
      const signature = index + "/" + [...collected].join(",")
      const existing = found.get(signature)
      if (!existing || existing.route.length < path.length) found.set(signature, { route: path, score })
    }
    if (full || won || exit) continue
    for (const next of options) {
      const tokens = new Set(collected)
      const id = targets.get(nodes[next].key)
      if (id && missing.has(id)) tokens.add(id)
      const signature = [index, next, path.length, ...tokens].join("/")
      if (seen.has(signature)) continue
      seen.add(signature)
      queue.push({ index: next, path: [...path, next], collected: tokens, returning: cornered || nodes[index].links.length === 1 && path.length > 0 || returning && nodes[index].links.length === 2 })
    }
  }
  return [...found.values()].sort((a, b) => a.score - b.score).map(r => r.route)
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

import { type GameCard, type ObstructionColor, type ObstructionToken } from "@/lib/card-decks"
import { type PoiCategory, CATEGORY_TO_COLOUR, POI_CATEGORIES, POST_NAMES } from "@/lib/poi-categories"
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
  viaEdge?: boolean
  collected?: PoiCategory[]
  revision?: number
}

export function tokenAt(category: PoiCategory) {
  return "the " + CATEGORY_TO_COLOUR[category] + " token at the " + POST_NAMES[category].toLowerCase()
}

export function driveSummary(drive: Drive) {
  const rolled = (drive.roll ?? []).reduce((sum, value) => sum + value, 0)
  const squares = (drive.previousSquares ?? 0) + drive.path.length
  const story = drive.viaEdge ? " and reached the edge of the board. An edge card moved them to another road."
    : squares < rolled ? " and stopped after " + pluraliseWithCount(squares, "square") + "."
    : " and drove " + pluraliseWithCount(squares, "square") + "."
  const tokens = (drive.collected ?? []).map(tokenAt)
  const haul = tokens.length ? " They picked up " + new Intl.ListFormat("en-GB").format(tokens) + "!" : ""
  return drive.player + " rolled " + rolled + story + haul
}

export function legSummary(drive: Drive) {
  return drive.player + (drive.previousSquares ? " carried on from the edge for " : " drove ") + pluraliseWithCount(drive.path.length, "square") + "."
}

export function whereabouts({ nodes, start, finish }: RaceBoard, node: number, posts: Post[]) {
  if (node === finish) return " They’re now at the finish."
  if (node === start) return " They’re now back at the start."
  const away = distances(nodes, [node])
  const landmarks = [
    ...posts.map(post => ({ name: POST_NAMES[post.category].toLowerCase(), key: postKey(post) })),
    { name: "finish", key: nodes[finish].key },
    { name: "start", key: nodes[start].key },
  ].map(({ name, key }) => ({ name, distance: Math.min(...[...away].filter(([i]) => nodes[i].key === key).map(([, distance]) => distance)) }))
  const nearest = landmarks.sort((a, b) => a.distance - b.distance)[0]
  if (!Number.isFinite(nearest.distance)) return ""
  if (!nearest.distance) return " They’re now right by the " + nearest.name + "."
  return " They’re now " + pluraliseWithCount(nearest.distance, "square") + " from the " + nearest.name + "."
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
  exits?: boolean[]
  blocks: ObstructionToken[]
  rides: string[]
  drawn: GameCard | null
  opening: string
}

export function shortRouteReason({ routes, exits, remaining }: Pick<RaceView, "routes" | "exits" | "remaining">, index: number) {
  const route = routes[index]
  if (!route) return null
  const left = remaining - route.length
  if (exits?.[index]) {
    const next = left > 0 ? "You’ll then drive your last " + pluraliseWithCount(left, "square") + " from there." : "Your turn ends there."
    return "This route reaches the edge of the board after " + pluraliseWithCount(route.length, "square") + ". You can’t do a U-turn, so your only option is to draw an edge card, which moves you to another road on the edge. " + next
  }
  if (left <= 0) return null
  return "This route stops after " + route.length + " of your " + remaining + " squares. You can’t go through a roadblock, or stop on another car, the start or a staging post."
}

export function turnChoices({ blocks, rides, routes }: Pick<RaceView, "blocks" | "rides" | "routes">): string[][] {
  if (blocks.length) return blocks.map(block => [block.gridKey, block.color])
  if (rides.length) return rides.map(ride => [ride])
  return routes
}

export function watchedChoice(race: Pick<RaceView, "blocks" | "rides" | "routes">, shared: string[] | null) {
  if (!shared) return 0
  const key = shared.join("/")
  return Math.max(0, turnChoices(race).findIndex(choice => choice.join("/") === key))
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
  const queue = [{ index: origin, path: [] as number[], collected: new Set<string>() }]
  const seen = new Set<string>()
  for (const { index, path, collected } of queue) {
    const key = nodes[index].key
    const previous = path.length > 1 ? path[path.length - 2] : origin
    const won = index === finish && !passingOnly.has(key) && collected.size === missing.size && posts.length === POI_CATEGORIES.length
    const exit = path.length > 0 && !!nodes[index].exit
    const full = path.length === steps
    const onward = nodes[index].links.filter(n => !blocked.has(nodes[n].key) && nodes[n].key !== noReturn)
    const ahead = onward.filter(n => n !== previous || nodes[index].links.length === 1)
    const cornered = path.length > 0 && !ahead.length && passingOnly.has(key)
    const options = cornered ? onward : ahead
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
      queue.push({ index: next, path: [...path, next], collected: tokens })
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

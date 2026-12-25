import { TRPCError } from "@trpc/server"
import { z } from "zod"
import { type GamePlayer, type GameSession, type Prisma } from "@prisma/client"
import { type DeckType, type GameCard, type MotorwayCard, type ObstructionToken, cardById, CHANCE_DECK, EDGE_DECK, MOTORWAY_DECK, OBSTRUCTION_TYPES, shuffleDeck, shortcutTokenKey } from "@/lib/card-decks"
import { ordinalToNumber } from "@/lib/card-resolution"
import { doublesObstructionMode } from "@/lib/turn-resolution"
import { gridKeyToLatLng } from "@/lib/road-data"
import { type RaceBoard, type RaceView, type Racer, type Post, type RuleOptions, type TransitLine, type Drive, postKey, postId, driveSummary, legSummary, whereabouts, rankedRoutes, takeTokens, addToken, distances, inlandDistances } from "@/lib/race"
import { CATEGORY_TO_COLOUR, POI_CATEGORIES, POST_NAMES } from "@/lib/poi-categories"
import { type ActivityEntry } from "@/stores/game-store"

const packs = { edge: EDGE_DECK, motorway: MOTORWAY_DECK, chance: CHANCE_DECK }
const roll = () => Math.floor(Math.random() * 6) + 1
const total = (dice: number[]) => dice.reduce((sum, die) => sum + die, 0)
const freshDeck = (type: DeckType) => shuffleDeck(packs[type].map(card => card.id))

export const turnAction = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("roll") }),
  z.object({ kind: z.literal("block"), index: z.number().int().min(-1) }),
  z.object({ kind: z.literal("move"), index: z.number().int().nonnegative() }),
  z.object({ kind: z.literal("ride"), index: z.number().int().nonnegative() }),
])

export type TurnAction = z.infer<typeof turnAction>
type Session = GameSession & { players: GamePlayer[] }

export interface Race {
  board: RaceBoard
  options: RuleOptions
  view: RaceView
  racers: Record<string, Racer>
  decks: Record<DeckType, string[]>
  drawHistory: { cardId: string; playerName: string; drawnAt: string }[]
  paths: number[][]
  destinations: number[]
  touched: string[]
  edge: string | null
  collected: boolean
}

export function setupRace(board: RaceBoard, options: RuleOptions, names: string[]) {
  const rolls = names.map(() => roll() + roll())
  let contenders = names.map((_, i) => i)
  while (contenders.length > 1) {
    const best = Math.max(...contenders.map(i => rolls[i]))
    contenders = contenders.filter(i => rolls[i] === best)
    if (contenders.length > 1) contenders.forEach(i => { rolls[i] = roll() + roll() })
  }
  const first = contenders[0]
  const opening = names.map((name, i) => name + " rolled " + rolls[i]).join(", ") + ". " + names[first] + " places first."
  const race: Race = {
    board, options, racers: {}, decks: { edge: freshDeck("edge"), motorway: freshDeck("motorway"), chance: freshDeck("chance") },
    drawHistory: [], paths: [], destinations: [], touched: [], edge: null, collected: false,
    view: {
      revision: 0, start: board.nodes[board.start].key, finish: board.nodes[board.finish].key,
      drive: null, recentDrives: [], remaining: 0, bonus: [], routes: [], blocks: [], rides: [], drawn: null, opening,
    },
  }
  return { first, race }
}

function drawMatching(race: Race, type: DeckType, name: string, matches: (card: GameCard) => boolean) {
  const deck = race.decks[type]
  for (let i = 0; i < packs[type].length; i++) {
    if (!deck.length) deck.push(...freshDeck(type))
    const card = cardById(deck.shift()!)!
    if (!matches(card)) continue
    race.drawHistory.push({ cardId: card.id, playerName: name, drawnAt: new Date().toISOString() })
    return card
  }
  return null
}

export function transitTargets(line: TransitLine, key: string, card: MotorwayCard) {
  const target = ordinalToNumber(card.ordinal)
  const result = new Set<number>()
  const queue = line.nodes.flatMap((n, i) => line.stops[i] === key ? [{ index: i, previous: -1, count: 0 }] : [])
  const seen = new Set<string>()
  for (const { index, previous, count } of queue) {
    const here = line.nodes[index]
    const nextCount = count + Number(previous >= 0 && !!(line.stops[index] || here.exit))
    if (nextCount === target) {
      result.add(index)
      continue
    }
    for (const next of here.links) {
      if (here.exit && previous >= 0 ? next !== previous : next === previous) continue
      if (previous < 0) {
        const [x, y] = here.key.split("-").map(Number)
        const [nx, ny] = line.nodes[next].key.split("-").map(Number)
        const direction = nx > x ? "E" : nx < x ? "W" : ny > y ? "N" : "S"
        if (!card.compass.includes(direction)) continue
      }
      const signature = [index, next, nextCount].join("/")
      if (seen.has(signature)) continue
      seen.add(signature)
      queue.push({ index: next, previous: index, count: nextCount })
    }
  }
  return [...result].map(i => line.nodes[i])
}

export function playTurn(session: Session, race: Race, action: TurnAction) {
  const { board, view, options, racers } = race
  const { nodes } = board
  const posts = session.selectedPois as unknown as Post[]
  const stock = session.tokenInventory as Record<string, number>
  const activity = session.activityLog as unknown as ActivityEntry[]
  const blocks = session.obstructions as unknown as ObstructionToken[]
  const active = session.players[session.currentTurn]
  const drivers = session.players.map(p => racers[p.id] ??= {
    id: p.id, name: p.name, node: board.start, stack: [], missed: p.missedTurns, redeem: [], noReturn: null, station: null,
  })
  const driver = drivers[session.currentTurn]
  const occupied = new Set(drivers.filter(p => p !== driver).map(p => p.station ?? nodes[p.node].key))
  const blocked = new Set(blocks.map(b => b.gridKey))
  const reserved = new Set([...occupied, ...posts.map(postKey), view.start])
  const messages: string[] = []
  const cards: GameCard[] = []
  const collected: Post[] = []
  const from = nodes[driver.node].key
  let dice = session.dice1 && session.dice2 ? [session.dice1, session.dice2] : []
  let turn = session.currentTurn
  let winner = false
  let drive: Drive | null = null
  const previousRoll = [...dice, ...view.bonus]
  let report: string | null = null

  function reject(): never {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That action is no longer available. Choose a highlighted move." })
  }

  function note(message: string, post: Post | null = null) {
    messages.push(message)
    activity.push({
      type: post ? "token_collected" : "turn",
      playerName: active.name, tokenColour: post ? CATEGORY_TO_COLOUR[post.category] : null,
      poiCategory: post?.category ?? null, poiName: post?.name ?? null,
      timestamp: new Date().toISOString(), message,
    })
  }

  function prepareRoutes() {
    const choices = rankedRoutes(board, driver.node, view.remaining, posts, driver.stack, occupied, blocked, driver.noReturn, stock)
    race.paths = choices.paths
    view.routeHint = choices.hint
    view.routes = race.paths.map(path => path.map(i => nodes[i].key))
    view.exits = race.paths.map(path => !!nodes[path[path.length - 1]].exit)
  }

  function finish() {
    const complete = posts.length === POI_CATEGORIES.length && posts.every(p => driver.stack.includes(postId(p)))
    winner = complete && !driver.station && driver.node === board.finish
    let again = false
    if (!winner && options.chance && race.collected) {
      const card = drawMatching(race, "chance", driver.name, () => true)
      if (card?.deck === "chance") {
        cards.push(card)
        const effect = card.effect
        note(driver.name + " drew " + card.title + ". " + card.body)
        if (effect.type === "miss_turn") driver.missed += effect.turns
        if (effect.type === "extra_throw") again = true
        if (effect.type === "return_to_start") {
          driver.node = board.start
          driver.station = null
        }
        if (effect.type === "shortcut_token") {
          for (const player of session.players) {
            const tokens = player.tokens as Record<string, number>
            const key = shortcutTokenKey(effect.color)
            if (player === active) tokens[key] = 1
            else delete tokens[key]
          }
        }
      }
    }
    driver.noReturn = race.edge
    driver.redeem = []
    race.edge = null
    race.collected = false
    race.touched = []
    race.paths = []
    race.destinations = []
    Object.assign(view, { remaining: 0, bonus: [], routes: [], rides: [], blocks: [], drawn: null })
    dice = []
    if (!winner && !again) turn = (turn + 1) % drivers.length
  }

  function edge(key: string) {
    let destination = -1
    const perimeter = board.perimeter
    const card = drawMatching(race, "edge", driver.name, card => {
      if (card.deck !== "edge") return false
      const start = perimeter.indexOf(key)
      if (start < 0) return false
      let left = ordinalToNumber(card.ordinal)
      for (let i = 1; i < perimeter.length; i++) {
        const at = (start + (card.direction === "clockwise" ? i : -i) + perimeter.length) % perimeter.length
        const k = perimeter[at]
        const n = nodes.findIndex(node => node.key === k && node.exit?.includes(card.roadType) && node.links.length)
        if (n < 0 || reserved.has(k) || blocked.has(k)) continue
        if (--left === 0) {
          destination = n
          return true
        }
      }
      return false
    })
    if (!card || destination < 0) return finish()
    cards.push(card)
    driver.node = destination
    race.edge = nodes[destination].key
    note(driver.name + " drew “" + card.title + "”.")
    if (!view.remaining) return finish()
    prepareRoutes()
  }

  function travel() {
    const key = nodes[driver.node].key
    if (!options.travel) return finish()
    const rail = Object.values(board.railway.stops).includes(key)
    const road = Object.values(board.motorway.stops).includes(key)
    if (!rail && !road) return finish()
    const card = drawMatching(race, "motorway", driver.name, card => {
      if (card.deck !== "motorway") return false
      const train = card.infrastructure === "railway station"
      if (train ? !rail : !road) return false
      const line = train ? board.railway : board.motorway
      const targets = transitTargets(line, key, card)
      race.destinations = []
      view.rides = []
      for (const target of targets) {
        if (reserved.has(target.key) || blocked.has(target.key)) continue
        const [x, y] = target.key.split("-").map(Number)
        let nearest = -1
        let cost = Infinity
        nodes.forEach((node, i) => {
          if (!node.links.length || reserved.has(node.key) || blocked.has(node.key)) return
          const [u, v] = node.key.split("-").map(Number)
          const d = Math.hypot(u - x, v - y)
          if (d < cost) { nearest = i; cost = d }
        })
        if (nearest < 0 || view.rides.includes(target.key)) continue
        view.rides.push(target.key)
        race.destinations.push(nearest)
      }
      return !!view.rides.length
    })
    if (!card) return finish()
    view.drawn = card
    note(driver.name + " drew “" + card.title + "”.")
  }

  if (action.kind === "roll") {
    if (dice.length) reject()
    if (driver.missed) {
      driver.missed--
      report = driver.name + " missed a turn."
      note(report)
      finish()
    } else {
      driver.station = null
      dice = [roll(), roll()]
      view.remaining = total(dice)
      const mode = doublesObstructionMode(dice[0], dice[1])
      if (mode === "remove") view.blocks = [...blocks]
      if (mode === "place") {
        const protectedKeys = new Set([...reserved, from, view.finish, ...blocked])
        view.blocks = OBSTRUCTION_TYPES.flatMap(({ color }) => {
          if (blocks.some(b => b.placedByPlayerId === driver.id && b.color === color)) return []
          return board.crossings[color].filter(k => {
            if (protectedKeys.has(k)) return false
            const closed = new Set([...blocked, k])
            const accessible = distances(nodes, [board.start], closed)
            const inland = inlandDistances(nodes, [board.start], closed)
            const keys = new Set([...inland.keys()].map(i => nodes[i].key))
            return inland.has(board.finish) && drivers.every(p => accessible.has(p.node)) && posts.every(p => keys.has(postKey(p)))
          }).map(gridKey => ({ gridKey, color, placedByPlayerId: driver.id }))
        })
      }
      if (mode && !view.blocks.length) {
        view.bonus = [roll(), roll()]
        view.remaining += total(view.bonus)
        note(driver.name + " had no legal roadblock action and added a second roll.")
      }
      if (!view.blocks.length) prepareRoutes()
    }
  } else if (!dice.length) {
    reject()
  } else if (action.kind === "block") {
    if (!view.blocks.length) reject()
    if (action.index !== -1) {
      const token = view.blocks[action.index]
      if (!token) reject()
      if (blocked.has(token.gridKey)) {
        blocks.splice(blocks.findIndex(b => b.gridKey === token.gridKey), 1)
        blocked.delete(token.gridKey)
      } else {
        blocks.push(token)
        blocked.add(token.gridKey)
      }
      note(driver.name + (blocked.has(token.gridKey) ? " placed a " : " removed a ") + token.color + " roadblock.")
    }
    view.blocks = []
    prepareRoutes()
  } else if (action.kind === "ride") {
    const key = view.rides[action.index]
    if (!key) reject()
    const transport = view.drawn?.deck === "motorway" && view.drawn.infrastructure === "railway station" ? "train" : "motorway"
    driver.node = race.destinations[action.index]
    view.drawn = null
    view.rides = []
    race.destinations = []
    if (board.perimeter.includes(key)) edge(key)
    else {
      driver.station = nodes[driver.node].key === key ? null : key
      finish()
    }
    report = driver.name + " rolled " + total(previousRoll) + (transport === "train" ? " and hopped on a train!" : " and took a free drive along the motorway!") + whereabouts(board, driver.node, posts)
    note(report)
  } else {
    if (view.blocks.length || view.rides.length) reject()
    const path = race.paths[action.index]
    if (!path && (race.paths.length || action.index)) reject()
    if (!path) {
      report = driver.name + " rolled " + total(previousRoll) + " but had nowhere to go."
      note(report)
      finish()
    } else {
      drive = { player: driver.name, car: active.iconType, start: from, revision: view.revision + 1, roll: previousRoll, path: path.map(n => nodes[n].key) }
      const continued = !!race.edge
      if (continued) drive.previousSquares = total(previousRoll) - view.remaining
      const previousDrives = view.recentDrives ?? (view.drive ? [view.drive] : [])
      view.recentDrives = [drive, ...previousDrives.filter(previous => previous.player !== driver.name)]
      view.drive = drive
      activity.push({
        type: "drive", playerName: active.name, tokenColour: null, poiName: null, poiCategory: null,
        timestamp: new Date().toISOString(), message: legSummary(drive),
      })
      for (const node of path) {
        const key = nodes[node].key
        const post = posts.find(p => postKey(p) === key)
        if (post && !driver.stack.includes(postId(post)) && stock[postId(post)] > 0) {
          stock[postId(post)]--
          addToken(driver, postId(post), stock)
          race.collected = true
          collected.push(post)
          note(driver.name + " collected " + CATEGORY_TO_COLOUR[post.category] + " at " + (post.name ?? POST_NAMES[post.category]) + ".", post)
        }
        if (options.leapfrog && key !== view.start) {
          for (const rival of drivers) {
            if (rival === driver || (rival.station ?? nodes[rival.node].key) !== key || race.touched.includes(rival.id)) continue
            race.touched.push(rival.id)
            const count = takeTokens(driver, rival, stock)
            note(driver.name + " passed " + rival.name + (count ? " and took " + count + " token(s)." : ", who misses a throw."))
          }
        }
      }
      const earlier = continued ? previousDrives.find(previous => previous.player === driver.name)?.collected ?? [] : []
      drive.collected = [...earlier, ...collected.map(post => post.category)]
      drive.viaEdge = continued
      driver.node = path[path.length - 1]
      view.remaining -= path.length
      race.paths = []
      view.routes = []
      view.routeHint = null
      if (nodes[driver.node].exit) edge(nodes[driver.node].key)
      else if (driver.node === board.finish && posts.every(p => driver.stack.includes(postId(p)))) finish()
      else travel()
      if (cards.some(card => card.deck === "edge")) drive.viaEdge = true
      const chance = cards.find(card => card.deck === "chance")
      report = driveSummary(drive)
        + (chance ? " Then they drew a chance card: “" + chance.title + "”." : "")
        + (winner ? " That’s all five tokens and the finish. They’ve won!" : whereabouts(board, driver.node, posts))
    }
  }
  view.recap = report && !dice.length ? { player: driver.name, message: report } : null
  view.revision++
  const players = drivers.map((p, i) => {
    const [positionLat, positionLng] = gridKeyToLatLng(p.station ?? nodes[p.node].key)
    const tokens = session.players[i].tokens as Record<string, number>
    for (const category of POI_CATEGORIES) tokens[CATEGORY_TO_COLOUR[category]] = p.stack.filter(id => id.startsWith(category + ":")).length
    return { id: p.id, data: { positionLat, positionLng, tokens, visitedPois: p.stack, missedTurns: p.missed, hasReturnedToStart: winner && p === driver } }
  })
  const data: Prisma.GameSessionUpdateInput = {
    currentTurn: turn, phase: winner ? "ended" : "playing",
    dice1: dice[0] ?? null, dice2: dice[1] ?? null, tokenInventory: stock,
    obstructions: JSON.parse(JSON.stringify(blocks)), activityLog: JSON.parse(JSON.stringify(activity.slice(-50))),
    deckState: JSON.parse(JSON.stringify(race)),
    ...(drive ? { lastMovePath: drive.path, lastMovePlayer: active.name } : {}),
  }
  return { data, players, result: { messages, cards, collected, winner } }
}

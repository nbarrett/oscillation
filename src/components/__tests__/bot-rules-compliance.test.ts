import { afterEach, describe, expect, it, vi } from "vitest"
import { MOTORWAY_DECK, type ObstructionToken } from "@/lib/card-decks"
import { POI_CATEGORIES, classifyChurch } from "@/lib/poi-categories"
import { gridKeyToLatLng } from "@/lib/road-data"
import { addToken, inlandDistances, legalRoutes, rankedRoutes, postId, shortRouteReason, takeTokens, type RaceBoard, type Racer } from "@/lib/race"
import { playTurn, setupRace, transitTargets, turnAction } from "@/server/game-turn"

const key = (n: number) => (510000 + n * 1000) + "-230000"
const posts = POI_CATEGORIES.map((category, osmId) => {
  const [lat, lng] = gridKeyToLatLng(key(2 + osmId))
  return { category, osmId, lat, lng, name: null }
})

function board(): RaceBoard {
  const nodes = Array.from({ length: 13 }, (_, i) => ({
    key: key(i), exit: null, links: [i - 1, i + 1].filter(n => n >= 0 && n < 13),
  }))
  return {
    nodes, start: 0, finish: 7, perimeter: [key(8), key(10), key(11)],
    crossings: { blue: [key(9)], yellow: [key(3)], green: [] },
    railway: { nodes: [], stops: {} }, motorway: { nodes: [], stops: {} },
  }
}

function racer(id: string, stack: string[] = []): Racer {
  return { id, name: id, stack, node: 0, missed: 0, redeem: [], noReturn: null, station: null }
}

function fixture(name = "Riley") {
  const { race } = setupRace(board(), { chance: false, travel: true, leapfrog: false }, [name])
  const players = [racer(name), racer("Alex")]
  race.racers = Object.fromEntries(players.map(p => [p.id, p]))
  const stock = Object.fromEntries(posts.map(p => [postId(p), 2]))
  const obstructions: ObstructionToken[] = []
  const session = {
    selectedPois: posts, tokenInventory: stock, currentTurn: 0, activityLog: [], obstructions,
    dice1: null, dice2: null,
    players: players.map(p => ({ id: p.id, name: p.name, tokens: {}, missedTurns: 0, iconType: "FERRARI_RED" })),
  } as unknown as Parameters<typeof playTurn>[0]
  function move(path: number[]) {
    session.dice1 = 3
    session.dice2 = 4
    race.paths = [path]
    race.view.remaining = 7
    return playTurn(session, race, { kind: "move", index: 0 })
  }
  return { race, session, stock, obstructions, player: players[0], rival: players[1], move }
}

afterEach(() => vi.restoreAllMocks())

describe("co-driver route advice", () => {
  it("ranks a token ahead of an empty route and explains which one", () => {
    const { paths, hint } = rankedRoutes(board(), 4, 3, [posts[0]], [], new Set(), new Set(), null)
    expect(paths[0]).toEqual([3, 2, 1])
    expect(hint?.collected).toEqual(["tower"])
    expect(hint?.target).toBeNull()
  })

  it("does not promise a depleted token or offer advice on a forced move", () => {
    const empty = rankedRoutes(board(), 4, 3, [posts[0]], [], new Set(), new Set(), null, { [postId(posts[0])]: 0 })
    expect(empty.hint?.collected).toEqual([])
    expect(empty.hint?.distance).toBeNull()
    expect(rankedRoutes(board(), 0, 1, posts, [], new Set(), new Set(), null).hint).toBeNull()
  })

  it("prefers the finish for a complete collection", () => {
    const { hint, paths } = rankedRoutes(board(), 8, 1, posts, posts.map(postId), new Set(), new Set(), null)
    expect(paths[0]).toEqual([7])
    expect(hint?.won).toBe(true)
  })
})

describe.each(["Riley", "Bot Alice"])("shared turn rules for %s", name => {
  it("requires a roll and rejects a client-supplied path index", () => {
    const { session, race } = fixture(name)
    expect(() => playTurn(session, race, { kind: "move", index: 0 })).toThrow()
    session.dice1 = 2
    session.dice2 = 4
    expect(() => playTurn(session, race, { kind: "roll" })).toThrow()
    expect(() => playTurn(session, race, { kind: "move", index: 8 })).toThrow()
  })

  it("awards all five different tokens before testing the finish and records the drive", () => {
    const { move, stock, race } = fixture(name)
    const result = move([1, 2, 3, 4, 5, 6, 7])
    expect(result.result.winner).toBe(true)
    expect(result.players[0].data.visitedPois).toEqual(posts.map(postId))
    expect(Object.values(stock)).toEqual([1, 1, 1, 1, 1])
    expect(result.data.phase).toBe("ended")
    expect(race.view.recap?.message).toBe(name + " rolled 7 and drove 7 squares. They picked up the pink token at the church tower, the black token at the church spire, the yellow token at the phone box, the green token at the school and the blue token at the pub! That’s all five tokens and the finish. They’ve won!")
    expect(race.view.drive).toMatchObject({ start: key(0), player: name, car: "FERRARI_RED", roll: [3, 4], revision: 1, path: [1, 2, 3, 4, 5, 6, 7].map(key) })
  })

  it("does not collect adjacent posts, duplicates or depleted tokens", () => {
    const { move, player, stock } = fixture(name)
    player.stack = [postId(posts[0])]
    stock[postId(posts[1])] = 0
    const { result } = move([1, 2, 3])
    expect(result.collected).toEqual([])
    expect(result.winner).toBe(false)
    expect(stock[postId(posts[0])]).toBe(2)
  })

  it("does not win at the finish with a missing colour", () => {
    const { move, stock } = fixture(name)
    stock[postId(posts[2])] = 0
    expect(move([1, 2, 3, 4, 5, 6, 7]).result.winner).toBe(false)
  })

  it("consumes one missed turn without rolling", () => {
    const { session, race, player } = fixture(name)
    player.missed = 2
    const { data } = playTurn(session, race, { kind: "roll" })
    expect([data.dice1, data.currentTurn, player.missed]).toEqual([null, 1, 1])
  })

  it.each([1, 2, 3, 4])("offers legal unused blocks on double %i", face => {
    const { session, race } = fixture(name)
    vi.spyOn(Math, "random").mockReturnValue((face - 0.5) / 6)
    playTurn(session, race, { kind: "roll" })
    expect(race.view.blocks).toEqual([{ color: "blue", gridKey: key(9), placedByPlayerId: name }])
    expect(race.view.routes).toEqual([])
  })

  it.each([5, 6])("offers an existing block for removal on double %i", face => {
    const { session, race, obstructions } = fixture(name)
    obstructions.push({ color: "yellow", gridKey: key(9), placedByPlayerId: "Alex" })
    vi.spyOn(Math, "random").mockReturnValue((face - 0.5) / 6)
    playTurn(session, race, { kind: "roll" })
    expect(race.view.blocks).toEqual(obstructions)
    expect(race.view.bonus).toEqual([])
  })

  it("counts all four dice when removal is impossible", () => {
    const { session, race } = fixture(name)
    vi.spyOn(Math, "random").mockReturnValueOnce(0.99).mockReturnValueOnce(0.99).mockReturnValueOnce(0).mockReturnValueOnce(0.2)
    playTurn(session, race, { kind: "roll" })
    expect(race.view.bonus).toEqual([1, 2])
    expect(race.view.remaining).toBe(15)
  })

  it("relocates at the edge and spends the rest of the roll inland", () => {
    const { move, race, player } = fixture(name)
    race.board.nodes[8].exit = "A"
    race.board.nodes[10].exit = "B"
    race.decks.edge = ["edge-B-1st-clockwise"]
    player.node = 7
    const { result } = move([8])
    expect(result.cards[0]?.deck).toBe("edge")
    expect(player.node).toBe(10)
    expect(race.view.remaining).toBe(6)
    expect(race.view.routes.length).toBeGreaterThan(0)
  })

  it("reports both legs of an edge move as one roll", () => {
    const { move, session, race, player } = fixture(name)
    race.board.nodes[8].exit = "A"
    race.board.nodes[10].exit = "B"
    race.decks.edge = ["edge-B-1st-clockwise"]
    player.node = 7
    move([8])
    race.paths = [[11, 12]]
    const { data } = playTurn(session, race, { kind: "move", index: 0 })
    expect(race.view.recap?.message).toBe(name + " rolled 7 and reached the edge of the board. An edge card moved them to another road. They’re now 5 squares from the finish.")
    expect(data.activityLog).toContainEqual(expect.objectContaining({ message: name + " carried on from the edge for 2 squares." }))
  })

  it("draws a station card only when the drive ends at a station", () => {
    const { move, race, session } = fixture(name)
    race.board.railway = { nodes: board().nodes, stops: { 1: key(1), 9: key(9) } }
    race.decks.motorway = ["mw-E-1st-railway"]
    move([1])
    expect(race.view.rides).toEqual([key(9)])
    expect(race.view.drawn?.deck).toBe("motorway")
    expect(race.view.recap).toBeNull()
    playTurn(session, race, { kind: "ride", index: 0 })
    expect(race.view.recap?.message).toBe(name + " rolled 7 and hopped on a train! They’re now 2 squares from the finish.")
  })

  it.each([
    ["chance-engine-overheated", 1, 1, 3],
    ["chance-car-crash", 1, 0, 0],
    ["chance-by-pass", 0, 0, 3],
  ] as const)("resolves %s only for the collecting driver", (card, turn, missed, destination) => {
    const { move, race, player, rival } = fixture(name)
    race.options.chance = true
    race.decks.chance = [card]
    const { data, result } = move([1, 2, 3])
    expect(result.cards.map(c => c.id)).toEqual([card])
    if (card === "chance-car-crash") expect(race.view.recap?.message).toContain("“Car crash”. They’re now back at the start.")
    expect([data.currentTurn, player.missed, player.node, rival.missed]).toEqual([turn, missed, destination, 0])
  })

  it("does not take a rival’s token unless leapfrogging is enabled", () => {
    const { move, rival } = fixture(name)
    rival.stack = ["blue"]
    rival.node = 1
    move([1, 2, 3])
    expect(rival.stack).toEqual(["blue"])
  })
})

describe("grid, travel and inventory rules", () => {
  const route = (from: number, steps: number, occupied: string[] = [], blocked: string[] = [], back: string | null = null) =>
    legalRoutes(board(), from, steps, [], [], new Set(occupied), new Set(blocked), back)

  it("counts an occupied square when passing but never stops there", () => {
    expect(route(0, 3, [key(2)])).toEqual([[1, 2, 3]])
    expect(route(0, 2, [key(2)])).toEqual([[1]])
  })

  it("stops before an obstruction and respects the edge retracing restriction", () => {
    expect(route(0, 3, [], [key(2)])).toEqual([[1]])
    expect(route(0, 3, [], [], key(1))).toEqual([])
  })

  it("allows a reversal at the end of a cul-de-sac", () => {
    expect(route(10, 4)).toContainEqual([11, 12, 11, 10])
    expect(route(10, 2)).not.toContainEqual([11, 10])
  })

  it("collects a post on a hairpin that loops back through the square it came from", () => {
    const track = board()
    track.nodes[4].key = key(2)
    const [post] = posts.map(p => ({ ...p, lat: gridKeyToLatLng(key(3))[0], lng: gridKeyToLatLng(key(3))[1] }))
    const routes = legalRoutes(track, 1, 4, [post], [], new Set(), new Set(), null)
    expect(routes).toContainEqual([2, 3, 4, 5])
  })

  it("uses the full throw when a road clips the same square twice", () => {
    const track = board()
    track.nodes[4].key = key(2)
    expect(legalRoutes(track, 1, 7, [], [], new Set(), new Set(), null)).toContainEqual([2, 3, 4, 5, 6, 7, 8])
  })

  it("uses the full throw when a route loops back through a junction", () => {
    const track = board()
    const link = (a: number, b: number) => { track.nodes[a].links.push(b); track.nodes[b].links.push(a) }
    link(12, 9)
    const routes = legalRoutes(track, 8, 7, [], [], new Set(), new Set(), null)
    expect(routes).toContainEqual([9, 10, 11, 12, 9, 8, 7])
    expect(routes.every(path => path.length === 7)).toBe(true)
  })

  it("explains why a route stops short of the throw", () => {
    const race = { remaining: 7, routes: [["a", "b", "c"], ["a", "b", "c"], ["a", "b", "c", "d", "e", "f", "g"]], exits: [true, false, false] }
    expect(shortRouteReason(race, 0)).toContain("edge of the board after 3 squares")
    expect(shortRouteReason(race, 0)).toContain("last 4 squares")
    expect(shortRouteReason(race, 1)).toContain("3 of your 7 squares")
    expect(shortRouteReason(race, 2)).toBeNull()
  })

  it("does not count squares behind a board exit as reachable", () => {
    const { nodes } = board()
    nodes[4].exit = "A"
    expect([...inlandDistances(nodes, [0]).keys()]).toEqual([0, 1, 2, 3, 4])
  })

  it("counts a railway edge and reverses for the next station", () => {
    const line = { nodes: board().nodes, stops: { 1: key(1), 3: key(3) } }
    line.nodes[4].exit = "A"
    const card = MOTORWAY_DECK.find(c => c.id === "mw-E-3rd-railway")!
    expect(transitTargets(line, key(1), card)).toEqual([line.nodes[3]])
  })

  it("takes the top token and allows two to be reclaimed", () => {
    const first = racer("one", ["a", "b"])
    const second = racer("two", ["c", "d"])
    expect(takeTokens(first, second, {})).toBe(1)
    expect(first.stack).toEqual(["a", "b", "d"])
    expect(takeTokens(second, first, {})).toBe(2)
    expect(second.stack).toEqual(["c", "d", "b"])
  })

  it("returns the duplicate when a fifth token arrives from a post", () => {
    const stock = { a: 0 }
    const player = racer("one", ["a", "a", "b", "c"])
    addToken(player, "d", stock)
    expect(player.stack).toEqual(["a", "b", "c", "d"])
    expect(stock.a).toBe(1)
  })

  it("penalises a passed car with no tokens", () => {
    const rival = racer("two")
    takeTokens(racer("one"), rival, {})
    expect(rival.missed).toBe(1)
  })

  it("does not guess church architecture from element numbers", () => {
    expect(classifyChurch({}, 23)).toBeNull()
    expect(classifyChurch({}, 24)).toBeNull()
    expect(classifyChurch({ "tower:type": "steeple" }, 23)).toBe("spire")
  })

  it("rejects negative move and ride indices", () => {
    for (const kind of ["move", "ride"]) expect(turnAction.safeParse({ kind, index: -1 }).success).toBe(false)
  })
})

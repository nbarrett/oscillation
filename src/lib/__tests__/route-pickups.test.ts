import { describe, expect, it } from "vitest"
import { PHRASEBOOKS, Phrasing, pickupMessage, pickupOverview, routePickups, spokenRoute } from "@/lib/route-pickups"
import { POI_CATEGORIES } from "@/lib/poi-categories"
import { postId, postKey } from "@/lib/race"
import { gridKeyToLatLng } from "@/lib/road-data"

const key = (n: number) => (510000 + n * 1000) + "-230000"
const posts = POI_CATEGORIES.map((category, osmId) => {
  const [lat, lng] = gridKeyToLatLng(key(osmId))
  return { category, osmId, lat, lng, name: null }
})
const stock = Object.fromEntries(posts.map(post => [postId(post), 1]))
const pub = posts.find(post => post.category === "pub")!
const race = { finish: key(9), routes: [[key(20), postKey(pub)], [key(20), key(21)]] }

describe("tokens on offer while choosing a route", () => {
  it("says yes to a route through a post the player still needs", () => {
    const pickups = routePickups(race, { posts, held: [], stock })
    expect(pickups.map(p => p.tokens)).toEqual([["pub"], []])
    expect(pickupMessage(pickups[0])).toBe("Yes! This route collects the blue token at the pub.")
    expect(pickupOverview(pickups)).toBe("1 of your 2 routes collects a token.")
    expect(spokenRoute(pickups, 1, false, true)).toBe("You have 2 routes. 1 of them collects a token. Route 2. Lovely scenery, but no token.")
  })
  it("names the driver on the big screen", () => {
    const pickups = routePickups(race, { posts, held: [], stock })
    expect(pickupOverview(pickups, "Alex")).toBe("1 of Alex’s 2 routes collects a token.")
    expect(spokenRoute(pickups, 0, false, true, "Alex")).toBe("Alex has 2 routes. 1 of them collects a token. Route 1. Splendid! This route collects the blue token at the pub.")
  })
  it("can talk like Dudley", () => {
    const pickups = routePickups(race, { posts, held: [], stock })
    expect(spokenRoute(pickups, 0, false, true, null, Phrasing.BLACK_COUNTRY)).toBe("Ow bist? Yow’ve got 2 routes. 1 of them collects a token. Route 1. Bostin! This route collects the blue token at the pub.")
    expect(spokenRoute(pickups, 1, false, false, "Alex", Phrasing.BLACK_COUNTRY)).toBe("Route 2. There ay a token on this un.")
  })
  it("has a full set of lines for every way of speaking", () => {
    const pickups = routePickups(race, { posts, held: [], stock })
    for (const phrasing of Object.values(Phrasing)) {
      expect(PHRASEBOOKS[phrasing].cheers).toHaveLength(4)
      expect(PHRASEBOOKS[phrasing].shrugs).toHaveLength(4)
      expect(spokenRoute(pickups, 0, false, true, "Alex", phrasing)).toContain("Alex")
      expect(spokenRoute(pickups, 0, false, false, null, phrasing)).toContain(PHRASEBOOKS[phrasing].cheers[0] + " This route collects the blue token at the pub.")
    }
  })
  it("ignores tokens already held or used up", () => {
    expect(routePickups(race, { posts, held: [postId(pub)], stock })[0].tokens).toEqual([])
    expect(routePickups(race, { posts, held: [], stock: { ...stock, [postId(pub)]: 0 } })[0].tokens).toEqual([])
  })
  it("spots a winning route only with every colour", () => {
    const routes = [[postKey(pub), key(9)]]
    const others = posts.filter(post => post !== pub).map(postId)
    expect(routePickups({ finish: key(9), routes }, { posts, held: others, stock })[0].wins).toBe(true)
    expect(routePickups({ finish: key(9), routes }, { posts, held: others.slice(1), stock })[0].wins).toBe(false)
  })
})

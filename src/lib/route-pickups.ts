import { type PoiCategory, CATEGORY_TO_COLOUR, POI_CATEGORIES } from "@/lib/poi-categories"
import { type Post, type RaceView, postId, postKey, tokenAt } from "@/lib/race"
import { pluraliseWithCount } from "@/lib/utils"

export interface RoutePickup {
  tokens: PoiCategory[]
  wins: boolean
}

interface Collection {
  posts: Post[]
  held: string[]
  stock: Record<string, number>
}

export function routePickups({ routes, finish }: Pick<RaceView, "routes" | "finish">, { posts, held, stock }: Collection): RoutePickup[] {
  const wanted = posts.filter(post => !held.includes(postId(post)) && stock[postId(post)] > 0).map(post => ({ category: post.category, key: postKey(post) }))
  const missing = posts.filter(post => !held.includes(postId(post))).length
  return routes.map(route => {
    const tokens = wanted.filter(({ key }) => route.includes(key)).map(({ category }) => category)
    return { tokens, wins: posts.length === POI_CATEGORIES.length && tokens.length === missing && route.at(-1) === finish }
  })
}

export function pickupMessage({ tokens, wins }: RoutePickup) {
  if (wins) return "This route wins the game!"
  if (!tokens.length) return null
  return "Yes! This route collects " + new Intl.ListFormat("en-GB").format(tokens.map(tokenAt)) + "."
}

export function pickupOverview(pickups: RoutePickup[], driver: string | null = null) {
  const whose = driver ? driver + "’s" : "your"
  const collecting = pickups.filter(({ tokens, wins }) => tokens.length || wins).length
  if (!collecting) return "None of these routes collects a token this time."
  if (pickups.length === 1) return (driver ? whose : "Your") + " only route collects a token."
  if (collecting === pickups.length) return "Every route collects a token."
  return collecting + " of " + whose + " " + pickups.length + " routes " + (collecting === 1 ? "collects" : "collect") + " a token."
}

export function spokenRoute(pickups: RoutePickup[], index: number, edge: boolean, opening: boolean, driver: string | null = null) {
  const pickup = pickups[index]
  if (!pickup) return null
  const overview = opening ? (driver ? driver + " has " : "You have ") + pluraliseWithCount(pickups.length, "route") + ". " + pickupOverview(pickups).replace("of your " + pluraliseWithCount(pickups.length, "route"), "of them") + " " : ""
  const verdict = pickupMessage(pickup) ?? "No token on this one."
  return overview + "Route " + (index + 1) + ". " + verdict + (edge ? " It goes to the edge of the board." : "")
}

export function tokenColours({ tokens }: RoutePickup) {
  return tokens.map(token => CATEGORY_TO_COLOUR[token])
}

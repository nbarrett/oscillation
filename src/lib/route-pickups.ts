import { type PoiCategory, CATEGORY_TO_COLOUR, POI_CATEGORIES } from "@/lib/poi-categories"
import { type Post, type RaceView, postId, postKey, tokenAt } from "@/lib/race"
import { pluraliseWithCount } from "@/lib/utils"

export enum Phrasing {
  BRITISH = "british",
  BLACK_COUNTRY = "black-country",
  SCOTTISH = "scottish",
  IRISH = "irish",
}

interface Phrasebook {
  label: string
  opening: (driver: string | null) => string
  cheers: string[]
  shrugs: string[]
}

export const PHRASEBOOKS: Record<Phrasing, Phrasebook> = {
  [Phrasing.BRITISH]: {
    label: "Dry British wit",
    opening: driver => driver ? driver + " has " : "You have ",
    cheers: ["Splendid!", "Ooh, yes!", "Now we’re talking!", "Oh, very good!"],
    shrugs: ["Nothing on this one, I’m afraid.", "Lovely scenery, but no token.", "Not a sausage.", "No token here. Pretty, though."],
  },
  [Phrasing.BLACK_COUNTRY]: {
    label: "Dudley and the Black Country",
    opening: driver => "Ow bist? " + (driver ? driver + "’s got " : "Yow’ve got "),
    cheers: ["Bostin!", "Oh ar, lovely!", "That’s a good un, bab!", "Goo on, our kid!"],
    shrugs: ["Nothing on this un, bab.", "There ay a token on this un.", "Yow doh want that un.", "No token. It’s black over Bill’s mother’s."],
  },
  [Phrasing.SCOTTISH]: {
    label: "Scottish",
    opening: driver => "Right then! " + (driver ? driver + " has " : "Ye have "),
    cheers: ["Och aye!", "Pure dead brilliant!", "Yer a wee star!", "That’s a belter!"],
    shrugs: ["Och, nothing on this one.", "Not a token in sight. Dinnae fash.", "Nae luck on this one.", "Bonnie views, but nae token."],
  },
  [Phrasing.IRISH]: {
    label: "Irish",
    opening: driver => "How’s she cutting? " + (driver ? driver + " has " : "You have "),
    cheers: ["Ah, grand!", "Now you’re sucking diesel!", "That’s only gorgeous!", "Fair play to you!"],
    shrugs: ["Ah sure, there’s nothing on this one.", "Not a token on it, God love you.", "Divil a token on this one.", "No token, but sure it’s a grand spin."],
  },
}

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

export function spokenRoute(pickups: RoutePickup[], index: number, edge: boolean, opening: boolean, driver: string | null = null, phrasing = Phrasing.BRITISH) {
  const pickup = pickups[index]
  if (!pickup) return null
  const book = PHRASEBOOKS[phrasing] ?? PHRASEBOOKS[Phrasing.BRITISH]
  const overview = opening ? book.opening(driver) + pluraliseWithCount(pickups.length, "route") + ". " + pickupOverview(pickups).replace("of your " + pluraliseWithCount(pickups.length, "route"), "of them") + " " : ""
  const verdict = pickupMessage(pickup)?.replace("Yes!", book.cheers[index % book.cheers.length]) ?? book.shrugs[index % book.shrugs.length]
  return overview + "Route " + (index + 1) + ". " + verdict + (edge ? " It goes to the edge of the board." : "")
}

export function tokenColours({ tokens }: RoutePickup) {
  return tokens.map(token => CATEGORY_TO_COLOUR[token])
}

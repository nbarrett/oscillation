export const REPO_URL = "https://github.com/nbarrett/oscillation"
export const STATS_DATE = "12 December 2026"

export const EVOLUTION_SECTIONS = [
  { id: "kerry", label: "Kerry’s game" },
  { id: "road", label: "The road so far" },
  { id: "drivers", label: "Who drove" },
  { id: "bonnet", label: "Under the bonnet" },
  { id: "now", label: "Then and now" },
]

export const HEADLINES = [
  { value: "18,403", label: "lines of TypeScript", detail: "in 167 source files" },
  { value: "176", label: "commits", detail: "150 since the 2026 rebuild" },
  { value: "83", label: "automated tests", detail: "rules, routes, bots and roads" },
  { value: "3", label: "contributors", detail: "Nick, Ben and James" },
]

export const CONTRIBUTORS = [
  { key: "nick", name: "Nick", commits: 121, added: 44887, removed: 26065, active: "Jan 2024 to Dec 2026", focus: "Architecture, deployment, multiplayer, chat, road data and upgrades" },
  { key: "ben", name: "Ben", commits: 31, added: 8460, removed: 1095, active: "Feb to May 2026", focus: "Places, cards, game phases, map features and staging posts" },
  { key: "james", name: "James", commits: 24, added: 3006, removed: 1203, active: "Feb to May 2026", focus: "Movement, bots, path building, boundaries and the location picker" },
] as const

export const MONTHLY_COMMITS = [
  { month: "Jan", year: "2024", nick: 25, ben: 0, james: 0 },
  { month: "Sep", year: "2025", nick: 1, ben: 0, james: 0 },
  { month: "Jan", year: "2026", nick: 14, ben: 0, james: 0 },
  { month: "Feb", year: "2026", nick: 25, ben: 19, james: 14 },
  { month: "Mar", year: "2026", nick: 19, ben: 9, james: 7 },
  { month: "Apr", year: "2026", nick: 3, ben: 2, james: 2 },
  { month: "May", year: "2026", nick: 0, ben: 1, james: 1 },
  { month: "Jun", year: "2026", nick: 0, ben: 0, james: 0 },
  { month: "Jul", year: "2026", nick: 0, ben: 0, james: 0 },
  { month: "Aug", year: "2026", nick: 8, ben: 0, james: 0 },
  { month: "Sep", year: "2026", nick: 0, ben: 0, james: 0 },
  { month: "Oct", year: "2026", nick: 0, ben: 0, james: 0 },
  { month: "Nov", year: "2026", nick: 21, ben: 0, james: 0 },
  { month: "Dec", year: "2026", nick: 5, ben: 0, james: 0 },
]

export const MILESTONES = [
  { date: "1980s to 2012", title: "Kerry’s original game", text: "A physical board game designed on 1:50,000 OS maps and presented to Waddingtons. One prototype was made, and family and friends have played it for decades.", commits: 0 },
  { date: "January 2024", title: "First digital prototype", text: "A real OS map in the browser, with a dice roller, grid selection and the first route calculation.", commits: 25 },
  { date: "September 2025", title: "Packed for the road", text: "Docker setup and the first deployment to Fly.io.", commits: 1 },
  { date: "31 January to 2 February 2026", title: "Rebuilt for multiplayer", text: "A full move to the T3 stack, with live multiplayer and player accounts.", commits: 27 },
  { date: "3 to 16 February 2026", title: "Cars take to the grid", text: "Six-figure grid references, movement along A and B roads, a bounded game area and Kerry’s five types of staging post.", commits: 17 },
  { date: "17 to 22 February 2026", title: "A game from start to finish", text: "Lobby, picking, playing and ended phases, with a way to win.", commits: 15 },
  { date: "24 to 26 February 2026", title: "Kerry’s cards go digital", text: "Three card decks from the original game, triggered as you drive, and smarter bots with objective arrows.", commits: 13 },
  { date: "3 to 9 March 2026", title: "Bots, chat and route previews", text: "Choose how many bots to play against, see your route before you commit, join late and chat with emoji and pictures.", commits: 23 },
  { date: "12 March to 5 May 2026", title: "Boundaries and staging posts", text: "A card browser, firm edges to the board, random staging posts and a scale bar.", commits: 21 },
  { date: "15 to 16 August 2026", title: "B roads and the chance deck", text: "The physical chance deck, a movement panel for phones and faster pathfinding.", commits: 8 },
  { date: "28 to 30 November 2026", title: "Next 16 and a proper mobile game", text: "Major upgrades throughout, routes that follow OS road data, and separate mobile views for the map, places, players and settings.", commits: 21 },
  { date: "1 to 12 December 2026", title: "The server takes the wheel", text: "Turns now run on the server, four starting boards come tested, and moves can be replayed in 3D.", commits: 5 },
]

export const LARGEST_FILES = [
  { name: "road-data.ts", lines: 1453 },
  { name: "JoinGame.tsx", lines: 1079 },
  { name: "game-store.ts", lines: 727 },
  { name: "game.ts", lines: 590 },
  { name: "admin/page.tsx", lines: 478 },
  { name: "os-roads.ts", lines: 462 },
  { name: "page.tsx", lines: 425 },
  { name: "game-turn.ts", lines: 367 },
  { name: "ChatPanel.tsx", lines: 366 },
  { name: "SplashMap.tsx", lines: 340 },
]

export const ARCHITECTURE = [
  { count: 84, name: "component files", text: "Game screens, map, lobby, dice, cards, chat and 3D scenes, including 17 shared controls" },
  { count: 22, name: "server files", text: "API routes, sign-in, the turn engine, Overpass and OS Features" },
  { count: 13, name: "Zustand stores", text: "Players, map, cars, cards, chat and places" },
  { count: 12, name: "tRPC routers", text: "Game, sign-in, admin, chat, locations, directions and place types" },
  { count: 9, name: "database models", text: "Users, games, players, cards, chat, locations and cached map data" },
  { count: 8, name: "database migrations", text: "The first schema and the changes since" },
  { count: 61, name: "npm packages", text: "43 for the game and 18 for development" },
]

export const STACK_CHANGES = [
  { part: "Framework", before: "React (CRA)", after: "Next.js 16 with Turbopack" },
  { part: "State", before: "Recoil", after: "Zustand" },
  { part: "Backend", before: "Remult", after: "tRPC and Prisma 7" },
  { part: "API", before: "Manual routes", after: "Type-safe calls" },
  { part: "Sign-in", before: "None", after: "NextAuth v5 with a PIN" },
  { part: "Maps", before: "Leaflet and OpenStreetMap", after: "Leaflet and OS Maps API" },
]

export const MAPPING = [
  { name: "Map tiles", text: "OS Maps API from the OS Data Hub" },
  { name: "Roads", text: "OS Features API: A, B and minor roads" },
  { name: "Places", text: "Churches, pubs, schools and phone boxes from OpenStreetMap" },
  { name: "Grid", text: "1 km OS grid squares with six-figure references" },
  { name: "Projection", text: "British National Grid (EPSG:27700), converted with proj4" },
]

export const TECHNOLOGY = [
  { area: "On screen", tools: ["Next.js 16", "React 19", "TypeScript", "Zustand", "Radix UI", "React-Leaflet", "proj4", "Tailwind CSS 4", "three.js"] },
  { area: "On the server", tools: ["tRPC", "Prisma 7", "PostgreSQL", "NextAuth", "Zod", "bcrypt", "Overpass API", "OS Maps API", "OS Features API"] },
  { area: "Behind the scenes", tools: ["Fly.io", "Docker", "GitHub Actions", "Neon", "pnpm", "Vitest"] },
]

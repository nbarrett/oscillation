import { z } from "zod"
import { Prisma } from "@prisma/client"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, publicProcedure } from "../trpc"
import { CAR_STYLES } from "@/stores/car-store"
import { AREA_SIZES, DEFAULT_AREA_SIZE, type AreaSize } from "@/lib/area-size"
import { gridKeyToLatLng, snapToGridCenter } from "@/lib/road-data"
import { raceBoard, choosePosts, nextPostChoices } from "@/server/race-board"
import { POI_CATEGORIES } from "@/lib/poi-categories"
import { type ObstructionToken } from "@/lib/card-decks"
import { playTurn, setupRace, turnAction, type Race } from "@/server/game-turn"
import { type Post, type RuleOptions, postKey, postId } from "@/lib/race"
import { log } from "@/lib/utils"

import type { ActivityEntry } from "@/stores/game-store"

function assertActingTurn<P extends { id: string; name: string }>(
  session: { creatorPlayerId: string | null; currentTurn: number; players: P[] },
  input: { playerId: string; botName?: string | null },
) {
  const currentPlayer = session.players[session.currentTurn]
  if (!currentPlayer) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "No current player." })
  }
  if (input.botName) {
    if (currentPlayer.name !== input.botName || !currentPlayer.name.startsWith("Bot ")) {
      throw new TRPCError({ code: "CONFLICT", message: `It's not ${input.botName}'s turn.` })
    }
    if (session.creatorPlayerId !== input.playerId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Only the game creator can play for bots." })
    }
    return currentPlayer
  }
  if (currentPlayer.id !== input.playerId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "It's not your turn!" })
  }
  return currentPlayer
}

const playerNameInput = z.string().trim().min(1).max(40).refine(name => !/^bot\s/i.test(name), "Choose a player name without the Bot prefix.")

function capitalizeName(name: string): string {
  return name.trim().replace(/\b\w/g, (c) => c.toUpperCase())
}

function generateSessionCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  let code = ""
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return code
}

export const gameRouter = createTRPCRouter({
  list: publicProcedure
    .query(async ({ ctx }) => {
      const sessions = await ctx.db.gameSession.findMany({
        where: {
          players: {
            some: {},
          },
        },
        include: {
          players: {
            orderBy: { turnOrder: "asc" },
          },
        },
        orderBy: { updatedAt: "desc" },
        take: 20,
      })

      return sessions.map(session => ({
        id: session.id,
        code: session.code,
        phase: session.phase,
        playerCount: session.players.length,
        playerNames: session.players.map(p => p.name),
        takenCars: session.players.map(p => p.iconType),
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
      }))
    }),

  validateArea: publicProcedure
    .input(z.object({
      lat: z.number(),
      lng: z.number(),
      areaSize: z.enum(AREA_SIZES as [string, ...string[]]).default(DEFAULT_AREA_SIZE),
    }))
    .query(async ({ input }) => {
      try {
        return (await raceBoard(input.lat, input.lng, input.areaSize as AreaSize)).validation
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err)
        log.warn("Board validation failed", errMsg)
        return {
          valid: false,
          counts: { pub: 0, spire: 0, tower: 0, phone: 0, school: 0 },
          missing: POI_CATEGORIES.slice(),
          insufficient: [],
          hasMotorway: false,
          hasRailway: false,
          onABRoad: false,
          error: errMsg.startsWith("No ") ? errMsg : "Map data is temporarily unavailable. Try again or choose a suggested board.",
        }
      }
    }),

  create: publicProcedure
    .input(z.object({
      playerName: playerNameInput,
      startLat: z.number(),
      startLng: z.number(),
      iconType: z.string().optional(),
      areaSize: z.enum(AREA_SIZES as [string, ...string[]]).default(DEFAULT_AREA_SIZE),
      botCount: z.number().int().min(0).max(4).default(3),
      randomStagingPosts: z.boolean().default(false),
      leapfrog: z.boolean().default(false),
      chance: z.boolean().default(false),
      travel: z.boolean().default(true),
    }))
    .mutation(async ({ ctx, input }) => {
      let code = generateSessionCode()
      let attempts = 0
      while (attempts < 10) {
        const existing = await ctx.db.gameSession.findUnique({ where: { code } })
        if (!existing) break
        code = generateSessionCode()
        attempts++
      }

      const snapped = snapToGridCenter(input.startLat, input.startLng)

      const session = await ctx.db.gameSession.create({
        data: {
          code,
          startLat: snapped.lat,
          startLng: snapped.lng,
          areaSize: input.areaSize,
          botCount: input.botCount,
          randomStagingPosts: input.randomStagingPosts,
          deckState: { options: { leapfrog: input.leapfrog, chance: input.chance, travel: input.travel } },
          players: {
            create: {
              name: capitalizeName(input.playerName),
              iconType: input.iconType ?? CAR_STYLES[0],
              positionLat: snapped.lat,
              positionLng: snapped.lng,
              turnOrder: 0,
            },
          },
        },
        include: { players: true },
      })

      const creatorId = session.players[0].id
      await ctx.db.gameSession.update({
        where: { id: session.id },
        data: { creatorPlayerId: creatorId },
      })

      return {
        sessionId: session.id,
        code: session.code,
        playerId: creatorId,
        creatorPlayerId: creatorId,
      }
    }),

  join: publicProcedure
    .input(z.object({
      code: z.string().length(6),
      playerName: playerNameInput,
      iconType: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => ctx.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM game_sessions WHERE code = ${input.code.toUpperCase()} FOR UPDATE`
      const session = await tx.gameSession.findUnique({
        where: { code: input.code.toUpperCase() },
        include: { players: true },
      })

      if (!session) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Game not found. Check the code and try again.",
        })
      }

      if (session.phase === "ended") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Game has ended.",
        })
      }

      if (session.players.length >= 8) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Game is full (maximum 8 players).",
        })
      }

      const existingPlayer = session.players.find(
        p => p.name.toLowerCase() === input.playerName.toLowerCase()
      )
      if (existingPlayer) {
        return {
          sessionId: session.id,
          code: session.code,
          playerId: existingPlayer.id,
        }
      }

      const turnOrder = session.players.length
      const iconType = input.iconType ?? CAR_STYLES[turnOrder % CAR_STYLES.length]
      const playerName = capitalizeName(input.playerName)

      const isInProgress = session.phase === "playing"
      const race = session.deckState as unknown as Race | null
      const [posLat, posLng] = race?.view ? gridKeyToLatLng(race.view.start) : [session.startLat ?? 0, session.startLng ?? 0]
      const player = await tx.gamePlayer.create({
        data: {
          name: playerName,
          iconType,
          positionLat: posLat,
          positionLng: posLng,
          turnOrder,
          sessionId: session.id,
        },
      })

      if (isInProgress) {
        const tokenInventory = (session.tokenInventory as Record<string, number>) ?? {}
        const activityLog = (session.activityLog as unknown as ActivityEntry[]) ?? []

        const rebalanced: Record<string, number> = {}
        for (const [poiId, count] of Object.entries(tokenInventory)) {
          rebalanced[poiId] = count + 1
        }

        const remainingThisRound = session.players.length - 1 - session.currentTurn
        const turnsUntilFirst = remainingThisRound >= 0 ? remainingThisRound + 1 : 1
        const roundNote = turnsUntilFirst <= 1
          ? "plays at the end of this round"
          : `plays after ${remainingThisRound} more player${remainingThisRound === 1 ? "" : "s"} this round`

        const joinEntry: ActivityEntry = {
          type: "player_joined",
          playerName,
          tokenColour: null,
          poiName: null,
          poiCategory: null,
          timestamp: new Date().toISOString(),
          message: `${playerName} joined the game — ${roundNote}. Token counts updated`,
        }
        const updatedLog = [...activityLog, joinEntry].slice(-50)
        await tx.gameSession.update({
          where: { id: session.id },
          data: {
            tokenInventory: JSON.parse(JSON.stringify(rebalanced)),
            activityLog: JSON.parse(JSON.stringify(updatedLog)),
          },
        })
      }

      return {
        sessionId: session.id,
        code: session.code,
        playerId: player.id,
      }
    })),

  startGame: publicProcedure
    .input(z.object({
      sessionId: z.string(),
      playerId: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.db.gameSession.findUnique({
        where: { id: input.sessionId },
        include: { players: true },
      })

      if (!session) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Game not found." })
      }

      if (session.phase !== "lobby") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Game has already started." })
      }

      if (session.creatorPlayerId !== input.playerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the game creator can start the game." })
      }

      if (session.players.length < 1) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Need at least 1 player to start." })
      }

      const { board, candidates, validation } = await raceBoard(session.startLat!, session.startLng!, session.areaSize as AreaSize)
      const selected = session.randomStagingPosts ? choosePosts(candidates) : []
      if (!validation.valid || !selected) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose an area with five connected staging posts." })
      const [positionLat, positionLng] = gridKeyToLatLng(board.nodes[board.start].key)
      const names = session.players.sort((a, b) => a.turnOrder - b.turnOrder).map(p => p.name)
      const styles = CAR_STYLES.filter(s => !session.players.some(p => p.iconType === s))
      const bots = ["Bot Alice", "Bot Bob", "Bot Charlie", "Bot Dave"].slice(0, Math.min(session.botCount, 8 - names.length))
      const options = (session.deckState as unknown as { options: RuleOptions } | null)?.options ?? { travel: true, chance: false, leapfrog: false }
      const { first, race } = setupRace(board, options, [...names, ...bots])
      const count = names.length + bots.length
      const playing = selected.length === POI_CATEGORIES.length
      const tokenInventory = Object.fromEntries(selected.map(p => [postId(p), count]))
      await ctx.db.$transaction(async tx => {
        const changed = await tx.gameSession.updateMany({
          where: { id: session.id, phase: "lobby", updatedAt: session.updatedAt },
          data: {
            phase: playing ? "playing" : "picking",
            selectedPois: JSON.parse(JSON.stringify(selected)),
            poiCandidates: playing ? Prisma.DbNull : JSON.parse(JSON.stringify(candidates)),
            deckState: JSON.parse(JSON.stringify(race)),
            pickingPlayerIndex: first,
            currentTurn: (first + POI_CATEGORIES.length) % count,
            tokenInventory,
          },
        })
        const present = await tx.gamePlayer.count({ where: { sessionId: session.id } })
        if (!changed.count || present !== names.length) throw new TRPCError({ code: "CONFLICT", message: "The lobby changed. Please try again." })
        await tx.gamePlayer.updateMany({ where: { sessionId: session.id }, data: { positionLat, positionLng } })
        if (bots.length) await tx.gamePlayer.createMany({
          data: bots.map((name, i) => ({ sessionId: session.id, name, iconType: styles[i], turnOrder: names.length + i, positionLat, positionLng })),
        })
      })
      return { success: true }
    }),

  pickPoi: publicProcedure
    .input(z.object({
      sessionId: z.string(),
      playerId: z.string(),
      osmId: z.number(),
      category: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.db.gameSession.findUnique({
        where: { id: input.sessionId },
        include: { players: { orderBy: { turnOrder: "asc" } } },
      })

      if (!session) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Game not found." })
      }

      if (session.phase !== "picking") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Game is not in picking phase." })
      }

      const currentPicker = session.players[session.pickingPlayerIndex % session.players.length]
      const isBotPicker = currentPicker?.name.startsWith("Bot ")
      if (!currentPicker || (isBotPicker ? session.creatorPlayerId !== input.playerId : currentPicker.id !== input.playerId)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "It's not your turn to pick." })
      }

      const candidates = (session.poiCandidates as unknown as Post[]) ?? []
      const candidate = candidates.find(c => c.osmId === input.osmId && c.category === input.category)
      if (!candidate) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "POI not found in candidates." })
      }

      const selectedPois = (session.selectedPois as unknown as Post[]) ?? []
      const alreadyPicked = selectedPois.some(p => p.category === input.category)
      if (alreadyPicked) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Category already picked." })
      }

      if (POI_CATEGORIES[selectedPois.length] !== candidate.category || selectedPois.some(p => postKey(p) === postKey(candidate))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a free square for the next colour." })
      }
      const updatedPois = [...selectedPois, candidate]
      if (!choosePosts(candidates, updatedPois)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That square is needed for another staging post. Choose a different location." })
      }
      const allPicked = POI_CATEGORIES.every(cat => updatedPois.some(p => p.category === cat))
      const nextPickerIndex = (session.pickingPlayerIndex + 1) % session.players.length

      const tokenInventoryInit: Record<string, number> = {}
      if (allPicked) {
        for (const poi of updatedPois) {
          tokenInventoryInit[`${poi.category}:${poi.osmId}`] = session.players.length
        }
      }

      const picked = await ctx.db.gameSession.updateMany({
        where: { id: input.sessionId, updatedAt: session.updatedAt, phase: "picking" },
        data: {
          selectedPois: JSON.parse(JSON.stringify(updatedPois)),
          pickingPlayerIndex: nextPickerIndex,
          ...(allPicked ? {
            phase: "playing",
            currentTurn: nextPickerIndex,
            poiCandidates: Prisma.DbNull,
            tokenInventory: JSON.parse(JSON.stringify(tokenInventoryInit)),
          } : {}),
        },
      })

      if (!picked.count) throw new TRPCError({ code: "CONFLICT", message: "The next post has already been chosen." })
      return { success: true, allPicked }
    }),

  state: publicProcedure
    .input(z.object({ sessionId: z.string() }))
    .query(async ({ ctx, input }) => {
      const session = await ctx.db.gameSession.findUnique({
        where: { id: input.sessionId },
        include: {
          players: {
            orderBy: { turnOrder: "asc" },
          },
        },
      })

      if (!session) {
        return null
      }

      const selectedPois = session.selectedPois as unknown as Post[] | null
      const candidates = session.poiCandidates as unknown as Post[] | null
      return {
        id: session.id,
        code: session.code,
        currentTurn: session.currentTurn,
        dice1: session.dice1,
        dice2: session.dice2,
        startLat: session.startLat,
        startLng: session.startLng,
        areaSize: ((session as Record<string, unknown>).areaSize as AreaSize) ?? DEFAULT_AREA_SIZE,
        phase: session.phase,
        creatorPlayerId: session.creatorPlayerId,
        selectedPois,
        poiCandidates: session.phase === "picking" && candidates ? nextPostChoices(candidates, selectedPois ?? []) : null,
        race: (session.deckState as unknown as Race | null)?.view ?? null,
        pickingPlayerIndex: session.pickingPlayerIndex,
        obstructions: (session.obstructions as unknown as ObstructionToken[]) ?? [],
        lastMovePath: (session.lastMovePath as string[] | null) ?? null,
        lastMovePlayer: session.lastMovePlayer ?? null,
        previewPath: ((session as Record<string, unknown>).previewPath as string[] | null) ?? null,
        tokenInventory: (session.tokenInventory as Record<string, number>) ?? {},
        activityLog: (session.activityLog as unknown as ActivityEntry[]) ?? [],
        players: session.players.map(p => ({
          id: p.id,
          name: p.name,
          iconType: p.iconType,
          position: [p.positionLat, p.positionLng] as [number, number],
          turnOrder: p.turnOrder,
          visitedPois: (p.visitedPois as string[]) ?? [],
          tokens: (p.tokens as Record<string, number>) ?? {},
          hasReturnedToStart: p.hasReturnedToStart,
          missedTurns: p.missedTurns,
        })),
        updatedAt: session.updatedAt,
      }
    }),

  play: publicProcedure
    .input(z.object({
      sessionId: z.string(),
      playerId: z.string(),
      botName: z.string().nullish(),
      revision: z.number().int(),
      action: turnAction,
    }))
    .mutation(async ({ ctx, input }) => ctx.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM game_sessions WHERE id = ${input.sessionId} FOR UPDATE`
      const session = await tx.gameSession.findUnique({
        where: { id: input.sessionId }, include: { players: { orderBy: { turnOrder: "asc" } } },
      })
      const race = session?.deckState as unknown as Race | null
      if (!session || session.phase !== "playing" || !race?.view || input.revision !== race.view.revision) {
        throw new TRPCError({ code: "CONFLICT", message: "This turn has changed. Refreshing the board." })
      }
      assertActingTurn(session, input)
      const { data, players, result } = playTurn(session, race, input.action)
      for (const player of players) await tx.gamePlayer.update({ where: { id: player.id }, data: player.data })
      await tx.gameSession.update({ where: { id: session.id }, data: { ...data, previewPath: Prisma.DbNull } })
      return result
    })),

  deckDrawHistory: publicProcedure
    .input(z.object({ sessionId: z.string() }))
    .query(async ({ ctx, input }) => {
      const session = await ctx.db.gameSession.findUnique({
        where: { id: input.sessionId },
        select: { deckState: true },
      })
      if (!session?.deckState) return []
      const state = session.deckState as { drawHistory?: Array<{ cardId: string; playerName: string; drawnAt: string }> }
      return state.drawHistory ?? []
    }),

  updatePreviewPath: publicProcedure
    .input(z.object({
      sessionId: z.string(),
      path: z.array(z.string()).nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      await (ctx.db.gameSession as unknown as { update: (args: unknown) => Promise<unknown> }).update({
        where: { id: input.sessionId },
        data: {
          previewPath: input.path ? JSON.parse(JSON.stringify(input.path)) : Prisma.DbNull,
        },
      })
      return { success: true }
    }),

  leave: publicProcedure
    .input(z.object({
      sessionId: z.string(),
      playerId: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM game_sessions WHERE id = ${input.sessionId} FOR UPDATE`
        const session = await tx.gameSession.findUnique({
          where: { id: input.sessionId },
          include: { players: { orderBy: { turnOrder: "asc" } } },
        })
        if (!session) return

        const leavingIndex = session.players.findIndex(p => p.id === input.playerId)
        if (leavingIndex === -1) return

        await tx.gamePlayer.delete({ where: { id: input.playerId } })

        const remaining = session.players.filter(p => p.id !== input.playerId)
        if (remaining.every(p => p.name.startsWith("Bot "))) {
          await tx.gameSession.delete({ where: { id: input.sessionId } })
          return
        }

        for (const [index, player] of remaining.entries()) {
          if (player.turnOrder !== index) {
            await tx.gamePlayer.update({ where: { id: player.id }, data: { turnOrder: index } })
          }
        }

        const adjustIndex = (index: number) => {
          const shifted = leavingIndex < index ? index - 1 : index
          return shifted % remaining.length
        }
        const wasCurrent = leavingIndex === session.currentTurn
        const race = session.deckState as unknown as Race | null
        const stock = (session.tokenInventory ?? {}) as Record<string, number>
        if (race?.view && session.phase === "playing") {
          const leaving = race.racers[input.playerId]
          for (const id of leaving?.stack ?? []) stock[id]++
          for (const id of Object.keys(stock)) stock[id] = Math.max(0, stock[id] - 1)
          delete race.racers[input.playerId]
          race.view.revision++
          if (wasCurrent) {
            race.paths = []
            race.destinations = []
            race.touched = []
            race.collected = false
            race.edge = null
            Object.assign(race.view, { routes: [], blocks: [], rides: [], bonus: [], remaining: 0, drawn: null })
          }
        }

        await tx.gameSession.update({
          where: { id: input.sessionId },
          data: {
            creatorPlayerId: session.creatorPlayerId === input.playerId ? remaining.find(p => !p.name.startsWith("Bot "))!.id : session.creatorPlayerId,
            currentTurn: adjustIndex(session.currentTurn),
            pickingPlayerIndex: adjustIndex(session.pickingPlayerIndex),
            ...(race?.view ? { deckState: JSON.parse(JSON.stringify(race)), tokenInventory: stock } : {}),
            ...(wasCurrent ? { dice1: null, dice2: null, previewPath: Prisma.DbNull } : {}),
          },
        })
      })

      return { success: true }
    }),
})

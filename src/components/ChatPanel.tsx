"use client"

import Image from "next/image"
import { useEffect, useMemo, useRef, useState } from "react"
import { Check, ImagePlus, Loader2, MapPin, MessageCircleMore, Pencil, Send, Smile, X } from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { trpc } from "@/lib/trpc/client"
import { useGameStore } from "@/stores/game-store"
import { useChatStore } from "@/stores/chat-store"
import { carImageForStyle } from "@/stores/car-store"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/cn"
import { emojify, searchEmoji } from "@/lib/emoji"
import { log, pluraliseWithCount } from "@/lib/utils"
import styles from "./ChatPanel.module.css"

const quickEmoji = ["wave", "smile", "joy", "thumbsup", "clap", "heart", "thinking", "tada", "racing_car", "dice", "checkered_flag", "trophy"]

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function ChatWelcome() {
  const car = useGameStore(s => s.players.find(p => p.name === s.localPlayerName)?.iconType ?? "")
  return (
    <div className={styles.empty}>
      <div className="relative mb-4 h-24 w-52" aria-hidden="true">
        <svg viewBox="0 0 208 96" className="absolute inset-0 text-primary" fill="none">
          <g stroke="currentColor" opacity=".1">
            {[0, 1, 2, 3, 4, 5].map(i => (
              <path key={i} transform={"translate(104 48) scale(" + (1 - i * .105) + ") translate(-104 -48)"}
                d="M14 39C33 -9 65 23 104 12S183 -2 198 35S153 68 126 80S74 78 45 83S-1 67 14 39Z" />
            ))}
          </g>
          <path d="M159 39C198 51 159 80 123 72S77 57 67 40S38 17 25 43" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="3 6" />
          <circle cx="159" cy="39" r="5" stroke="currentColor" strokeWidth="3" fill="white" />
        </svg>
        <MapPin size={32} className="absolute top-2 left-[9px] fill-os-pink text-white drop-shadow-sm" />
        <Image width={102} height={54} src={carImageForStyle(car)} alt="" className="absolute bottom-2 left-9 h-14 w-[102px] object-contain drop-shadow-md" />
      </div>
      <h3 className="text-lg font-extrabold tracking-tight">Say hello to the drivers</h3>
      <p className="mt-1.5 max-w-56 text-sm text-muted-foreground">Everyone in this game can see your messages.</p>
    </div>
  )
}

export default function ChatPanel() {
  const sessionId = useGameStore(s => s.sessionId)
  const playerId = useGameStore(s => s.playerId)
  const localPlayerName = useGameStore(s => s.localPlayerName)
  const players = useGameStore(s => s.players)
  const { messages, lastMessageId, addMessages, updateMessage, isOpen, setOpen, unreadCount } = useChatStore(useShallow(s => ({
    messages: s.messages, lastMessageId: s.lastMessageId, addMessages: s.addMessages, updateMessage: s.updateMessage,
    isOpen: s.isOpen, setOpen: s.setOpen, unreadCount: s.unreadCount,
  })))
  const [width, setWidth] = useState(356)
  const [text, setText] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showEmoji, setShowEmoji] = useState(false)
  const [dismissedShortcode, setDismissedShortcode] = useState<string | null>(null)
  const [emojiIndex, setEmojiIndex] = useState(0)
  const panel = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const resize = useRef(0)
  const atBottom = useRef(true)
  const initialFetch = useRef(true)
  const { data, isLoading, isError, refetch } = trpc.chat.messages.useQuery(
    { sessionId: sessionId!, afterId: lastMessageId },
    {
      enabled: !!sessionId,
      refetchInterval: isOpen ? 3000 : 10000,
      refetchOnWindowFocus: true,
    }
  )
  const sendMutation = trpc.chat.send.useMutation()
  const updateMutation = trpc.chat.update.useMutation()

  useEffect(() => {
    if (!data) return
    addMessages(data, initialFetch.current ? null : localPlayerName)
    initialFetch.current = false
  }, [data, addMessages, localPlayerName])

  useEffect(() => {
    const feed = scrollRef.current
    if (feed && atBottom.current) feed.scrollTop = feed.scrollHeight
  }, [messages.length, isOpen])

  useEffect(() => {
    if (!isOpen) return
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus({ preventScroll: true })
    const viewport = window.visualViewport
    if (!viewport) return
    const adjust = () => {
      panel.current?.style.setProperty("--keyboard", Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px")
      panel.current?.style.setProperty("--visible-height", viewport.height + "px")
    }
    adjust()
    viewport.addEventListener("resize", adjust)
    viewport.addEventListener("scroll", adjust)
    return () => {
      viewport.removeEventListener("resize", adjust)
      viewport.removeEventListener("scroll", adjust)
    }
  }, [isOpen])

  const shortcode = text.match(/:([a-z0-9_+-]{2,})$/)?.[1] ?? null
  const emojiResults = useMemo(
    () => (shortcode && shortcode !== dismissedShortcode ? searchEmoji(shortcode) : []),
    [shortcode, dismissedShortcode]
  )

  function close() {
    setOpen(false)
    setShowEmoji(false)
    atBottom.current = true
  }

  function completeEmoji(emoji: string) {
    const before = emojiResults.length ? text.slice(0, -(shortcode!.length + 1)) : text
    if (before.length + emoji.length <= 500) setText(before + emoji)
    setShowEmoji(false)
    inputRef.current?.focus()
  }

  function attach(file: File | null) {
    if (!file || editingId || sending) return
    if (!file.type.startsWith("image/") || file.size > 4 * 1024 * 1024) {
      setError("Choose an image under 4 MB.")
      return
    }
    setError(null)
    setImage(file)
    inputRef.current?.focus()
  }

  function clearDraft() {
    setEditingId(null)
    setText("")
    setImage(null)
    setError(null)
  }

  async function handleSend() {
    const converted = emojify(text.trim())
    if ((!converted && !image) || !sessionId || !playerId || sending) return
    setSending(true)
    setShowEmoji(false)
    setError(null)
    try {
      if (editingId) {
        const result = await updateMutation.mutateAsync({ messageId: editingId, playerId, text: converted })
        if (!result.success) throw new Error("Message update failed")
        updateMessage(editingId, converted)
      } else {
        let imageUrl: string | null = null
        if (image) {
          const form = new FormData()
          form.append("file", image)
          form.append("sessionId", sessionId)
          const response = await fetch("/api/upload", { method: "POST", body: form })
          if (!response.ok) throw new Error("Image upload failed")
          imageUrl = (await response.json()).url
          if (!imageUrl) throw new Error("Missing image URL")
        }
        const result = await sendMutation.mutateAsync({ sessionId, playerId, text: converted, ...(imageUrl ? { imageUrl } : {}) })
        if (!result.success) throw new Error("Message send failed")
        atBottom.current = true
        void refetch()
      }
      clearDraft()
    } catch (error) {
      log.warn("Game chat could not send a message", error)
      setError("Couldn’t send. Try again.")
    } finally {
      setSending(false)
      inputRef.current?.focus({ preventScroll: true })
    }
  }

  function edit(id: string, value: string) {
    setEditingId(id)
    setText(value)
    setShowEmoji(false)
    inputRef.current?.focus()
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    e.stopPropagation()
    if (e.nativeEvent.isComposing || sending) return
    if (e.key === "Escape") {
      if (emojiResults.length) setDismissedShortcode(shortcode)
      else if (showEmoji) setShowEmoji(false)
      else if (editingId) clearDraft()
      else close()
      return
    }
    if (e.target !== inputRef.current) return
    if (emojiResults.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        const delta = e.key === "ArrowDown" ? 1 : -1
        setEmojiIndex(i => (i + delta + emojiResults.length) % emojiResults.length)
        return
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault()
        completeEmoji(emojiResults[emojiIndex].emoji)
        return
      }
    }
    if (e.key === "Enter") {
      e.preventDefault()
      void handleSend()
    }
    if (e.key === "ArrowUp" && !text && !editingId && !image) {
      const last = messages.findLast(m => m.playerName === localPlayerName && m.text)
      if (last) edit(last.id, last.text)
    }
  }

  if (!isOpen) return (
    <Button size="icon" data-game-chat onClick={() => setOpen(true)} aria-label="Game chat" title="Game chat"
      className="absolute bottom-6 right-3 z-1000 size-12 rounded-full border-2 border-white bg-os-purple text-white shadow-lg hover:bg-os-blue">
      <MessageCircleMore size={23} />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 rounded-full bg-os-pink px-1.5 text-xs font-bold leading-5 ring-2 ring-white">
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
    </Button>
  )

  const clampWidth = (value: number) => setWidth(Math.max(300, Math.min(540, value)))
  return (
    <aside data-game-chat ref={panel} className={styles.panel} style={{ width }} aria-label="Game chat" onKeyDown={handleKeyDown}>
      <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Resize chat" aria-valuenow={width} aria-valuemin={300} aria-valuemax={540}
        className={styles.resize}
        onPointerDown={e => {
          resize.current = e.clientX + e.currentTarget.parentElement!.offsetWidth
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) clampWidth(resize.current - e.clientX)
        }}
        onKeyDown={e => {
          if (e.key === "ArrowLeft") clampWidth(width + 16)
          if (e.key === "ArrowRight") clampWidth(width - 16)
        }} />
      <header className="flex items-center gap-3 py-3 pl-4 pr-3">
        <span className="grid size-10 place-items-center rounded-[14px] bg-os-purple text-white">
          <MessageCircleMore size={22} />
        </span>
        <div className="mr-auto leading-tight">
          <h2 className="font-extrabold tracking-tight">Game chat</h2>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">{pluraliseWithCount(players.length, "player")}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={close} aria-label="Close chat" className="rounded-full text-muted-foreground">
          <X size={20} />
        </Button>
      </header>
      <div ref={scrollRef} role="log" aria-label="Game messages" className={styles.feed}
        onScroll={e => {
          const feed = e.currentTarget
          atBottom.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40
        }}>
        {!messages.length && !isError && (isLoading ? <div className="grid h-full place-items-center"><Loader2 aria-label="Loading chat" className="animate-spin text-primary" /></div> : <ChatWelcome />)}
        {messages.map((msg, index) => {
          const mine = msg.playerName === localPlayerName
          const previous = messages[index - 1]
          const grouped = previous?.playerName === msg.playerName && Date.parse(msg.sentAt) - Date.parse(previous.sentAt) < 120000
          return (
            <div key={msg.id} className={cn("text-sm", !grouped && "mt-4 first:mt-0")}>
              {!grouped && (
                <div className={cn("flex items-center gap-2 text-xs", mine && "flex-row-reverse")}>
                  <Image width={32} height={20} src={carImageForStyle(msg.playerIconType)} alt="" className="h-5 w-8 object-contain" />
                  <strong className="truncate">{mine ? "You" : msg.playerName}</strong>
                  <time dateTime={msg.sentAt} className="shrink-0 text-[11px] text-muted-foreground">{formatTime(msg.sentAt)}</time>
                </div>
              )}
              <div className={cn("group flex items-center gap-1", mine && "flex-row-reverse")}>
                <div className={cn(styles.bubble, mine && styles.mine)}>
                  {msg.imageUrl && (
                    <a href={msg.imageUrl} target="_blank" rel="noreferrer" className="block">
                      <Image width={380} height={260} src={msg.imageUrl} alt={"Image from " + msg.playerName}
                        className={cn("max-h-52 w-auto max-w-full rounded-lg object-contain", msg.text && "mb-1")} />
                    </a>
                  )}
                  {msg.text && emojify(msg.text)}
                </div>
                {mine && msg.text && !text && !image && !sending && (
                  <Button variant="ghost" size="icon" aria-label="Edit message" className="size-8 shrink-0 text-muted-foreground focus-visible:opacity-100 pointer-fine:opacity-0 group-hover:opacity-100"
                    onClick={() => edit(msg.id, msg.text)}><Pencil size={14} /></Button>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="relative p-3">
        {(showEmoji || emojiResults.length > 0) && (
          <div className="absolute bottom-full left-3 right-3 max-h-[35dvh] overflow-y-auto rounded-2xl border bg-card p-2 shadow-lg">
            {emojiResults.length > 0 ? emojiResults.map((item, i) => (
              <button key={item.code} className={cn("flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-sm hover:bg-muted", i === emojiIndex && "bg-muted")}
                onClick={() => completeEmoji(item.emoji)}>
                <span className="text-base">{item.emoji}</span>:{item.code}:
              </button>
            )) : <div className="grid grid-cols-6">
              {quickEmoji.map(code => (
                <Button key={code} variant="ghost" size="icon" aria-label={code.replaceAll("_", " ")} className="w-full text-xl"
                  onClick={() => completeEmoji(emojify(":" + code + ":"))}>{emojify(":" + code + ":")}</Button>
              ))}
            </div>}
          </div>
        )}
        {(editingId || image) && (
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-muted px-2 text-xs font-semibold">
            {editingId ? <Pencil size={14} /> : <ImagePlus size={14} />}
            <span className="truncate">{editingId ? "Editing message" : image?.name}</span>
            <Button variant="ghost" size="sm" disabled={sending} className="ml-auto px-1 text-xs"
              onClick={() => editingId ? clearDraft() : setImage(null)}>Cancel</Button>
          </div>
        )}
        {(error || isError) && <p role="alert" className="mb-2 text-center text-sm text-os-pink dark:text-pink-300">{error ?? "Trying to reconnect…"}</p>}
        <div className={styles.composer}>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => {
            attach(e.target.files?.[0] ?? null)
            e.target.value = ""
          }} />
          {!editingId && <Button variant="ghost" size="icon" aria-label="Attach image" title="Attach image" disabled={sending}
            className="size-9 shrink-0 rounded-xl text-muted-foreground" onClick={() => fileRef.current?.click()}><ImagePlus size={19} /></Button>}
          <Input ref={inputRef} value={text} onChange={e => {
              setText(e.target.value)
              setShowEmoji(false)
              setEmojiIndex(0)
              setDismissedShortcode(null)
            }}
            onPaste={e => {
              const file = e.clipboardData.files[0]
              if (!file?.type.startsWith("image/")) return
              e.preventDefault()
              attach(file)
            }}
            aria-label="Message" placeholder={editingId ? "Edit message" : "Message everyone"} readOnly={sending} maxLength={500}
            className="min-w-0 flex-1 border-0 bg-transparent px-1 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 md:text-sm" />
          <Button variant="ghost" size="icon" aria-label="Choose emoji" aria-expanded={showEmoji || !!emojiResults.length}
            className="size-9 shrink-0 rounded-xl text-muted-foreground" disabled={sending}
            onClick={() => {
              setDismissedShortcode(shortcode)
              setShowEmoji(!showEmoji && !emojiResults.length)
            }}><Smile size={19} /></Button>
          <Button size="icon" disabled={(!text.trim() && !image) || sending} aria-label={editingId ? "Save changes" : "Send message"}
            className="size-10 shrink-0 rounded-xl shadow-none disabled:bg-primary/10 disabled:text-primary disabled:opacity-100" onClick={handleSend}>
            {sending ? <Loader2 size={18} className="animate-spin" /> : editingId ? <Check size={19} /> : <Send size={18} />}
          </Button>
        </div>
      </div>
    </aside>
  )
}

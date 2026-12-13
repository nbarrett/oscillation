import { Check } from "lucide-react"
import { CATEGORY_TO_COLOUR, POST_NAMES, type PoiCategory } from "@/lib/poi-categories"
import { colouredSvg, POI_COLOURS } from "@/stores/poi-icons"
import { cn } from "@/lib/cn"

export function PostToken({ category, held, size, icon }: { category: PoiCategory; held: boolean; size: number; icon: string }) {
  const colour = POI_COLOURS[category]
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-full border-2 bg-white shadow-[inset_0_-3px_3px_#0002,0_2px_3px_#0002]"
      style={{ backgroundColor: held ? colour : "white", borderColor: colour, width: size, height: size }}>
      {held ? <Check size={size * 0.6} strokeWidth={4} color="white" /> : <span dangerouslySetInnerHTML={{ __html: colouredSvg(icon, colour, size * 0.66) }} />}
    </span>
  )
}

interface TokenRowProps {
  category: PoiCategory
  name: string | null
  icon: string
  held: boolean
  highlighted?: boolean
}

export function TokenRow({ category, name, icon, held, highlighted = false }: TokenRowProps) {
  return (
    <div className={cn("-mx-2 flex items-center gap-2.5 rounded-xl px-2 py-1.5", highlighted && "bg-primary/8")}>
      <PostToken category={category} held={held} size={34} icon={icon} />
      <div className="min-w-0 flex-1 leading-tight">
        <strong className="block text-sm">{POST_NAMES[category]}</strong>
        {name && name !== POST_NAMES[category] && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]">{name}</span>}
      </div>
      <span className="flex w-16 shrink-0 items-center justify-end gap-2 text-xs font-semibold capitalize">
        {CATEGORY_TO_COLOUR[category]}
        <span className="size-2.5 rounded-full ring-1 ring-black/10" style={{ background: POI_COLOURS[category] }} />
      </span>
    </div>
  )
}

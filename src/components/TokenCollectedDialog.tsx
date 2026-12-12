"use client"

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { type PoiCategory } from "@/lib/poi-categories"
import { TOKEN_HEX, POI_COLOURS, colouredSvg } from "@/stores/poi-icons"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"

export interface TokenCollection {
  poiId: string
  poiName: string | null
  category: string
  colour: string
}



const TOKEN_LABEL: Record<string, string> = {
  blue: "Blue",
  black: "Black",
  pink: "Pink",
  yellow: "Yellow",
  green: "Green",
}

const STAGING_POST_PLACE: Record<PoiCategory, string> = {
  tower: "church with a tower",
  spire: "church with a spire",
  phone: "telephone box",
  school: "school",
  pub: "public house",
}

function isPoiCategory(value: string): value is PoiCategory {
  return value in STAGING_POST_PLACE
}

interface TokenCollectedDialogProps {
  collection: TokenCollection | null
  onClose: () => void
}

export default function TokenCollectedDialog({ collection, onClose }: TokenCollectedDialogProps) {
  const iconSvgs = useCategoryIconSvgs()
  if (!collection) return null

  const hex = TOKEN_HEX[collection.colour] ?? "#374151"
  const colourLabel = TOKEN_LABEL[collection.colour] ?? collection.colour
  const category = isPoiCategory(collection.category) ? collection.category : null
  const place = category ? STAGING_POST_PLACE[category] : null
  const iconHtml = category ? colouredSvg(iconSvgs[category], POI_COLOURS[category], 64) : null

  return (
    <Dialog open={true} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="w-[92vw] max-w-sm rounded-2xl bg-card text-center">
        <DialogHeader>
          <DialogTitle className="text-xl">You collected a {colourLabel.toLowerCase()} token</DialogTitle>
          <DialogDescription>
            {place ? `You passed through the staging post at the ${place}.` : "You passed through a staging post."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3 py-4">
          <div className="relative flex items-center justify-center" style={{ width: 96, height: 96 }}>
            {iconHtml ? (
              <span
                className="flex items-center justify-center rounded-2xl bg-white shadow-md p-3"
                dangerouslySetInnerHTML={{ __html: iconHtml }}
              />
            ) : null}
            <div
              className="absolute rounded-full border-2 border-white shadow-lg"
              style={{
                width: iconHtml ? 36 : 80,
                height: iconHtml ? 36 : 80,
                right: iconHtml ? -4 : 8,
                bottom: iconHtml ? -4 : 8,
                background: `radial-gradient(circle at 35% 35%, ${hex}cc, ${hex})`,
                boxShadow: `0 4px 12px ${hex}66, inset 0 -3px 6px rgba(0,0,0,0.25), inset 0 3px 6px rgba(255,255,255,0.2)`,
              }}
              title={`${colourLabel} token`}
            />
          </div>

          <div>
            <p className="text-sm font-semibold">
              {colourLabel} token
            </p>
            {collection.poiName && (
              <p className="text-xs text-muted-foreground mt-0.5">{collection.poiName}</p>
            )}
          </div>
        </div>

        <Button className="w-full" onClick={onClose}>
          Continue
        </Button>
      </DialogContent>
    </Dialog>
  )
}

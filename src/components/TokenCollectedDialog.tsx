"use client"

import { Check } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { type Post, postId } from "@/lib/race"
import { pluraliseWithCount } from "@/lib/utils"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"
import { TokenRow } from "./PostToken"

export default function TokenCollectedDialog({ posts, onClose }: { posts: Post[]; onClose: () => void }) {
  const icons = useCategoryIconSvgs()

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[92dvh] w-[92vw] max-w-sm flex-col gap-0 overflow-hidden rounded-[22px] border-0 bg-card p-0 [&>button]:top-3 [&>button]:right-3 [&>button]:rounded-full [&>button]:p-2">
        <DialogHeader className="shrink-0 space-y-0 border-b bg-primary/5 px-5 py-4 text-left">
          <DialogTitle className="flex items-center gap-2.5 pr-6 text-lg font-extrabold tracking-tight">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={17} strokeWidth={3} /></span>
            {pluraliseWithCount(posts.length, "token")} collected
          </DialogTitle>
          <DialogDescription className="sr-only">Staging posts visited on this drive</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-1 overflow-y-auto overscroll-contain px-5 py-3">
          {posts.map(post => (
            <TokenRow key={postId(post)} category={post.category} name={post.name} icon={icons[post.category]} held={false} />
          ))}
        </div>
        <div className="px-5 pb-5">
          <Button className="h-11 w-full rounded-xl" onClick={onClose}>Continue</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

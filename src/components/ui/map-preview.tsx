import Image from "next/image"

export function MapPreviewHeader({ height = "h-28 sm:h-36" }: { height?: string }) {
  return (
    <div className={`relative ${height} overflow-hidden bg-os-purple text-white`}>
      <Image src="/oscillation-coast.webp" alt="" fill className="object-cover object-[70%_48%]" />
      <div className="absolute inset-0 flex flex-col items-start justify-center bg-linear-to-r from-os-purple via-os-purple/55 to-transparent px-6">
        <Image src="/favicon.ico" alt="OS" width={38} height={38} className="rounded-lg bg-white px-1" unoptimized />
        <span className="text-3xl font-black tracking-[-0.048em] sm:text-4xl">Oscillation<span className="text-os-pink">.</span></span>
      </div>
    </div>
  )
}

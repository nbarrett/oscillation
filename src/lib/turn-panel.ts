export type Point = { x: number; y: number }
type Box = Point & { width: number; height: number }

interface PanelLayout {
  map: { width: number; height: number; top: number }
  panel: { width: number; height: number }
  car: Point
  carSize: number
  route: Point[]
  chat: Box | null
  manual: Point | null
}

export function turnPanelPosition({ map, panel, car, carSize, route, chat, manual }: PanelLayout) {
  const { width, height } = panel
  const right = map.width - width - 8
  const bottom = map.height - height - 32
  const bound = ({ x, y }: Point) => ({
    x: Math.round(Math.max(8, Math.min(x, right))),
    y: Math.round(Math.max(map.top, Math.min(y, bottom))),
  })
  if (manual) return bound(manual)

  const center = car.x - width / 2
  const middle = car.y - carSize * 0.3 - height / 2
  const side = carSize * 0.6 + 18
  const firstRow = route.reduce((top, p) => Math.min(top, p.y), map.height)
  const lastRow = route.reduce((bottom, p) => Math.max(bottom, p.y), 0)
  const candidates = [
    ...(route.length ? [{ x: center, y: firstRow - height - 52 }, { x: center, y: lastRow + 38 }] : []),
    ...(chat ? [{ x: center, y: chat.y - height - 8 }] : []),
    { x: center, y: 76 },
    { x: center, y: car.y + 26 },
    { x: center, y: car.y - carSize * 0.7 - height - 22 },
    { x: car.x + side, y: middle },
    { x: car.x - width - side, y: middle },
    { x: center, y: map.top },
    { x: center, y: bottom },
    { x: 8, y: middle },
    { x: right, y: middle },
  ].map(bound)

  function score({ x, y }: Point) {
    const overlaps = (box: Box) => x + width > box.x && x < box.x + box.width && y + height > box.y && y < box.y + box.height
    const coversCar = overlaps({ x: car.x - side + 6, y: car.y - carSize * 0.7 - 12, width: side * 2 - 12, height: carSize * 0.7 + 28 })
    const covered = route.filter(p => p.x > x - 38 && p.x < x + width + 28 && p.y > y - 28 && p.y < y + height + 46)
    const belowOnPhone = map.width < 540 && y > car.y
    const distance = Math.hypot(center - x, middle - y) + (belowOnPhone ? height / 2 : 0)
    const coversTools = (x < 160 && y < 72) || (chat && overlaps(chat))
    return distance + covered.length * 1000 + (coversCar ? 100000 : 0) + (coversTools ? 200000 : 0)
  }

  return candidates.map(point => ({ point, score: score(point) })).sort((a, b) => a.score - b.score)[0].point
}

export function spreadBadges(points: Point[], size: number): Point[] {
  const placed: Point[] = []
  const free = ({ x, y }: Point) => placed.every(p => Math.hypot(p.x - x, p.y - y) >= size)
  for (const point of points) {
    let spot = point
    for (let ring = 1; !free(spot) && ring < 12; ring++) {
      const candidates = Array.from({ length: 12 }, (_, i) => ({
        x: point.x + Math.cos(i * Math.PI / 6) * size * ring * 0.6,
        y: point.y + Math.sin(i * Math.PI / 6) * size * ring * 0.6,
      }))
      spot = candidates.find(free) ?? spot
    }
    placed.push(spot)
  }
  return placed
}

export function landingOptions(targets: string[], index: number) {
  const options = new Map<string, number>()
  targets.forEach((key, i) => {
    if (!options.has(key)) options.set(key, i)
  })
  const selected = targets[index]
  if (selected) {
    options.delete(selected)
    options.set(selected, index)
  }
  return options
}

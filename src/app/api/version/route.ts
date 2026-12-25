import { randomUUID } from "node:crypto"

export const dynamic = "force-static"

const version = process.env.NODE_ENV === "production" ? randomUUID() : "development"

export function GET() {
  return Response.json({ version })
}

-- CreateTable
CREATE TABLE "os_tile_cache" (
    "id" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "features" BYTEA NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "os_tile_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "os_tile_cache_cacheKey_key" ON "os_tile_cache"("cacheKey");

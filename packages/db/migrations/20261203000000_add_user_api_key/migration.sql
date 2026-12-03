-- Personal API key: additive, every existing user starts without a key.
-- AlterTable
ALTER TABLE "users" ADD COLUMN "apiKeyHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_apiKeyHash_key" ON "users"("apiKeyHash");

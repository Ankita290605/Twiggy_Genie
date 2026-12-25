-- CreateEnum
CREATE TYPE "UserDiet" AS ENUM ('veg', 'nonveg', 'jain', 'eggetarian');

-- CreateEnum
CREATE TYPE "DishVegType" AS ENUM ('veg', 'egg', 'nonveg');

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('standard', 'eval');

-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('user', 'city_default');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "account_type" "AccountType" NOT NULL DEFAULT 'standard',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_eval_no_login_chk" CHECK ("account_type" = 'standard' OR "password_hash" = '!disabled:eval')
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "user_id" UUID NOT NULL,
    "delivery_address" VARCHAR(500),
    "city" VARCHAR(64),
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "location_source" "LocationSource",
    "diet" "UserDiet" NOT NULL DEFAULT 'veg',
    "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "default_budget" DECIMAL(10,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "user_profiles_budget_chk" CHECK ("default_budget" IS NULL OR "default_budget" >= 0),
    CONSTRAINT "user_profiles_lat_chk" CHECK ("latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90)),
    CONSTRAINT "user_profiles_lng_chk" CHECK ("longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180)),
    CONSTRAINT "user_profiles_coords_pair_chk" CHECK (("latitude" IS NULL) = ("longitude" IS NULL))
);

-- CreateTable
CREATE TABLE "restaurants" (
    "id" VARCHAR(16) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "city" VARCHAR(64) NOT NULL,
    "cuisine" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "lat" DECIMAL(9,6) NOT NULL,
    "lng" DECIMAL(9,6) NOT NULL,
    "rating" DECIMAL(2,1) NOT NULL,
    "open_hours" VARCHAR(32) NOT NULL,
    "is_open" BOOLEAN NOT NULL,
    "price_band" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "restaurants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "restaurants_lat_chk" CHECK ("lat" >= -90 AND "lat" <= 90),
    CONSTRAINT "restaurants_lng_chk" CHECK ("lng" >= -180 AND "lng" <= 180),
    CONSTRAINT "restaurants_rating_chk" CHECK ("rating" >= 0 AND "rating" <= 5),
    CONSTRAINT "restaurants_price_band_chk" CHECK ("price_band" BETWEEN 1 AND 4)
);

-- CreateTable
CREATE TABLE "dishes" (
    "id" VARCHAR(16) NOT NULL,
    "restaurant_id" VARCHAR(16) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "veg_type" "DishVegType" NOT NULL,
    "jain_friendly" BOOLEAN NOT NULL,
    "spice_level" INTEGER NOT NULL,
    "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "price" DECIMAL(10,2) NOT NULL,
    "prep_minutes" INTEGER NOT NULL,
    "rating" DECIMAL(2,1) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dishes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dishes_spice_level_chk" CHECK ("spice_level" BETWEEN 0 AND 5),
    CONSTRAINT "dishes_price_chk" CHECK ("price" >= 0),
    CONSTRAINT "dishes_prep_minutes_chk" CHECK ("prep_minutes" > 0),
    CONSTRAINT "dishes_rating_chk" CHECK ("rating" >= 0 AND "rating" <= 5)
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_account_type_idx" ON "users"("account_type");

-- CreateIndex
CREATE INDEX "user_profiles_city_idx" ON "user_profiles"("city");

-- CreateIndex
CREATE INDEX "user_profiles_diet_idx" ON "user_profiles"("diet");

-- CreateIndex
CREATE INDEX "restaurants_city_idx" ON "restaurants"("city");

-- CreateIndex
CREATE INDEX "restaurants_cuisine_idx" ON "restaurants"("cuisine");

-- CreateIndex
CREATE INDEX "restaurants_is_open_idx" ON "restaurants"("is_open");

-- CreateIndex
CREATE INDEX "restaurants_city_is_open_idx" ON "restaurants"("city", "is_open");

-- CreateIndex
CREATE INDEX "dishes_restaurant_id_idx" ON "dishes"("restaurant_id");

-- CreateIndex
CREATE INDEX "dishes_veg_type_idx" ON "dishes"("veg_type");

-- CreateIndex
CREATE INDEX "dishes_price_idx" ON "dishes"("price");

-- CreateIndex
CREATE INDEX "dishes_restaurant_id_veg_type_idx" ON "dishes"("restaurant_id", "veg_type");

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

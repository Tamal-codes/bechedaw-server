# Bechedaw.com – Server (API)

Express and MongoDB REST API for **Bechedaw.com**, a community marketplace where people buy and sell pre-owned goods.

**Live API:** https://bechedaw-server-iota.vercel.app
**Live website:** https://bechedaw-client-fmkv.vercel.app
**Client repository:** https://github.com/Tamal-codes/bechedaw-client

## Purpose

Bechedaw.com replaces scattered social media buy and sell groups with one verified, searchable marketplace. This server handles authentication checks, role based access, listings, orders, Stripe payments, reviews, notifications, analytics and the AI shopping assistant.

## Key features

- Role based access control for **Admin, Seller and Buyer** using BetterAuth JWT verification (JWKS) on every protected route
- Seller approval flow (register as seller or apply later) with admin review and notifications
- Listing moderation: pending, approved, rejected, featured, sold, removed
- **Advanced search**: text search, category, price range, condition, location, sorting and pagination, all handled by MongoDB queries
- **Stripe payments**: amount always read from the database, server side verification, unique transaction IDs, duplicate payment protection, admin refunds
- Orders with a full timeline (pending, confirmed, shipped, delivered, cancelled, refunded)
- Reviews only for delivered orders, one review per order
- **MongoDB aggregation pipelines** for the user, seller and admin dashboards
- **Bechedaw Assistant** (Google Gemini) that recommends real listings and never invents data
- Notifications for approvals, orders and payments, plus rate limiting on the AI endpoint

## Test credentials

| Role | Email | Password |
|---|---|---|
| Admin | ADMIN_EMAIL | ADMIN_PASSWORD |
| Seller (approved) | SELLER_EMAIL | SELLER_PASSWORD |
| Buyer | BUYER_EMAIL | BUYER_PASSWORD |

Stripe test card: `4242 4242 4242 4242`, any future date, any CVC.

## npm packages used

**Dependencies:** express, cors, dotenv, mongodb, jose, stripe
**Dev dependencies:** nodemon

## Project structure

```
modules/      feature folders (users, listings, orders, payments, reviews, stats, ai, admin ...)
middlewares/  verifyJWT, verifyRole, verifyApprovedSeller, rateLimit, errorHandler
config/       database connection
routes/       central route registration
utils/        helpers
```

## Environment variables

Create a `.env` file (never commit it):

```
PORT=5000
MONGODB_URI=
DB_NAME=bechedaw
CLIENT_URLS=
CLIENT_URL=
BETTER_AUTH_URL=
SERVER_PUBLIC_URL=
STRIPE_SECRET_KEY=
USD_TO_BDT_RATE=120
GEMINI_API_KEY=
GEMINI_MODEL=
```

## Run locally

```
npm install
npm run dev
```
# Accounts API

## Setup
- Install dependencies: `npm install`
-  set `MONGODB_URI`/`MONGODB_DB`

## Run
- Dev: `npm run dev`

## Routes
- `POST /accounts` — create account (name, scope)
- `PUT /accounts/:id` — update account (name, scope)
- `GET /accounts/stats` — counts per scope

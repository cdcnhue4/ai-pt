<div align="center">

# 🏋️ AI PT

**An AI personal trainer for people who train on their own.**

It builds a training plan around your body and equipment, guides you through each workout set by set, plans Vietnamese meals that fit your calorie and protein targets, tracks your progress, and gives you a coach to chat with that can change the plan itself.

[**Live demo →**](https://ai-pt-theta.vercel.app)

![Next.js](https://img.shields.io/badge/Next.js_16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle_ORM-C5F74F?logo=drizzle&logoColor=black)
![Vercel AI SDK](https://img.shields.io/badge/Vercel_AI_SDK-000000?logo=vercel&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-8E75B2?logo=googlegemini&logoColor=white)

</div>

> The app's interface is in Vietnamese. The code, comments and commit history are in English.

---

## ✨ Features

| | |
|---|---|
| 🧭 **Onboarding** | A 4-step form covering goal, experience, available equipment, training days and session length. |
| 📅 **AI-generated plans** | The AI designs one template week from a pre-filtered exercise library. Code checks the answer and expands it into a 4-week block with progressive overload and a deload week. |
| 🏃 **Workout mode** | Log every set, use a rest timer, and get a weight/rep suggestion based on your last session. A summary is shown at the end. |
| 🍜 **Vietnamese nutrition** | A food diary, daily calorie and macro targets, 1- or 7-day meal plans, and a "What should I eat today?" helper that handles requests like *"40k VND left for dinner, no chicken"*. Allergies and diet rules are always respected. |
| 📈 **Progress** | Weekly training volume, body-weight trend and a progress chart for each exercise. |
| 💬 **AI Coach** | A streaming chat that knows your profile, plan and recent workouts. It can use tools to edit the training plan, log body weight, suggest meals, swap planned meals and summarise your week of eating. Changes to your food diary need your confirmation first. |
| 📚 **Curated data** | 876 exercises with images from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), translated into Vietnamese by an AI batch job. 66 Vietnamese dishes built from recipes over 124 ingredients sourced from USDA FoodData Central. |
| 🌗 **Light / dark theme** | The chosen theme is stored and applied before the first paint, so the page never flashes the wrong theme. |

## 🧠 Engineering highlights

**One AI call per plan.** The model writes a single template week, and `progression.ts` turns it into four weeks with plain rules:

```
week 1  template as designed
week 2  +1 rep at both ends of the range
week 3  +1 rep, +1 set on the first two compound lifts of each day
week 4  deload: one set fewer, back to template reps
```

**Built to run on free AI tiers.**
- Every AI call goes through one module, which tries a chain of models in order (several Gemini models, then Groq) and moves to the next one when a model errors, runs out of quota or hangs.
- Models are configured through environment variables, so changing provider needs no code changes.
- A per-user daily quota (`ai_usage` table, atomic upsert) stops one user from using up the shared quota.
- Anything that can be calculated (calorie and macro targets, set/rep progression, the next session's weight suggestion, exercise filtering) never calls the AI.

**The AI never makes up nutrition numbers.** For meal plans, the model only picks dish IDs from a list that has already been filtered for allergies and diet, and writes a short reason for each pick. Portions, calories, protein and price are all calculated by code, and every pick is checked again. If the AI fails or runs out of quota, a rule-based planner takes over. Calorie targets use the Mifflin–St Jeor equation and the ISSN protein guidelines, with safety limits for users under 18 or with health conditions.

**Dish nutrition comes from recipes, not typed-in numbers.** Each dish is a recipe of cooked ingredients in grams, and its nutrition is computed from the USDA values for those ingredients. Every assumption is written down, and the UI labels these values as estimates.

**AI output is never trusted.** Plans are checked against a Zod schema and the exercise library before they are saved. Every tool argument the coach sends is checked again on the server before it touches the database.

**Locked-down data access.** All reads and writes happen server-side through Drizzle. Row Level Security is on for every table with no policies, so Supabase's public REST API exposes nothing.

**Tested where it matters.**
- Unit tests (`node:test`) cover the pure nutrition code: targets, portions, allergy rules, the meal planner, AI output validation and the food dataset.
- `npm run test:db` checks user isolation, duplicate-write protection and allergy handling against a real database.
- `npm run smoke` signs in as a seeded test user and loads every page, locally or against production. This catches runtime render errors that typecheck and build miss.

## 🏗️ Architecture

```mermaid
flowchart LR
    U[Browser] --> N[Next.js 16 App Router<br/>Server Components + Server Actions]
    N --> D[(Supabase Postgres<br/>via Drizzle ORM)]
    N --> A[Supabase Auth]
    N --> M{AI model chain}
    M --> G1[Gemini 3.6 Flash]
    M -.fallback.-> G2[Gemini 3.5 Flash / Lite]
    M -.fallback.-> Q[Groq gpt-oss-120b]
```

The app is deployed on Vercel in the Mumbai region, close to the Supabase database in Singapore.

<details>
<summary><b>Project structure</b></summary>

```
src/
  proxy.ts               Supabase session refresh on every request (Next 16's renamed middleware)
  app/
    (auth)/              sign in / sign up (email + password)
    (app)/onboarding/    4-step profile form, then plan generation
    (app)/plan/          weekly plan view, regenerate
    (app)/workout/       set logging, rest timer, summary
    (app)/progress/      volume, body weight, per-exercise charts
    (app)/coach/         AI Coach chat UI
    (app)/nutrition/     diary, add food, meal plans, "what to eat", history, targets
    (app)/profile/       profile, theme, sign out
    api/coach/           streaming coach endpoint with plan-editing tools
  lib/
    ai/models.ts         model chain with fallback and timeouts
    ai/quota.ts          per-user daily AI limits
    plans/generate.ts    filter exercises → prompt → validate → save
    plans/progression.ts template week → 4-week block
    plans/edit.ts        validated swaps and set/rep edits for the coach
    workouts/suggest.ts  rule-based "what to lift today"
    nutrition/           targets, portions, allergy rules, meal planner (pure + unit-tested)
    coach/               context-aware system prompt, training and nutrition tools
    db/schema.ts         Drizzle schema (16 tables)
scripts/                 seeding, translation, AI checks, smoke tests
data/foods/              Vietnamese dishes + USDA ingredients (see its README)
drizzle/                 SQL migrations
```

</details>

## 🚀 Getting started

**Requirements:** Node.js 20+, a [Supabase](https://supabase.com) project, and a [Gemini API key](https://aistudio.google.com/apikey). A [Groq key](https://console.groq.com/keys) is optional and acts as a fallback. All of them have free tiers.

```bash
git clone https://github.com/cdcnhue4/ai-pt.git
cd ai-pt
npm install

cp .env.example .env.local   # fill in Supabase URLs/keys and AI keys

npm run db:migrate           # create the tables
npm run db:seed              # load the exercise library
npm run db:seed-foods        # load the Vietnamese food library
npm run ai:ping              # check that each configured model responds

npm run dev                  # http://localhost:3000
```

<details>
<summary><b>All scripts</b></summary>

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run check` | Typecheck + lint |
| `npm test` | Unit tests |
| `npm run test:db` | Nutrition integration checks on the configured DB (creates and deletes 2 temp profiles, no AI calls) |
| `npm run db:generate` | Generate a migration after editing `src/lib/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:studio` | Browse the database in Drizzle Studio |
| `npm run db:seed` | (Re)load the exercise library with translations. Safe to re-run |
| `npm run db:seed-foods` | (Re)load dishes and ingredients from `data/foods/*.json`. Safe to re-run |
| `npm run db:translate` | Translate any untranslated exercises with AI. Resumable |
| `npm run ai:ping` | Send a test call to each model in `AI_MODELS` |
| `npm run plan:try` | Generate and delete a sample plan, for testing prompt changes |
| `npm run coach:try -- "message"` | Send one message to the coach as the test user |
| `npm run smoke:seed` | Create or reset the test account with sample data (no AI calls) |
| `npm run smoke [-- url]` | Sign in and load every page; fails on crashes or missing content |

</details>

## 📝 Notes

- Exercise data: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain). Ingredient data: [USDA FoodData Central](https://fdc.nal.usda.gov), SR Legacy (public domain).
- Dish nutrition and prices (Hanoi / Ho Chi Minh City, 2026) are estimates. Cooking methods and portion sizes vary.

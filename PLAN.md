# BookHop: build plan

Stack: Next.js 16 (App Router, TypeScript), Amplify Gen 3 (`aws amplifygen3`) with its Postgres backend and sign-in,
an `s3` integration for photos, and a `bedrock` integration for the assistant. Preview deploys only; production waits for an explicit yes.

## Design: matching the prototype exactly
- Copy the prototype's CSS without changes, split by area into `styles/` (tokens, base, tabbar, sheets, map, shelf, editor, chat).
  The light and dark CSS variables, the Inter/Newsreader fonts (`next/font`), the safe-area insets and the iOS tab bar stay as they are.
- Rebuild each screen as a React component that outputs the same markup and class names as the prototype. Port the icons (`icon()`),
  the drawn portraits and the cover art as small modules.
- The sheet system (draggable, with a history stack, push/back) becomes one `<Sheet>` component plus a `useSheet()` context.
  The Explore "Nearby" sheet uses the same drag logic, kept in a `useSheetDrag` hook.

## App structure
```
app/
  (auth)/sign-in, (auth)/onboarding        face check → name → DOB 18+ → photo → terms → interests (max 4)
  (app)/layout.tsx                          tab bar + sheet host + theme
  (app)/explore    (app)/shelf    (app)/requests    (app)/profile    (app)/settings
  (app)/articles/[id], (app)/articles/new  reading view, editor, drafts
  api/assistant/route.ts                    Bedrock with tools (server only)
  api/upload/route.ts                       presigned S3 PUT (server only, signed-in users only)
components/  map/, sheets/, shelf/, reader/, requests/, articles/, assistant/, ui/
lib/         backend client (createClient), geo (haversine, km filter), openlibrary, speech (voice in/out)
migrations/  SQL files, each with its grants, RLS and policies
seed/        sample readers, libraries, books, quotes and articles from the prototype
```

## Data (Postgres, `public` schema, RLS on every table)
| Table | Owner can | Other signed-in users see |
|---|---|---|
| `profiles` (display name, photo, bio, job, links, interests, spot_name, spot_lat/lng, verified) | read and write own row | the public profile, meeting spot name and its location |
| `profiles_private` (first/last name, DOB with an 18+ check, accepted terms at) | read and write own row | nothing |
| `books` (Open Library key, title, author, cover, category) | insert | everything (shared catalogue) |
| `shelf` (user, book, status: finished, reading, will, interested) | full control of own rows | only rows with status finished or reading |
| `quotes` (user, book, text) | own rows | all |
| `follows` (follower, followee) | insert or delete own | all (for counts) |
| `requests` (from, to, book, type: borrow or exchange, status: asked, accepted, on_the_way, done, declined) | the requester creates; both people update the status | only the two people involved |
| `messages` (request, sender, body) | both people involved | nobody else |
| `articles` (author, title, subtitle, cover key, html, book, published_at) | own rows, drafts included | published only |
| `places` (libraries) and `partner_applications` (library or ebook site) | applicants insert and read their own applications | approved partners only (map pins and the Ebooks tab) |

- Live GPS is never requested or stored. The only location saved is the meeting spot the user picks by searching (Google Places).
  Distances (5/50/100 km) are measured from that spot, with a haversine function in SQL. PostGIS isn't available on the local stack, so I'm not using it.
- Article HTML is cleaned on the server with the prototype's `cleanHTML` allow-list before it's saved.
- Seed data: the 9 sample readers (r1–r9), 2 libraries, 3 ebook sites, the quotes and the 2 sample articles, created as real backend users through the admin SDK.

## AI assistant (`/api/assistant`)
Bedrock through the Vercel AI SDK, with tools that run as the signed-in user, so RLS applies to everything they touch:
`searchNearbyBooks(query?, category?)` (limited to the user's radius), `recommend()` (based on the user's interests),
`summarize(book)` (Open Library description, then the model), `listPendingRequests()`, and `respondToRequest(id, accept|decline)`.
`respondToRequest` returns a "confirm" card first. The change only happens when the user taps Yes, which calls the requests API directly.
The model never changes a request on its own. Voice input and output stay in the browser (Web Speech API), as in the prototype.
The route requires sign-in, because a public preview URL that calls Bedrock would be billed to your account.

## Steps (each one runs locally with `aws amplifygen3 local run` before I start the next)
1. Scaffold: Next.js, `amplify.jsonc` (`local init --type fullstack`), the design tokens and the app shell with the tab bar. Commit.
2. Auth and onboarding: email/password and Google; the onboarding flow; `profiles` and `profiles_private` migrations.
3. Explore: Google Map, pins, the Nearby sheet, the meeting-spot search, the km filter, the reader profile sheet, Follow.
4. Shelf: the four tabs, Open Library search with covers, swipe right to mark as read and swipe left to remove.
5. Requests: ask to borrow or exchange, the status flow, chat (polled, because the backend has no realtime), the directions link.
6. Articles: the editor, cover and photos uploaded to S3, drafts, the reading view.
7. Profile and Settings: stats, Following, quotes, articles, theme (light, dark, automatic).
8. Partners: the application form, then library pins and the Ebooks tab.
9. AI assistant: the Bedrock integration, tools, confirmations and voice.
10. Seed data, README (setup, env vars, costs), `npm run build`, then a deploy to **preview**.

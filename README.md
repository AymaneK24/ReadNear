# ReadNear

**Find books near you. Borrow them, swap them, meet the people who loved them.**

ReadNear is a web app for passing books on: you see what readers around you have finished, ask to borrow or swap,
agree on a public meeting spot, and meet. Built with the AWS Agent Toolkit (Amplify skill) and deployed on
**AWS Amplify Gen 3**.

- **Live app:** https://readnear.amplify.app
- **Demo video (2:25):** https://www.youtube.com/watch?v=mzE-uGUaM-4
- **Article:** ARTICLE_LINK
- **Category:** #daily-life-enhancement

| Explore the map | A reader's shelf |
|---|---|
| ![Explore map with nearby readers in Rabat](docs/screenshots/app-explore-map.jpg) | ![Nour's profile with the books she has read](docs/screenshots/app-reader-profile.jpg) |

## Built with the AWS Agent Toolkit

The Amplify skill was installed with the AWS Agent Toolkit and used by the coding agent (Claude Code) to plan,
build and deploy the app:

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
```

![The aws-amplify skill installed with the Agent Toolkit](docs/screenshots/agent-toolkit-amplify-skill.png)
![Claude Code loading the aws-amplify skill to build ReadNear](docs/screenshots/claude-code-amplify-skill.png)

## Deployed on Amplify (free tier)

Production runs at https://readnear.amplify.app, deployed with `aws amplifygen3 deploy -e production`. The account
is on the AWS free plan: this month's cost is $0.00, covered by free-tier credits.

![Amplify console: production deployment live](docs/screenshots/amplify-console-production.png)
![Amplify app view: production and preview environments](docs/screenshots/amplify-app-view.png)
![Billing: free plan, $0.00 month to date](docs/screenshots/billing-free-plan.png)

## What's inside

A Next.js (App Router, TypeScript) web app on AWS Amplify Gen 3, with its Postgres backend and sign-in, built from an HTML
prototype (kept locally, not in the repository) with the same colours, fonts, spacing, iOS tab bar and sheets.

| Feature | Where |
|---|---|
| Sign-in (email/password, Google), onboarding (photo face check, kept on the device, name, 18+ date of birth, photo, terms, up to 4 interests) | `app/(auth)/`, `components/onboarding/` |
| Explore: map (MapLibre + OpenFreeMap, free, no key), reader and library pins, draggable "Nearby" sheet, 5/50/100 km from your meeting spot | `app/(app)/explore/`, `components/explore/` |
| Reader profile: books read, quote kept, articles, Follow, ask to borrow or exchange | `components/explore/ReaderSheet.tsx` |
| Requests: asked → accepted → on the way → done, chat, directions link, email notifications | `app/(app)/requests/`, `app/api/notify/` |
| Shelf: Finished, Reading, Will have, Interested; Open Library search with covers; swipe right = read, left = remove | `app/(app)/shelf/`, `components/shelf/` |
| Articles: rich-text editor, cover photo and photos in S3, drafts, reading view | `components/articles/`, `app/(app)/articles/`, `app/api/upload/`, `app/api/media/` |
| Profile, Following, Settings, light/dark/automatic theme | `app/(app)/profile/` |
| Partners: libraries (map pin) and ebook websites (Ebooks tab) apply to be listed | `app/(app)/partners/`, `app/(app)/ebooks/` |
| Book assistant (Amazon Bedrock or Groq, with a no-AI fallback): nearby books within your distance, ideas from your interests, summaries, accept/decline after you confirm, English/French/Arabic, voice in/out | `app/api/assistant/`, `components/assistant/` |

## Privacy and data rules

All data lives in Postgres tables created by the SQL files in `migrations/`. Every table has
row-level security, so the rules hold whatever a client sends:

- Users can only change their own rows.
- Other signed-in users see a reader's **public profile** (`profiles`), their **Finished and Reading shelf**
  rows, their **meeting spot name and location**, published articles and kept quotes.
- **Private** (owner only): legal name, date of birth, terms acceptance and face-check time (`profiles_private`),
  "Will have" and "Interested" shelf rows, drafts.
- Requests and their chat are visible only to the two people involved; a request's status can only move
  along the flow, by the right person (a database trigger enforces it).
- Under-18 dates of birth are refused by the database, not only the form.
- **Live GPS is never requested or stored.** Users pick a public meeting spot by search; every distance
  (`nearby()`, `nearby_books()`) is measured between meeting spots.
- Partner applications arrive as `pending`; contact emails are never readable through the Data API.

`scripts/check-app.mjs` checks these rules end to end (30 checks) with throwaway users.

## Run it locally

Prerequisites: Node.js 22.12+, Docker running, AWS CLI v2 (latest), AWS credentials (`aws login`).

```bash
npm install
cp .env.example .env.local        # then fill in the values (see below)
aws amplifygen3 local run         # starts Postgres + auth + Data API (port 3001) and Next.js (port 3000)
```

Open http://localhost:3000, create an account and pick a meeting spot. The app starts empty: readers are real
accounts, and libraries/ebook sites are added as described in "Adding real content".

`local stop` stops the stack and keeps the data. Emails sent by the local backend (password reset) land in
Mailpit at http://localhost:8025.

Schema changes: `aws amplifygen3 local migration create --description "..."`, write the SQL (with grants,
RLS and policies), `aws amplifygen3 local migration apply`, then
`aws amplifygen3 local gen-types --output-file lib/db.types.ts`. Never edit an applied migration.

Check the rules: `AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local CHECK_PASSWORD="$(openssl rand -base64 18)" node scripts/check-app.mjs`, then delete the three `test user:` emails it prints with `aws amplifygen3 local backend user delete --email <email> --yes`.

## Environment variables

| Name | Where it's used | Local (`.env.local`) | Deployed |
|---|---|---|---|
| `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | browser + server: backend URL and the publishable (client-safe) key | set by `local run` | set by every deployment |
| `BUCKET_NAME`, `BUCKET_REGION` | server: photo bucket | the bucket name, `eu-north-1` | `s3` integration `bookhop_media` |
| `BEDROCK_REGION`, `BEDROCK_MODEL_ID` / `AI_MODEL_ID` | server: assistant model | `eu-north-1`, `eu.anthropic.claude-haiku-5-5` | `bedrock` integration `bookhop_ai` (pins the model) |
| `GROQ_API_KEY` (secret), `GROQ_MODEL` | server: assistant model on Groq; when the key is set it is used instead of Bedrock | your key | `var set GROQ_API_KEY --secret -e preview` |
| `NOTIFY_FROM_EMAIL`, `SES_REGION` | server: sender of request emails (Amazon SES). Empty = no emails | a verified SES address | see "Email notifications" |
| `APP_URL` | server: link in emails | `http://localhost:3000` | the site URL |

Nothing secret goes in a `NEXT_PUBLIC_*` variable. `.env.local` is gitignored and never deployed.

## AWS setup (already done for this account)

Region: **eu-north-1** (Stockholm): the account's organization allows Amplify Gen 3 only there.

```bash
aws amplifygen3 create --region eu-north-1
aws s3api create-bucket --bucket bookhop-media-<account-id>-eun1 --region eu-north-1 \
  --create-bucket-configuration LocationConstraint=eu-north-1          # private, public access blocked, HTTPS-only policy
aws amplifygen3 integration connect s3 --name bookhop_media --id bookhop-media-<account-id>-eun1 --env preview --region eu-north-1
aws amplifygen3 integration connect bedrock --name bookhop_ai --env preview --region eu-north-1 \
  --arn arn:aws:bedrock:eu-north-1:<account-id>:inference-profile/eu.anthropic.claude-haiku-5-5
aws amplifygen3 deploy --env preview --region eu-north-1
```

Integrations give the deployed server code least-privilege access to just that bucket and that model.
Production: the same `var set` / `integration connect` with `-e production`, then
`aws amplifygen3 deploy -e production` **only after checking preview**.

### Google sign-in

The code is ready (`auth.signIn.social({ provider: "google" })`); it needs an OAuth client:

1. Google Cloud console → APIs & Services → Credentials → Create OAuth client ID (Web application).
2. Authorized redirect URIs (the **backend** URL, not the site URL; `aws amplifygen3 backend info -e <env> --region eu-north-1` prints it):
   - `http://localhost:3001/auth/callback/google` (local)
   - `https://source-upload-f3892a--bookhop.backend.amplify.app/auth/callback/google` (preview)
   - production: its backend URL exists after the first production deploy.
3. Add to `amplify.jsonc` inside `backend.auth`:
   ```jsonc
   "socialProviders": { "google": { "clientId": "<id>.apps.googleusercontent.com", "clientSecret": "${env:GOOGLE_CLIENT_SECRET}" } }
   ```
4. Local: add `GOOGLE_CLIENT_SECRET=...` to `.secrets/client_secrets.env`, then `aws amplifygen3 local run`.
   Deployed: `printf %s "$SECRET" | aws amplifygen3 var set GOOGLE_CLIENT_SECRET --secret --scope BACKEND --env preview`, then deploy.

Until then the Google button says Google sign-in isn't set up and email sign-in works.

### Email notifications (Amazon SES)

The server emails the other person when a request is asked, accepted, declined, on the way, done, or gets a
message (`app/api/notify`). Setup:

- Register the sender address in SES (eu-north-1) and click the verification link sent to it.
- New SES accounts are in the **sandbox**: they only deliver to verified addresses. Request production access
  in the SES console to email every user. For good deliverability use an address on your own domain
  (verify the domain with DKIM) rather than a Gmail address.
- Locally it works with your own AWS credentials. Deployed, SES needs a `custom` integration, which requires the
  environment in `full` role-permissions mode (the role then has `PowerUserAccess`; narrow it with
  `env edit --role-arn`). That is a security decision, so it's not enabled yet.

### Adding real content (libraries, ebook websites, books)

The database starts with no sample data. Readers sign up in the app. Libraries and ebook websites either
apply in the app (from the map or Settings; applications arrive as `pending` for an admin to review) or you add
them yourself with SQL:

1. Edit `content/seed.sql` (a commented template: uncomment and fill in the examples; keep the
   `on conflict do nothing` / `where not exists` guards so it can run twice).
2. Run it: `aws amplifygen3 local backend seed --file content/seed.sql` (local) or
   `aws amplifygen3 backend seed --file content/seed.sql --env preview --region eu-north-1`.
3. Check: `aws amplifygen3 db query --env preview --region eu-north-1 "select id, kind, name, status from public.partners"`.

A library needs `lat`/`lng` to get a map pin and `status = 'approved'` to be visible; `partner_books` lists the
books it holds. Book covers must be `https://covers.openlibrary.org/...` URLs.

### Approving a partner

Libraries and ebook websites apply from the map ("Add it to the map" under Nearby) or from Settings. A
library searches its address, so the application already has its pin location. The contact email is kept in
`partner_contacts`, which only admins can read.

Admins are the users listed in `public.admins` (the app can't add rows to it). Make someone an admin with:

```bash
aws amplifygen3 db query --env preview --region eu-north-1 \
  "insert into public.admins (user_id) select id from auth.\"user\" where email = '<their email>'"
```

They then see **Profile › Settings › Partner applications** with the number waiting, where they approve,
decline or remove partners and can email the applicant. Approved libraries appear on the map; approved ebook
websites appear in Ebooks. Row-level security enforces all of this: only admins can see pending applications,
read contact emails or change a status.

### Where user data lives

Everything a user creates or chooses is in Postgres, so it follows the account to every browser: profile,
meeting spot (`profiles`), private details and settings (theme, distance, read-aloud, assistant language,
auto-send: `profiles_private`), shelf, quotes, follows, requests and chat, articles (photos in S3) and the
shared book catalogue with descriptions (`books`). The browser keeps only the theme, so the first paint
before sign-in is the right colour. Data an older version left in a browser is offered once as
"Import data from this device" on Home, then removed from the browser.

### Book search and suggestions

The Explore search bar finds nearby books by title or author and also by meaning ("something scary", "a story
set in space", other languages): `/api/search` sends the titles near the user to the AI model, which picks the
ones that fit. The assistant can also suggest any real book in the world: each suggestion is checked on Open
Library, and books nobody nearby has are shown as "Not on ReadNear yet"; a tap saves one to the private
Interested shelf. Without a working model, both fall back to plain word matching.

### Map and place search

The map is MapLibre GL with OpenFreeMap tiles (OpenStreetMap data): free, no API key, no daily quota.
Meeting spots are searched with Photon (OpenStreetMap geocoder, also free and keyless); "Show the way"
draws the two spots on the map and opens turn-by-turn directions in the phone's maps app. If the map can't
load (no WebGL, tiles unreachable) the app falls back to a simple drawn map.

### Assistant and voice

`/api/assistant` sends the last 10 messages with a short system prompt (ReadNear book assistant, the user's
language, at most 3 sentences, never invent books, people or distances, ask when vague) and five tools that
query the database as the user: `search_nearby_books`, `get_book_details`, `list_my_requests`,
`respond_to_request` (only shows a confirm button; the app applies it after the tap) and
`suggest_from_interests`. Answers come back as text plus book/person/request cards rendered as buttons.
Without a model (no Bedrock access, no Groq key, quota used up) the same tools answer common questions in
English, French and Arabic.

Voice uses the browser: speech recognition with the language chosen in the assistant (English, Français,
العربية / ar-MA), and speech synthesis read sentence by sentence with a matching voice. Firefox has no speech
recognition; the assistant says so. **Production speech-to-text:** use Amazon Transcribe streaming
(consistent accuracy across browsers, Moroccan Arabic support) through a server route; see the TODO in
`lib/speech.ts`.

### Amazon Bedrock access

The assistant uses Claude Haiku 5.5 through the EU inference profile. When this was set up, the AWS account
was still being verified and Bedrock refused calls; the assistant then answers "isn't available yet". Once the
account is verified, test the model once in the Bedrock console playground, then the assistant works with no
code change.

## Costs

Prices change; see each service's pricing page. What each part bills for:

| Service | What is billed | Pricing |
|---|---|---|
| AWS Amplify Gen 3 (hosting + backend) | builds, requests, data transfer, and backend database compute (BCU-hours) and storage. On the free plan an unused backend pauses after 7 days (`aws amplifygen3 backend resume`). `aws amplifygen3 app get --app bookhop --region eu-north-1` shows this month's BCU-hours | https://aws.amazon.com/amplify/pricing/ |
| Amazon Bedrock | input and output tokens per assistant message (Claude Haiku is the low-cost tier); each message may make a few tool calls | https://aws.amazon.com/bedrock/pricing/ |
| Amazon S3 | GB stored, requests, data out. Photos are scaled down in the browser (≤1400 px JPEG) before upload | https://aws.amazon.com/s3/pricing/ |
| Amazon SES | per email sent | https://aws.amazon.com/ses/pricing/ |
| OpenFreeMap tiles, Photon place search, Open Library, Open-Meteo, Wikipedia | free public services, no key or account (fair use; heavy traffic should self-host or use a paid tile plan) | — |

Every deployment URL, `preview` included, is public: anyone can open the site. The AI and upload routes
require a signed-in user, so only accounts can spend Bedrock tokens and S3 storage. To keep preview private
while testing: `aws amplifygen3 access-control enable -e preview`.

## Before launch

- Turn on email verification: `"emailAndPassword": { "enabled": true, "requireEmailVerification": true }`.
- Replace the face check with a real identity service (today it does no face matching; the selfie never leaves the device).
- Review the Terms and Privacy text for the countries you serve.
- Add a Content-Security-Policy that allows tiles.openfreemap.org, photon.komoot.io, Open Library covers and the backend URL
  (`next.config.ts` already sets HSTS, nosniff, frame and permissions headers).

## License

[MIT](LICENSE) © 2026 Aymane Kenbouch. Book data and covers from [Open Library](https://openlibrary.org);
map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

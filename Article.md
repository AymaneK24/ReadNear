# ReadNear: the books you want are already on a shelf near you

*How I built a book-sharing app for my city with the AWS Agent Toolkit and Amplify, and what it costs to run.*

## What I built

ReadNear is a web app that shows you the books people around you have already read and are happy to pass on. You open the map and see readers and partner libraries near you. You tap a reader, look at their shelf, and ask to borrow a book or swap it for one of yours. When they accept, you chat, agree on a time, and meet at a public spot they chose. When you're done, you write a short article about the book so the next reader finds it.

The main parts:

- **A map of nearby readers and libraries**, filtered by 5, 50 or 100 km.
- **A shelf** with Finished, Reading, Will have and Interested, using real covers and details from Open Library. You swipe right to mark a book as read.
- **Borrow and swap requests** that move from asked to accepted to on the way to done, with a chat and directions.
- **Articles** with a cover photo, so readers can share what stayed with them.
- **A book assistant** you can talk to. Ask "find me a finance book near me" and it searches the books around you, not the whole internet.

It's a Next.js app deployed on AWS Amplify Gen 3:

- Postgres and sign-in come from the Amplify backend.
- Photos live in Amazon S3.
- The assistant calls Amazon Bedrock (Claude Haiku) through an Amplify integration, so the server only has access to that one model and that one bucket.

## Why it matters

Last year I realised I was buying books I would read once and then never touch again. At the same time, friends had shelves full of books they had finished and forgotten. Between us there was a big library that nobody could see.

Books are expensive for many students where I live, in Rabat. Libraries close early, and "good books near me" gives you millions of search results and not one book you can hold today. The problem isn't that the books don't exist. It's that you can't see them.

ReadNear is for one person first: a student like me, with little money and a lot of curiosity, who wants to read something real tonight instead of scrolling. ReadNear makes the books around them visible. It also does something I didn't expect when I started: it puts readers in touch. A swap means a conversation with someone who loved the same book. That's why I tagged it **daily life enhancement**: it saves money, gives books a second life, and turns a solitary habit into a small social one.

## My "aha" moment

Early on, my prototype saved everything in the browser. One evening I added a book on my phone and then opened the app on my laptop. My shelf was different. Same account, two different shelves.

That's when it clicked: a book-sharing app is only as good as its data model. I moved everything into Postgres with row-level security, so the rules are enforced by the database, not by the buttons on the screen:

- you can only change your own rows
- other readers only see your public shelf and your meeting spot
- your date of birth and private shelves stay private

A second, smaller aha came from the same place. I had planned to show people's live location, like ride apps do. Then I asked myself whether I would want strangers to see where I am. I wouldn't. So ReadNear never uses GPS: each reader picks a public meeting spot by searching for it, and every distance is measured between meeting spots.

## A tip that helped

Install the **Amplify skill with the AWS Agent Toolkit** before you write a single line:

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
```

It needs a recent AWS CLI (2.35 or later) and a supported coding agent installed first. I hit an "invalid choice" error until I updated the CLI.

With the skill loaded, my coding agent (Claude Code) knew the Amplify Gen 3 commands: local run, migrations, integrations and deploys. So it planned the app around them instead of guessing. I asked it to write a plan first, approved it, and then built feature by feature, checking each one locally with `aws amplifygen3 local run`.

Two free resources also saved me a lot of time:
- **Open Library**, for book covers and descriptions.
- **OpenStreetMap** tiles through MapLibre, for a real map with no API key and no daily quota.

## What I learned, and what I'd do differently

- **Start with the data, not the screens.** I designed beautiful screens in Figma first, and then had to rethink half of them when the database rules arrived.
- **Keep preview and production separate from day one.** A preview URL is public too, so I protected the AI and upload routes behind sign-in.
- **Test voice on every browser.** Speech recognition works in Chrome but not in Firefox, and Moroccan Arabic is hard for the browser's built-in recogniser. Next, I'd move speech-to-text to Amazon Transcribe on the server.
- **Get real people in early.** The hardest part of a sharing app isn't code. It's having the first ten readers in your neighbourhood. If I started again, I'd launch on one university campus first.

## What it costs to run

So far: **$0.00**. ReadNear runs on the AWS free plan, and this month's usage is fully covered by free-tier credits.

What would cost money as it grows:

| Service | What it charges for | Why it stays small |
|---|---|---|
| **Amplify Gen 3** | hosting, requests and the backend database | On the free plan, an unused backend pauses after 7 days instead of billing. |
| **Amazon Bedrock** | tokens for each assistant message | Claude Haiku is the low-cost model, and only signed-in users can call it, so nobody can run up the bill anonymously. |
| **Amazon S3** | photo storage | Photos are scaled down in the browser before upload. |
| **Open Library and OpenStreetMap** | nothing | Both are free. |

My advice: set a small budget alert in AWS Billing on day one, so any surprise reaches you by email, not on your card.

## Try it

- **Live app:** https://readnear.amplify.app
- **Code:** https://github.com/AymaneK24/ReadNear
- **Demo video (2:25):** https://www.youtube.com/watch?v=mzE-uGUaM-4

The books you're looking for might already be a short walk away. Read it, then pass it on.

#daily-life-enhancement
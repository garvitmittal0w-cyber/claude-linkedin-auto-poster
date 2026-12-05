# linkedin-auto-poster

Claude drafts LinkedIn posts in your voice. You review and approve them. Buffer publishes them to LinkedIn on your schedule.

```
topic or notes ──> draft.js (Claude) ──> posts/<slug>/post.md   status: draft
                                               │  you edit, then approve
                                               ▼
                         carousel.js (optional, OpenAI images) ──> slides/*.png
                                               │
                                               ▼
                   publish.js ──> Buffer API ──> LinkedIn        status: scheduled
```

Nothing reaches LinkedIn until you approve it. Posting goes through Buffer's official API, not browser automation or scraping, so it doesn't put your LinkedIn account at risk the way bots do.

## Setup (about 10 minutes)

```bash
npm install
npm run setup          # creates .env, config/voice.md, config/topics.md
```

1. **Claude**: run `ant auth login` (or put an `ANTHROPIC_API_KEY` from https://console.anthropic.com in `.env`).
2. **Buffer**: create a free account at https://buffer.com, connect your LinkedIn profile, and set posting times under *Settings → Posting schedule*. Create an API token at https://publish.buffer.com/settings/api and put it in `.env` as `BUFFER_API_TOKEN`.
3. Run `npm run buffer-setup` and copy your LinkedIn channel id into `.env` as `LINKEDIN_CHANNEL_ID`.
4. **Your voice**: fill in `config/voice.md`, and paste 2 or 3 of your own past posts into it. This file matters more than anything else for draft quality.
5. **Topics** (optional): list topics in `config/topics.md`, one per line starting with `- `.

Carousels need two more things: `OPENAI_API_KEY` for the slide images, and Cloudinary keys to host the PDF. In Cloudinary, turn on **"Allow delivery of PDF and ZIP files"** at https://console.cloudinary.com/settings/security. Also put 2 to 4 images in your own style in `Style-Guide/` and describe the look in `config/style.md`.

## Weekly routine

```bash
npm run draft -- --batch 3                 # draft the next 3 topics from config/topics.md
npm run draft -- "Why I quit estimating in story points"
npm run draft -- "My 5 favourite dev tools" --carousel
npm run draft -- "Launch recap" --notes notes.txt   # Claude works from your raw notes

npm run queue                              # see every post and its status
npm run queue -- show <slug>
#   edit posts/<slug>/post.md by hand if you want
npm run queue -- approve <slug>                    # next free Buffer slot
npm run queue -- approve <slug> 2026-12-09T09:00   # or a specific time
npm run queue -- reject <slug>

npm run carousel -- <slug>                 # carousel posts only, about $1 each
npm run publish -- --dry-run               # see what would be sent
npm run publish                            # send every approved post to Buffer
```

Drafts that contain a placeholder such as `[your result here]` can't be approved until you fill it in. Claude is told never to invent facts about you and leaves these gaps instead.

`posts/`, `config/voice.md`, `config/topics.md` and your `Style-Guide/` images are git-ignored, because this repo is public.

## Files

| File | Purpose |
|---|---|
| `draft.js` | Writes the caption (and a slide plan for carousels) with Claude, from a topic or notes |
| `queue.js` | Lists, shows, approves and rejects posts |
| `carousel.js` | Generates slide images for a carousel post with OpenAI image models |
| `publish.js` | Builds the carousel PDF if needed and schedules approved posts through Buffer |
| `buffer-setup.js` | Checks your Buffer token and finds your LinkedIn channel id (`--schema` prints Buffer's post fields) |
| `lib/` | Post storage and the Buffer client |
| `upload.js`, `list.js`, `gallery.js` | Optional Cloudinary helpers and a local media gallery (`npm run gallery`) |

## Costs

- Claude: a few cents per draft.
- Buffer: the free plan covers a LinkedIn channel with a limited number of queued posts; check buffer.com/pricing.
- Carousels: about $1 of OpenAI image generation per 6 slides, plus Cloudinary's free tier.

## License

MIT

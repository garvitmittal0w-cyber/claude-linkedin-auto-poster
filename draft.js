// Draft LinkedIn posts with Claude, in your voice.
//
//   node draft.js "Why I stopped writing unit tests first"     one post from a topic
//   node draft.js "..." --carousel                             also plan 6 carousel slides
//   node draft.js "..." --notes notes.txt                      give Claude raw notes to work from
//   node draft.js --batch 3                                    next 3 unused topics from config/topics.md
//
// Every draft lands in posts/<slug>/ with status "draft". Nothing is posted
// until you approve it (`npm run queue -- approve <slug>`) and publish it.

import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync, existsSync } from 'node:fs';
import { slugify, uniqueSlug, savePost, listPosts } from './lib/posts.js';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const VOICE_FILE = 'config/voice.md';
const TOPICS_FILE = 'config/topics.md';

const POST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'slides'],
  properties: {
    text: { type: 'string', description: 'The full LinkedIn post caption, ready to publish.' },
    slides: {
      type: 'array',
      description: 'Carousel slides. Empty array for a text-only post.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['headline', 'highlight', 'visual'],
        properties: {
          headline: { type: 'string', description: 'Short slide headline, max ~6 words.' },
          highlight: { type: 'string', description: 'Punchline phrase shown in the highlight block, max ~5 words.' },
          visual: { type: 'string', description: 'One or two sentences describing the illustration for this slide.' },
        },
      },
    },
  },
};

function parseArgs(argv) {
  const opts = { topics: [], carousel: false, notes: null, batch: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--carousel') opts.carousel = true;
    else if (a === '--notes') opts.notes = argv[++i];
    else if (a === '--batch') opts.batch = Number(argv[++i] ?? 1);
    else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
    else opts.topics.push(a);
  }
  return opts;
}

function readTopicsFile() {
  if (!existsSync(TOPICS_FILE)) return [];
  return readFileSync(TOPICS_FILE, 'utf8')
    .split('\n')
    .map(l => l.match(/^\s*[-*]\s+(.+)$/)?.[1]?.trim())
    .filter(Boolean);
}

function nextUnusedTopics(n) {
  const used = new Set(listPosts().map(p => p.topic?.toLowerCase()));
  const fresh = readTopicsFile().filter(t => !used.has(t.toLowerCase()));
  if (!fresh.length) throw new Error(`No unused topics left in ${TOPICS_FILE}. Add more lines starting with "- ".`);
  return fresh.slice(0, n);
}

function systemPrompt() {
  const voice = existsSync(VOICE_FILE) ? readFileSync(VOICE_FILE, 'utf8') : '';
  return `You write LinkedIn posts for one specific person, in their voice. Their profile, audience, tone rules and example posts are below. Match how they actually write, not generic LinkedIn style.

The author's voice file below is the authority on tone, format, length, hashtags and endings. Where it conflicts with anything here, follow the voice file.

Defaults when the voice file is silent:
- Plain, conversational words. It should read like a person talking, never like AI.
- No em-dashes, no "delve", no "in today's fast-paced world", no "Here's the thing", no emoji walls.
- Never invent facts about the author (jobs, numbers, results, clients, conversations). If the post needs a detail you don't have, use a bracketed placeholder like [your result here] so the author fills it in.
- If the notes are a conversation (a chat, a DM, advice someone gave), keep the conversational shape: who said what, then the author's twist.

<author_voice>
${voice.trim() || '(No voice file yet. Write in a clear, direct, first-person professional voice.)'}
</author_voice>`;
}

function userPrompt(topic, { carousel, notes }) {
  let p = `Write one LinkedIn post about: ${topic}`;
  if (notes) p += `\n\nThe author's raw notes for this post (use them, they are the substance):\n<notes>\n${notes}\n</notes>`;
  p += carousel
    ? `\n\nThis post will carry a 6-slide carousel. Plan the slides: slide 1 is the hook, slides 2-5 one point each, slide 6 a takeaway or call to action. The caption should complement the slides, not repeat them.`
    : `\n\nThis is a text-only post. Return an empty slides array.`;
  return p;
}

const client = new Anthropic();

async function draftOne(topic, opts) {
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: POST_SCHEMA } },
    system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: userPrompt(topic, opts) }],
  });

  if (response.stop_reason === 'refusal') throw new Error(`Claude declined this topic (${response.stop_details?.category ?? 'no category'}).`);
  if (response.stop_reason === 'max_tokens') throw new Error('Response was cut off. Try a narrower topic.');

  const textBlock = response.content.find(b => b.type === 'text');
  const out = JSON.parse(textBlock.text);
  if (opts.carousel && out.slides.length !== 6) {
    console.warn(`  Note: Claude planned ${out.slides.length} slides instead of 6.`);
  }

  const slug = uniqueSlug(slugify(topic));
  const now = new Date().toISOString();
  savePost({
    slug,
    status: 'draft',
    topic,
    carousel: opts.carousel && out.slides.length > 0,
    slides: opts.carousel ? out.slides : [],
    dueAt: null,
    createdAt: now,
    model: response.model,
    text: out.text,
  });
  return slug;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.notes) opts.notes = readFileSync(opts.notes, 'utf8');
  const topics = opts.batch ? nextUnusedTopics(opts.batch) : opts.topics;
  if (!topics.length) {
    console.error('Usage: node draft.js "<topic>" [--carousel] [--notes file.txt]\n       node draft.js --batch 3');
    process.exit(1);
  }

  for (const topic of topics) {
    process.stdout.write(`Drafting: ${topic} ... `);
    try {
      const slug = await draftOne(topic, opts);
      console.log(`done -> posts/${slug}/post.md`);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) {
        console.error('\nNo valid Anthropic credentials. Run `ant auth login` or set ANTHROPIC_API_KEY in .env.');
        process.exit(1);
      }
      if (e instanceof Anthropic.RateLimitError) console.log('rate limited, try again in a minute');
      else if (e instanceof Anthropic.APIError) console.log(`API error ${e.status}: ${e.message}`);
      else console.log(`failed: ${e.message}`);
    }
  }
  console.log('\nReview the drafts, edit post.md as you like, then: npm run queue -- approve <slug>');
}

main().catch(e => { console.error(e.message); process.exit(1); });

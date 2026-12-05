// Generate carousel slide images for a drafted post.
//
//   node carousel.js <slug>
//
// Uses the slides Claude planned in posts/<slug>/meta.json, your visual rules in
// config/style.md, and every image in Style-Guide/ as style references.
// Needs OPENAI_API_KEY. Roughly $1 per 6-slide carousel at high quality.

import 'dotenv/config';
import OpenAI, { toFile } from 'openai';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { loadPost, savePost, slidePaths } from './lib/posts.js';

const STYLE_DIR = 'Style-Guide';
const STYLE_FILE = 'config/style.md';
const MIME_BY_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const IMAGE_MODELS = (process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2,gpt-image-1').split(',');

async function loadStyleRefs() {
  const files = existsSync(STYLE_DIR)
    ? readdirSync(STYLE_DIR).filter(f => MIME_BY_EXT[extname(f).toLowerCase()])
    : [];
  if (!files.length) {
    throw new Error(`Put 2-4 images in your own visual style into ${STYLE_DIR}/ first (see ${STYLE_DIR}/README.md).`);
  }
  return Promise.all(files.slice(0, 4).map(f => {
    const ext = extname(f).toLowerCase();
    const safe = f.replace(/[^a-zA-Z0-9._-]/g, '_');
    return toFile(readFileSync(join(STYLE_DIR, f)), safe, { type: MIME_BY_EXT[ext] });
  }));
}

function slidePrompt(slide, i, total, styleRules) {
  return `LINKEDIN CAROUSEL SLIDE ${i + 1} OF ${total}.
Headline (large, top half of the frame):
Line 1: "${slide.headline.toUpperCase()}"
Line 2, inside the highlight block: "${slide.highlight.toUpperCase()}"
${i > 0 && i < total - 1 ? `Small label in the top-left corner: "${String(i).padStart(2, '0')} / ${String(total - 2).padStart(2, '0')}"\n` : ''}${i === 0 ? 'Small "Swipe →" cue in the bottom-right corner.\n' : ''}
Illustration below the headline: ${slide.visual}

Render all text exactly as written, spelled correctly. Square 1:1 frame, keep everything inside safe margins.

Visual style, match the reference images and these rules:
${styleRules}`;
}

async function generate(openai, prompt, refs) {
  let lastError;
  for (const model of IMAGE_MODELS) {
    try {
      const result = await openai.images.edit({ model, image: refs, prompt, size: '1024x1024', quality: 'high', n: 1 });
      return Buffer.from(result.data[0].b64_json, 'base64');
    } catch (e) {
      lastError = e;
      if (e?.status === 404 || /model.*(not found|does not exist|invalid|unknown|not available)/i.test(e.message)) continue;
      throw e;
    }
  }
  throw lastError;
}

async function main() {
  const slug = process.argv[2];
  if (!slug) { console.error('Usage: node carousel.js <slug>'); process.exit(1); }
  if (!process.env.OPENAI_API_KEY) { console.error('Missing OPENAI_API_KEY in .env'); process.exit(1); }

  const post = loadPost(slug);
  if (!post.slides?.length) {
    throw new Error(`${slug} has no slides planned. Draft it with --carousel: npm run draft -- "${post.topic}" --carousel`);
  }
  const styleRules = existsSync(STYLE_FILE) ? readFileSync(STYLE_FILE, 'utf8').trim() : '';
  const refs = await loadStyleRefs();
  const openai = new OpenAI();
  const paths = slidePaths(post);
  mkdirSync(join(post.dir, 'slides'), { recursive: true });

  for (const [i, slide] of post.slides.entries()) {
    process.stdout.write(`Slide ${i + 1}/${post.slides.length}: ${slide.headline} ... `);
    const png = await generate(openai, slidePrompt(slide, i, post.slides.length, styleRules), refs);
    writeFileSync(paths[i], png);
    console.log(`saved ${paths[i]}`);
  }
  savePost({ ...post, slidesGeneratedAt: new Date().toISOString() });
  console.log(`\nCheck the images in ${join(post.dir, 'slides')}/ before you approve. Re-run to regenerate.`);
}

main().catch(e => { console.error(e.message); process.exit(1); });

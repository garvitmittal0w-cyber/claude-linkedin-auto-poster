// Send approved posts to Buffer, which publishes them to LinkedIn.
//
//   node publish.js              every approved post
//   node publish.js <slug>       one approved post
//   node publish.js --dry-run    show what would be sent, send nothing
//
// Posts with a time (set at approve) are scheduled for that time. Posts without
// one go into the next free slot of your Buffer posting schedule.

import 'dotenv/config';
import { PDFDocument } from 'pdf-lib';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { listPosts, loadPost, savePost, slidePaths } from './lib/posts.js';
import { createPost } from './lib/buffer.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const slug = args.find(a => !a.startsWith('--'));

async function buildPdf(post) {
  const paths = slidePaths(post);
  const missing = paths.filter(p => !existsSync(p));
  if (missing.length) throw new Error(`Slides not generated yet. Run: npm run carousel -- ${post.slug}`);
  const pdf = await PDFDocument.create();
  for (const p of paths) {
    const img = await pdf.embedPng(readFileSync(p));
    pdf.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }
  const out = join(post.dir, 'carousel.pdf');
  writeFileSync(out, await pdf.save());
  return out;
}

// Buffer needs public URLs for the PDF and its thumbnail, so carousels go through Cloudinary.
async function uploadCarousel(post, pdfPath) {
  const { cloudinary } = await import('./client.js');
  const folder = `linkedin/${post.slug}`;
  const pdf = await cloudinary.uploader.upload(pdfPath, {
    resource_type: 'raw', folder, public_id: 'carousel.pdf', overwrite: true, tags: ['linkedin', 'carousel'],
  });
  const thumb = await cloudinary.uploader.upload(slidePaths(post)[0], {
    resource_type: 'image', folder, public_id: 'thumbnail', overwrite: true, tags: ['linkedin', 'thumbnail'],
  });
  const head = await fetch(pdf.secure_url, { method: 'HEAD' });
  if (!head.ok) {
    throw new Error(`Cloudinary won't serve the PDF (HTTP ${head.status}). Turn on "Allow delivery of PDF and ZIP files" at https://console.cloudinary.com/settings/security`);
  }
  return { url: pdf.secure_url, thumbnailUrl: thumb.secure_url };
}

async function publish(post, channelId) {
  if (post.status !== 'approved') throw new Error(`${post.slug} is "${post.status}", not approved.`);
  if (post.dueAt && new Date(post.dueAt) < new Date()) {
    throw new Error(`${post.slug} was set for ${post.dueAt}, which has passed. Re-approve with a new time.`);
  }
  const when = post.dueAt ?? 'next Buffer queue slot';

  let document = null;
  if (post.carousel) {
    const pdfPath = await buildPdf(post);
    if (dryRun) {
      console.log(`[dry run] ${post.slug}: carousel PDF built at ${pdfPath}, would upload and schedule for ${when}`);
      return;
    }
    const urls = await uploadCarousel(post, pdfPath);
    document = { ...urls, title: post.slides[0]?.headline ?? post.topic };
  }
  if (dryRun) {
    console.log(`[dry run] ${post.slug}: text post, would schedule for ${when}\n${post.text}\n`);
    return;
  }

  const result = await createPost({ channelId, text: post.text, dueAt: post.dueAt, document });
  savePost({ ...post, status: 'scheduled', bufferPostId: result.id, dueAt: result.dueAt ?? post.dueAt });
  console.log(`${post.slug}: scheduled in Buffer for ${result.dueAt ?? when} (post ${result.id})`);
}

async function main() {
  const channelId = process.env.LINKEDIN_CHANNEL_ID;
  if (!channelId && !dryRun) throw new Error('Missing LINKEDIN_CHANNEL_ID in .env. Run `npm run buffer-setup` to find it.');

  const posts = slug ? [loadPost(slug)] : listPosts().filter(p => p.status === 'approved');
  if (!posts.length) { console.log('Nothing approved to publish. See `npm run queue`.'); return; }

  let failed = 0;
  for (const post of posts) {
    try { await publish(post, channelId); }
    catch (e) { failed++; console.error(`${post.slug}: ${e.message}`); }
  }
  if (failed) process.exit(1);
}

main().catch(e => { console.error(e.message); process.exit(1); });

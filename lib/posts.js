// Post queue stored on disk, one folder per post:
//
//   posts/<slug>/post.md     the LinkedIn caption, edit it freely before approving
//   posts/<slug>/meta.json   status, topic, slides, schedule time, Buffer id
//   posts/<slug>/slides/     generated carousel images (carousel posts only)
//
// Status flow: draft -> approved -> scheduled   (or draft -> rejected)

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const POSTS_DIR = 'posts';
export const STATUSES = ['draft', 'approved', 'scheduled', 'rejected'];

export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'post';
}

export function postDir(slug) {
  return join(POSTS_DIR, slug);
}

export function uniqueSlug(base) {
  let slug = base;
  for (let i = 2; existsSync(postDir(slug)); i++) slug = `${base}-${i}`;
  return slug;
}

export function loadPost(slug) {
  const dir = postDir(slug);
  if (!existsSync(join(dir, 'meta.json'))) {
    throw new Error(`No post named "${slug}". Run \`npm run queue\` to see your posts.`);
  }
  const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
  const text = readFileSync(join(dir, 'post.md'), 'utf8').trim();
  return { ...meta, slug, text, dir };
}

export function savePost(post) {
  const { text, dir: _dir, ...meta } = post;
  const dir = postDir(post.slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'post.md'), text.trim() + '\n');
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ ...meta, updatedAt: new Date().toISOString() }, null, 2) + '\n');
}

export function listPosts() {
  if (!existsSync(POSTS_DIR)) return [];
  return readdirSync(POSTS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory() && existsSync(join(POSTS_DIR, d.name, 'meta.json')))
    .map(d => loadPost(d.name))
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
}

export function slidePaths(post) {
  return (post.slides ?? []).map((_, i) => join(post.dir, 'slides', `slide-${i + 1}.png`));
}

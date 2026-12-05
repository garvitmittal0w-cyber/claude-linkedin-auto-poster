// Review and approve drafts.
//
//   node queue.js                        list every post and its status
//   node queue.js show <slug>            print a post
//   node queue.js approve <slug> [when]  approve; optional time, e.g. "2026-12-09T09:00"
//                                        (no time = Buffer adds it to your next queue slot)
//   node queue.js reject <slug>          drop a draft
//   node queue.js redraft <slug>         back to draft (after an approve you regret)

import { loadPost, savePost, listPosts } from './lib/posts.js';

const [cmd = 'list', slug, when] = process.argv.slice(2);

function line(p) {
  const kind = p.carousel ? 'carousel' : 'text';
  const due = p.dueAt ? `  due ${p.dueAt}` : p.status === 'approved' ? '  next queue slot' : '';
  const first = p.text.split('\n')[0].slice(0, 70);
  return `${p.status.padEnd(9)} ${kind.padEnd(8)} ${p.slug}${due}\n          "${first}"`;
}

function parseWhen(s) {
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new Error(`Can't read the time "${s}". Use a form like 2026-12-09T09:00`);
  if (d.getTime() < Date.now()) throw new Error(`${d.toISOString()} is in the past.`);
  return d.toISOString();
}

function setStatus(status, extra = {}) {
  if (!slug) throw new Error(`Usage: node queue.js ${cmd} <slug>`);
  const post = loadPost(slug);
  if (post.status === 'scheduled') {
    throw new Error(`${slug} is already scheduled in Buffer (post ${post.bufferPostId}). Change or delete it in Buffer.`);
  }
  if (status === 'approved' && post.text.match(/\[[^\]]*(your|insert|add)[^\]]*\]/i)) {
    throw new Error(`${slug} still has a placeholder like [your result here]. Fill it in post.md first.`);
  }
  savePost({ ...post, status, ...extra });
  console.log(`${slug}: ${post.status} -> ${status}`);
}

try {
  switch (cmd) {
    case 'list': {
      const posts = listPosts();
      if (!posts.length) console.log('No posts yet. Start with: npm run draft -- "your topic"');
      for (const p of posts) console.log(line(p));
      break;
    }
    case 'show': {
      const p = loadPost(slug);
      console.log(line(p) + '\n\n' + p.text);
      if (p.slides?.length) {
        console.log('\nSlides:');
        p.slides.forEach((s, i) => console.log(`  ${i + 1}. ${s.headline} [${s.highlight}]  ${s.visual}`));
      }
      break;
    }
    case 'approve': setStatus('approved', { dueAt: parseWhen(when) }); break;
    case 'reject': setStatus('rejected'); break;
    case 'redraft': setStatus('draft'); break;
    default:
      throw new Error(`Unknown command "${cmd}". Use list, show, approve, reject or redraft.`);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

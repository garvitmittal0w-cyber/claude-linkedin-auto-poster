// Minimal Buffer GraphQL client. Docs: https://developers.buffer.com
import 'dotenv/config';

export const BUFFER_URL = process.env.BUFFER_API_URL || 'https://api.buffer.com';

export async function gql(query, variables = {}) {
  const token = process.env.BUFFER_API_TOKEN;
  if (!token) throw new Error('Missing BUFFER_API_TOKEN in .env (create one at https://publish.buffer.com/settings/api).');
  const res = await fetch(BUFFER_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors?.length) {
    const msg = body.errors?.map(e => e.message).join('; ') || `HTTP ${res.status}`;
    throw new Error(`Buffer API error: ${msg}`);
  }
  return body.data;
}

const CREATE_POST = `
  mutation CreatePost($input: CreatePostInput!) {
    createPost(input: $input) {
      __typename
      ... on PostActionSuccess { post { id status dueAt } }
      ... on MutationError { message }
    }
  }
`;

// dueAt null -> Buffer puts the post in the next free slot of your Buffer posting schedule.
export async function createPost({ channelId, text, dueAt, document }) {
  const input = {
    channelId,
    text,
    schedulingType: 'automatic',
    mode: dueAt ? 'customScheduled' : 'addToQueue',
    ...(dueAt ? { dueAt } : {}),
    assets: document ? [{ document }] : [],
  };
  const data = await gql(CREATE_POST, { input });
  const result = data.createPost;
  if (result.__typename !== 'PostActionSuccess') {
    throw new Error(`Buffer refused the post (${result.__typename}): ${result.message ?? 'no message'}`);
  }
  return result.post;
}

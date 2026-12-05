// One-time helper: checks your Buffer token, lists your channels so you can copy
// the LinkedIn channel id into .env, and prints the input fields Buffer expects
// for posts (useful if Buffer changes its API).
//
//   node buffer-setup.js

import { gql } from './lib/buffer.js';

const ACCOUNT = `query { account { id organizations { id name } } }`;
const CHANNELS = `query Channels($input: ChannelsInput!) { channels(input: $input) { id name service } }`;
const TYPE = `query T($name: String!) { __type(name: $name) { name kind enumValues { name } inputFields { name type { kind name ofType { kind name ofType { kind name } } } } } }`;

function typeName(t) {
  if (!t) return '?';
  if (t.kind === 'NON_NULL') return `${typeName(t.ofType)}!`;
  if (t.kind === 'LIST') return `[${typeName(t.ofType)}]`;
  return t.name;
}

async function main() {
  const { account } = await gql(ACCOUNT);
  console.log("Token OK.\n");

  for (const org of account.organizations) {
    const { channels } = await gql(CHANNELS, { input: { organizationId: org.id } });
    console.log(`Organization "${org.name}":`);
    for (const c of channels) {
      const mark = /linkedin/i.test(c.service) ? '   <- put this in LINKEDIN_CHANNEL_ID' : '';
      console.log(`  ${c.service.padEnd(10)} ${c.name.padEnd(30)} ${c.id}${mark}`);
    }
  }

  if (process.argv.includes('--schema')) {
    for (const name of ['CreatePostInput', 'AssetInput', 'DocumentAssetInput', 'ShareMode', 'SchedulingType']) {
      try {
        const { __type: t } = await gql(TYPE, { name });
        if (!t) { console.log(`\n${name}: not found`); continue; }
        console.log(`\n${name}:`);
        for (const f of t.inputFields ?? []) console.log(`  ${f.name}: ${typeName(f.type)}`);
        for (const v of t.enumValues ?? []) console.log(`  ${v.name}`);
      } catch (e) {
        console.log(`\n${name}: ${e.message}`);
      }
    }
  } else {
    console.log('\n(Add --schema to print the post input fields Buffer expects.)');
  }
}

main().catch(e => { console.error(e.message); process.exit(1); });

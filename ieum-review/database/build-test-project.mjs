// Writes one SQL file that sets up an empty, separate Supabase test project, and a settings file for the integration tests.
//   node ieum-review/database/build-test-project.mjs <folder outside the repository>
// The SQL stops by itself in a project that already has users or IEUM tables, so it cannot touch the shared one.
import { randomBytes } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const people = 8
const text = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n')

export async function testProject(password) {
  const proposals = (await readdir(new URL('proposals/', import.meta.url))).sort()
  const parts = await Promise.all(['../../supabase/migrations/001_init.sql', '../../supabase/migrations/002_funnel_sessions.sql',
    ...proposals.map(name => 'proposals/' + name)].map(async path => `-- ======== ${path.replace('../../', '')}\n` + (await text(path)).replace(/^(begin|commit);$/gm, '')))
  return `-- IEUM TEST PROJECT ONLY. Run once in a new, empty Supabase project. Synthetic people, no real data.
begin;

do $$
begin
  if to_regclass('public.profiles') is not null or exists (select 1 from auth.users) then
    raise exception 'This project is not empty. Nothing was changed. Use a new Supabase project.';
  end if;
end;
$$;

${parts.join('\n')}
-- ======== Test people and the mark that the integration tests look for
create function public.is_ieum_test_project() returns boolean language sql immutable set search_path = '' as $$ select true $$;
revoke all on function public.is_ieum_test_project() from public;
grant execute on function public.is_ieum_test_project() to anon, authenticated;

with made as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'person' || n || '@ieum-test.invalid',
    extensions.crypt('${password}', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('nickname', '시험' || n),
    now(), now(), '', '', '', ''
  from generate_series(1, ${people}) n
  returning id, email
)
insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id::text, id, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now() from made;

commit;

select 'IEUM test project is ready: ' || count(*) || ' test people' as result from public.profiles;
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = resolve(process.argv[2] ?? '.')
  if (!process.argv[2] || !join(folder, 'x').startsWith(resolve(fileURLToPath(new URL('../../..', import.meta.url)))) || join(folder, 'x').startsWith(resolve(fileURLToPath(new URL('../..', import.meta.url))) + '\\'))
    throw Error('Name a folder in the workspace, outside the repository.')
  const settings = join(folder, 'test-project.env')
  const old = await readFile(settings, 'utf8').catch(() => '')
  // Keep what is already filled in.
  const password = old.match(/^IEUM_TEST_PASSWORD=(\S+)/m)?.[1] ?? randomBytes(18).toString('base64url')
  await writeFile(join(folder, 'test-project.sql'), await testProject(password))
  if (!old) await writeFile(settings, `# Test project only. Never the shared IEUM project, and never a secret or service_role key.
IEUM_TEST_URL=
IEUM_TEST_PUBLIC_KEY=
IEUM_TEST_PASSWORD=${password}
`)
  console.log('Written: ' + join(folder, 'test-project.sql') + '\nSettings: ' + settings)
}

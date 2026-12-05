export async function readAccountNames(db, userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  const names = new Map();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await db.from('users').select('id, name').in('id', ids.slice(offset, offset + 100));
    if (error) throw new Error('Could not load account names.');
    for (const { id, name } of data ?? []) names.set(id, name);
  }
  return names;
}

export function fallbackAccountName(user) {
  const metadata = user.user_metadata ?? {};
  return metadata.full_name ?? metadata.name ?? metadata.display_name ?? user.email?.split('@')[0];
}

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.2';
const client = createClient('https://ljpmbwwwxyueqxpuyqpq.supabase.co', 'sb_publishable_J2r6meR_gF8tu_nsFgJovg_k4xRNAYO');
const bucket = client.storage.from('calendar-photos');
const links = new Map();
let collagePositions;
export async function resolveCloudCollage(positions) {
  const { data, error } = await client.rpc('calendar_collage', {photo_positions:positions});
  if (error) throw error;
  return positions.filter(position=>data[position]).map(position=>'data:image/jpeg;base64,'+data[position]);
}
export const cloudPhoto = path => links.get(path);
async function rememberPhotos(records) {
  const paths = [...new Set(records.map(record => record.photo).filter(Boolean))];
  if (!paths.length) return;
  const { data, error } = await bucket.createSignedUrls(paths, 3600);
  if (error) throw error;
  for (const item of data) if (item.signedUrl) links.set(item.path, item.signedUrl);
}
export async function cloudApi(path, method, data) {
  if (path === 'logout') {
    const { error } = await client.auth.signOut({scope:'local'});
    if (error) throw error;
    links.clear();
    collagePositions = undefined;
    return { ok:true };
  }
  const { data: { session } } = await client.auth.getSession();
  if (!session) throw new Error('Entra para ver vuestro calendario.');
  const n = path.startsWith('days/') ? Number(path.slice(5)) : null;
  const action = n === null ? path : method === 'PATCH' ? 'patch' : 'day';
  let payload = data || {};
  if (payload.photo) {
    const photo = 'real/' + n + '/' + crypto.randomUUID() + '.jpg';
    const blob = await (await fetch(payload.photo)).blob();
    const { error } = await bucket.upload(photo, blob, {contentType:'image/jpeg'});
    if (error) throw error;
    payload = {...payload, photo};
  }
  const { data: result, error } = await client.rpc('calendar_api', {action, n, payload});
  if (error) throw error;
  await rememberPhotos(action === 'state' ? result.records : [result]);
  if (action === 'state') {
    if (!collagePositions) {
      const { data, error } = await client.rpc('calendar_collage');
      if (!error) collagePositions = data;
    }
    result.collage = collagePositions ?? [];
  }
  return result;
}
export async function cloudLogin(email, password) {
  const { error } = await client.auth.signInWithPassword({email,password});
  if (error) throw error;
}

// User profiles: each player has a name, a picture and their own progress.
// These functions are pure. The app stores the result in localStorage.
//
// The list of profiles has one key. The progress of each profile has its own key.
// The first profile uses the key from before profiles, so it keeps the old progress.

export const PROFILES_KEY = 'piano-sight-reader.profiles';
const SAVE_KEY = 'piano-sight-reader.save';
const FIRST_ID = 'p1';
export const MAX_PROFILES = 8;
export const MAX_PROFILE_NAME = 16;
export const AVATARS = ['🦕', '🦖', '🦄', '🐱', '🐶', '🦊', '🐼', '🐸', '🐙', '🦉', '🚀', '⭐'];

/** The localStorage key of the progress of a profile. */
export const saveKey = (id) => (id === FIRST_ID ? SAVE_KEY : `${SAVE_KEY}.${id}`);

export function newProfiles() {
  return { current: FIRST_ID, next: 2, list: [{ id: FIRST_ID, name: 'Player 1', avatar: AVATARS[0] }] };
}

const cleanName = (name, fallback) => String(name ?? '').trim().slice(0, MAX_PROFILE_NAME) || fallback;
const cleanAvatar = (avatar) => (AVATARS.includes(avatar) ? avatar : AVATARS[0]);

/** Read the stored profiles. Missing or damaged data gives one new profile. */
export function loadProfiles(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return newProfiles();
  }
  const seen = new Set();
  const list = (Array.isArray(data?.list) ? data.list : [])
    .filter((p) => p && /^p[1-9]\d*$/.test(p.id) && !seen.has(p.id) && seen.add(p.id))
    .slice(0, MAX_PROFILES)
    .map((p, i) => ({ id: p.id, name: cleanName(p.name, `Player ${i + 1}`), avatar: cleanAvatar(p.avatar) }));
  if (!list.length) return newProfiles();
  // `next` is always higher than each id in use, so a new profile never gets old progress.
  const highest = Math.max(...list.map((p) => Number(p.id.slice(1))));
  return {
    current: seen.has(data.current) && list.some((p) => p.id === data.current) ? data.current : list[0].id,
    next: Math.max(highest + 1, data.next | 0),
    list,
  };
}

export const currentProfile = (store) => store.list.find((p) => p.id === store.current) ?? store.list[0];

/** Add a profile. Returns the profile, or null when the list is full. */
export function addProfile(store, name, avatar) {
  if (store.list.length >= MAX_PROFILES) return null;
  const profile = { id: `p${store.next++}`, name: cleanName(name, `Player ${store.list.length + 1}`), avatar: cleanAvatar(avatar) };
  store.list.push(profile);
  return profile;
}

/** Change the name and the picture of a profile. */
export function editProfile(store, id, name, avatar) {
  const profile = store.list.find((p) => p.id === id);
  if (!profile) return null;
  profile.name = cleanName(name, profile.name);
  profile.avatar = cleanAvatar(avatar);
  return profile;
}

/** Remove a profile. The last profile stays. Returns true if the profile is gone. */
export function removeProfile(store, id) {
  const index = store.list.findIndex((p) => p.id === id);
  if (index < 0 || store.list.length < 2) return false;
  store.list.splice(index, 1);
  if (store.current === id) store.current = store.list[0].id;
  return true;
}

// User profiles: the screens. The list of players and the editor.

import {
  PROFILES_KEY,
  MAX_PROFILES,
  MAX_PROFILE_NAME,
  AVATARS,
  saveKey,
  currentProfile,
  addProfile,
  editProfile,
  removeProfile,
} from './profiles.js';
import { loadSave } from './progress.js';
import { practiceKey } from './practice.js';

const $ = (id) => document.getElementById(id);

let show = () => {};
let store = null;
let onChange = () => {}; // the app reads the progress of the current profile again
let draft = null; // { id: null for a new profile, name, avatar }

const persist = () => localStorage.setItem(PROFILES_KEY, JSON.stringify(store));

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/**
 * @param {{show: Function, store: object, onChange: Function}} options
 *   store: the profiles from loadProfiles(). The screens change this object.
 */
export function initProfiles(options) {
  ({ show, store, onChange } = options);
  $('editProfileName').maxLength = MAX_PROFILE_NAME;
  $('newProfile').addEventListener('click', () => openEditor(null));
  $('editProfileName').addEventListener('input', (e) => (draft.name = e.target.value));
  $('saveProfile').addEventListener('click', saveDraft);
  $('deleteProfile').addEventListener('click', deleteDraft);
}

export function renderProfileList() {
  $('profileGrid').replaceChildren(
    ...store.list.map((p) => {
      const save = loadSave(localStorage.getItem(saveKey(p.id)));
      const active = p.id === store.current;
      const tile = el('button', { className: 'profiletile' + (active ? ' current' : '') },
        el('span', { className: 'avatar', textContent: p.avatar }),
        el('strong', { textContent: p.name }),
        el('span', { textContent: `Key ${save.levels.key.unlocked} · Timing ${save.levels.timing.unlocked} · 🏆 ${Object.keys(save.achievements).length}` }),
        el('em', { textContent: active ? '✓ Playing now' : 'Play' }));
      tile.addEventListener('click', () => {
        store.current = p.id;
        persist();
        onChange();
        show('home');
      });
      const edit = el('button', { className: 'pill small', textContent: '✏️ Edit' });
      edit.setAttribute('aria-label', `Edit ${p.name}`);
      edit.addEventListener('click', () => openEditor(p));
      return el('li', {}, tile, edit);
    }),
  );
  $('newProfile').disabled = store.list.length >= MAX_PROFILES;
}

function openEditor(profile) {
  const free = AVATARS.find((a) => !store.list.some((p) => p.avatar === a)) ?? AVATARS[0];
  draft = profile ? { ...profile } : { id: null, name: '', avatar: free };
  $('profileEditTitle').textContent = profile ? 'Edit player' : 'New player';
  $('editProfileName').value = draft.name;
  $('deleteProfile').hidden = !profile || store.list.length < 2;
  renderAvatars();
  show('profileedit');
  if (!profile) $('editProfileName').focus();
}

function renderAvatars() {
  $('avatarGrid').replaceChildren(
    ...AVATARS.map((a) => {
      const btn = el('button', { className: 'avatarbtn' + (a === draft.avatar ? ' selected' : ''), textContent: a });
      btn.setAttribute('aria-pressed', a === draft.avatar);
      btn.addEventListener('click', () => {
        draft.avatar = a;
        renderAvatars();
      });
      return btn;
    }),
  );
}

function saveDraft() {
  if (draft.id) {
    editProfile(store, draft.id, draft.name, draft.avatar);
  } else {
    // A new player becomes the current player.
    const profile = addProfile(store, draft.name, draft.avatar);
    if (profile) store.current = profile.id;
  }
  persist();
  onChange();
  show(draft.id ? 'profiles' : 'home');
}

function deleteDraft() {
  const profile = store.list.find((p) => p.id === draft.id);
  if (!profile) return;
  if (!confirm(`Delete ${profile.name} and all the progress of ${profile.name}? You cannot undo this.`)) return;
  if (!removeProfile(store, profile.id)) return;
  localStorage.removeItem(saveKey(profile.id));
  localStorage.removeItem(practiceKey(profile.id));
  persist();
  onChange();
  show('profiles');
}

/** The picture and the name of the current player, for the button on the home screen. */
export function profileLabel() {
  const p = currentProfile(store);
  return { avatar: p.avatar, name: p.name };
}

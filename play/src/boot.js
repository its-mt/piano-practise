// The first module that the app loads. It makes the stored data ready before
// the other modules read it. Keep this import first in app.js.

import { prepareStore } from './store.js';

function prepare() {
  try {
    return prepareStore(localStorage);
  } catch {
    // The storage is not available or it is full. The app continues with the data as it is.
    return { status: 'ok', from: 1, to: 1, damaged: [] };
  }
}

export const storeState = prepare();

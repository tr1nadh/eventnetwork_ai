import { getContext, setContext } from 'svelte';
import { toStore } from 'svelte/store';

const userStoreKey = Symbol('user profile');

export const userProfileDependency = 'app:user-profile';

export function provideUserStore(getUser) {
  setContext(userStoreKey, toStore(getUser));
}

export function getUserStore() {
  return getContext(userStoreKey);
}

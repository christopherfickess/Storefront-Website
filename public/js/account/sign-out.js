// Signing out, from the account page.
import { callAccount } from "./account-api.js";
import { setAccountHint } from "./account-hint.js";

export async function signOut() {
  await callAccount("/sign-out", {});
  setAccountHint(null);
  // The account page says that it worked. Replacing the page keeps Back from returning to a private one.
  window.location.replace("/account/#signed-out");
}

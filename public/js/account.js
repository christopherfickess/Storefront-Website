// Entry point of the account pages.
import { AccountPage } from "./account/account-page.js";
import { SecuritySettings } from "./account/security-settings.js";

[AccountPage, SecuritySettings].forEach((element) => element.define());

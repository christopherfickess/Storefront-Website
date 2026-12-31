// What differs between the sites that use this account code (it started on the travel site).
import { shop } from "../../public/js/catalog.js";

export const SITE_NAME = shop.name;
// Resend's name for the program that sends the emails.
export const USER_AGENT = "storefront";
// Resend's free plan sends 100 emails a day, which the owner's other sites share.
// Each kind of account email stops at its own total for the day, so a flood of sign-ups can't use up
// what resets and alerts need.
export const DAILY_TOTAL = { confirm: 20, reset: 30, alert: 40 };

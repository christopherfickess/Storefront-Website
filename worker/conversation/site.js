// What differs between the sites that use this conversation code (the portfolio, the travel site, Fox & Fern and this shop).
import shop from "../../content/shop.json" with { type: "json" };

const ADDRESS = "https://shop.starlight-dogfood.me"; // also in wrangler.jsonc
// The table with what visitors sent, and how its status changes when an admin or the visitor writes.
export const TABLE = "messages";
export const STATUS_AFTER_REPLY = "CASE status WHEN 'new' THEN 'answered' ELSE status END";
export const STATUS_AFTER_ANSWER = "'new'";
export const FROM_NAME = shop.name;
export const SUBJECT = `Your message to ${shop.name}`;
export const SENT_WITH = `the contact form on ${new URL(ADDRESS).host}`;
// The message's number goes at the end.
export const ADMIN_LINK = `${ADDRESS}/admin/#messages=`;

// The visitors' own list of what they sent, on their account page. received_id in it is the id in TABLE.
export const ACCOUNT_LIST = "sent_messages";
export const ACCOUNT_LINK = `${ADDRESS}/account/#replies`;

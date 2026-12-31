// Runs on every page. A bag changed in another tab shows here too.
import { showCount } from "./bag.js";

showCount();
addEventListener("storage", showCount);
addEventListener("pageshow", showCount);

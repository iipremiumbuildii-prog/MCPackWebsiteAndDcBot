// Usage: node --import ./harness/register.mjs <script>
// Registers loader.mjs's resolve/load hooks in the running process before anything else imports
// @minecraft/server or a BP script.
import { register } from "node:module";

register("./loader.mjs", import.meta.url);

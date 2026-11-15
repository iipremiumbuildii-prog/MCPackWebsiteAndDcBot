// cinema/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in cinema: the "has seen the
// first-join cutscene" mark, so it plays again at their next join like for a new player (when the
// join cutscene is set to "first join only"). Scenes and settings are admin data and stay.
import { addResetPart } from "../core/reset.js";
import { owedFirstJoinAgain } from "./data.js";

addResetPart({ id: "cutscene", label: "Join cutscene (plays again)", player: (p) => owedFirstJoinAgain(p) });

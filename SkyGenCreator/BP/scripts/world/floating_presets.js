// world/floating_presets.js — ready-made floating displays. Each `spec()` is a createDisplay()
// spec without a position. Every line stays under ~40 visible characters with realistic values.
import { separator } from "../hud/presets.js";
import { boardTitle, defaultBoard } from "./floating_render.js";

function board(key) {
    return { kind: "board", name: boardTitle(key), header: { text: boardTitle(key), color: "§6", bold: true }, board: defaultBoard(key, 10) };
}

export const PRESETS = [
    {
        name: "Welcome Sign",
        about: "Online, richest and time",
        spec: () => ({
            kind: "text",
            name: "Welcome Sign",
            header: { text: "{server}", color: "", bold: false },
            lines: [
                "§7Welcome to the server!",
                separator(22, "§8", "-"),
                "§7Players online: §f{online}",
                "§7Richest: §f{richest} §8({currency}{richestmoney})",
                "§7Day §f{day} §8- §7time §f{clock}",
            ],
        }),
    },
    { name: "Top Money", about: "The ten richest players", spec: () => board("money") },
    { name: "Top Kills", about: "Top ten by kills", spec: () => board("kills") },
    { name: "Top Mined", about: "Top ten by blocks mined", spec: () => board("mined") },
    { name: "Top Playtime", about: "Top ten by time played", spec: () => board("playtime") },
    {
        name: "Rules Sign",
        about: "Live copy of your rules",
        spec: () => ({
            kind: "text",
            name: "Rules Sign",
            header: { text: "{rulestitle}", color: "§6", bold: true },
            lines: [separator(24, "§8", "-"), "{rules}"],
        }),
    },
];

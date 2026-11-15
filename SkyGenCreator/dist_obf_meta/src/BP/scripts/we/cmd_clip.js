import { command } from "../core/cmd.js";
import { doCopy, doCut, doFlip, doPaste, doRotate, doSchem } from "./clipops.js";

function builder(name, description, params, handler) {
    command({ name, description, permission: "builder", params }, handler);
}

builder("copy", "Copy the selection to your clipboard", [], (ctx) => {
    doCopy(ctx.player);
});

builder("cut", "Copy the selection and clear it", [], (ctx) => {
    doCut(ctx.player);
});

builder("paste", "Paste your clipboard where you stand", [{ name: "skipair", type: "bool", optional: true }], (ctx, skipAir) => {
    doPaste(ctx.player, !!skipAir);
});

builder("rotate", "Turn the clipboard 90, 180 or 270 degrees", [{ name: "degrees", type: "int" }], (ctx, degrees) => {
    doRotate(ctx.player, degrees);
});

builder("flip", "Mirror the clipboard along x or z", [{ name: "axis", type: "enum", values: ["x", "z"] }], (ctx, axis) => {
    doFlip(ctx.player, axis);
});

builder(
    "schem",
    "Save, load, list or delete a saved build",
    [
        { name: "action", type: "enum", values: ["save", "load", "list", "delete"] },
        { name: "name", type: "string", optional: true },
    ],
    (ctx, action, name) => {
        doSchem(ctx.player, action, name);
    },
);

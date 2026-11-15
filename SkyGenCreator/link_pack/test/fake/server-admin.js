// Fake @minecraft/server-admin: just the variables / secrets the link pack reads. Tests set the
// values the way a server admin would write config/<module uuid>/variables.json.
const vars = new Map();

export class SecretString {
    constructor(value) {
        Object.defineProperty(this, "_v", { value, enumerable: false });
    }
    toString() {
        return "[SecretString]";
    }
}

export const variables = {
    get names() {
        return [...vars.keys()];
    },
    get(name) {
        if (typeof name !== "string") throw new TypeError("variables.get needs a string");
        return vars.has(name) ? structuredClone(vars.get(name)) : undefined;
    },
};

export const secrets = {
    names: [],
    get() {
        return undefined;
    },
};

export const adminControl = {
    /** Replace every variable (as if variables.json were rewritten). */
    set(obj) {
        vars.clear();
        for (const [k, v] of Object.entries(obj ?? {})) vars.set(k, v);
    },
};

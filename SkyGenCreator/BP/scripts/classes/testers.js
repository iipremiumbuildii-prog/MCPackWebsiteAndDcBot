// classes/testers.js - who may wield every class's gear to test it. The owner: "make the admin tag and
// the owner tag be able to wield the items to test them". Testers (the Owner and Admin chat ranks and
// pack admins) are never class-locked: they hit and shoot with any class weapon, wear any class
// armour, trigger its relic power and cast its class's spells with it.
// No imports, so every classes file can use it: index.js plugs in the real checks at init. Until then
// (and in unit tests that never call setTesters) nobody is a tester.

/** @type {(player: any) => boolean} */
let isRank = () => false;
/** @type {(typeId: string) => string | undefined} */
let classOfWeapon = () => undefined;

/** index.js: who counts (social/chatranks.js holdsAdminRank) and a weapon's class (items.js weaponClassOf). */
export function setTesters(check, weaponClass) {
    isRank = check;
    classOfWeapon = weaponClass;
}

/** May this player wield, wear and use every class's gear? */
export function isTester(player) {
    try {
        return !!player && !!isRank(player);
    } catch {
        return false; // a player mid-leave: tags can't be read
    }
}

/** The class of `typeId` when a tester holds another class's weapon (their spells cast with it), else undefined. */
export function testerClassOf(player, typeId, ownClassId) {
    const id = typeId ? classOfWeapon(typeId) : undefined;
    return id && id !== ownClassId && isTester(player) ? id : undefined;
}

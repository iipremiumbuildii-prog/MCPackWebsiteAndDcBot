// social/index.js — Teams, Teleport Requests, Rules, Daily Reward, Bank, Referrals and Chat Ranks.
// main.js imports this for side effects; it wires the module into the shared registry.
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import "./commands.js";
import { hud as teamsHud } from "./teams.js";
import { teamsAdminMenu, teamsPlayerMenu } from "./teams_menu.js";
import { tpaAdminMenu, tpaPlayerMenu } from "./tpa.js";
import { rulesAdminMenu, rulesPlayerMenu } from "./rules.js";
import { dailyAdminMenu, dailyPlayerMenu } from "./daily.js";
import { bankAdminMenu, bankPlayerMenu, hud as bankHud, initBank } from "./bank.js";
import { initReferrals, referralHud } from "./referrals.js";
import { referralsPlayerMenu } from "./referrals_menu.js"; // admins reach Referrals via Moderation
import { initChat } from "./chat.js";
import { initTeamBank } from "./teambank.js";
import { chatRankHud, initChatRanks } from "./chatranks.js";
import { chatRanksAdminMenu } from "./chatranks_menu.js";

registerModule({
    id: "social",
    init() {
        initBank();
        initTeamBank(); // team bank: disband payouts, missed daily interest, the daily payout pass
        initReferrals();
        initChatRanks(); // seeds the default chat ranks once, applies offline changes on join
        initChat(); // chat tags - only when the beta chat event exists (see chat.js)
    },
    adminMenu: [chatRanksAdminMenu, teamsAdminMenu, tpaAdminMenu, rulesAdminMenu, dailyAdminMenu, bankAdminMenu],
    playerMenu: [teamsPlayerMenu, tpaPlayerMenu, rulesPlayerMenu, dailyPlayerMenu, bankPlayerMenu, referralsPlayerMenu],
    hud(player) {
        return { ...teamsHud(player), ...bankHud(player), ...referralHud(player), ...chatRankHud(player) };
    },
});

import{giveRewards as r}from"../core/rewards.js"
import{addStat as e,getStat as o}from"../core/stats.js"
export const REWARD_EARNED="rewardEarned"
export function payRewards(t,a){const n=o(t,"earned"),s=r(t,a??[]),E=o(t,"earned")-n
return E>0&&e(t,REWARD_EARNED,E),s}
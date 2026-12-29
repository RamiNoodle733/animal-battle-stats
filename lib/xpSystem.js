/**
 * XP & Leveling System Configuration
 * 
 * Centralized config for the leveling system.
 * Server-authoritative - frontend mirrors these values for display.
 * 
 * XP already earned within a level carries into the new curve on the next grant.
 * Read old saves on today's curve. Only an actual grant writes the lift.
 */

// ==================== XP REWARDS CONFIG ====================
const XP_REWARDS = {
    // Voting actions
    vote: { xp: 5, bp: 0, description: 'Vote on power rankings' },
    daily_matchup_vote: { xp: 10, bp: 2, description: 'Vote on daily matchup' },
    
    // Comment actions
    comment: { xp: 10, bp: 0, description: 'Post a comment' },
    reply: { xp: 5, bp: 0, description: 'Reply to a comment' },
    
    // Tournament actions
    tournament_participate: { xp: 25, bp: 5, description: 'Complete a tournament' },
    tournament_win: { xp: 50, bp: 10, description: 'Win a tournament' },
    battle_won: { xp: 15, bp: 3, description: 'Win a battle' },
    
    // Daily bonuses
    daily_login: { xp: 20, bp: 2, description: 'Daily login bonus' },
    first_vote_of_day: { xp: 10, bp: 1, description: 'First vote of the day' }
};

// BP rewards for leveling up (by level reached)
const LEVEL_UP_BP_REWARDS = {
    default: 5,      // Base BP for leveling up
    milestone_10: 25,  // Every 10 levels
    milestone_25: 50,  // Every 25 levels
    milestone_50: 100, // Level 50
    milestone_100: 500 // Level 100 (pre-prestige)
};

// ==================== XP CURVE FUNCTIONS ====================

/**
 * Calculate XP needed to go from `level` to `level + 1`
 * Formula: 25 + 1.75*x + 0.01*x^2 rounded to nearest 5
 * where x = level - 1
 */
function xpToNext(level) {
    if (level >= 100) return Infinity; // Can't level past 100
    if (level < 1) return 25;
    
    const x = level - 1;
    const raw = 25 + 1.75 * x + 0.01 * x * x;
    // Round to nearest 5
    return Math.max(25, Math.round(raw / 5) * 5);
}

/**
 * Calculate total XP needed to reach a level from level 1
 */
function totalXpForLevel(targetLevel) {
    if (targetLevel <= 1) return 0;
    
    let total = 0;
    for (let lvl = 1; lvl < targetLevel; lvl++) {
        total += xpToNext(lvl);
    }
    return total;
}

/**
 * Calculate level and remaining XP from total XP
 * Returns { level, xp, xpToNext, isPrestigeReady }
 */
function calculateLevelFromTotalXp(totalXp) {
    let level = 1;
    let remainingXp = totalXp;
    
    while (level < 100) {
        const needed = xpToNext(level);
        if (remainingXp < needed) break;
        remainingXp -= needed;
        level++;
    }
    
    return {
        level,
        xp: remainingXp,
        xpToNext: xpToNext(level),
        isPrestigeReady: level >= 100
    };
}

/**
 * Process XP award and calculate level ups
 * Returns the new state and any level ups that occurred
 */
function processXpAward(currentLevel, currentXp, xpAwarded) {
    let level = currentLevel;
    let xp = currentXp + xpAwarded;
    const levelsGained = [];
    let totalBpEarned = 0;
    
    // Process level ups
    while (level < 100) {
        const needed = xpToNext(level);
        if (xp < needed) break;
        
        xp -= needed;
        level++;
        levelsGained.push(level);
        
        // Calculate BP reward for this level
        totalBpEarned += getBpForLevelUp(level);
    }
    
    return {
        level,
        xp,
        xpToNext: xpToNext(level),
        levelsGained,
        totalBpEarned,
        isPrestigeReady: level >= 100
    };
}

/**
 * Get BP reward for reaching a specific level
 */
function getBpForLevelUp(level) {
    if (level === 100) return LEVEL_UP_BP_REWARDS.milestone_100;
    if (level === 50) return LEVEL_UP_BP_REWARDS.milestone_50;
    if (level % 25 === 0) return LEVEL_UP_BP_REWARDS.milestone_25;
    if (level % 10 === 0) return LEVEL_UP_BP_REWARDS.milestone_10;
    return LEVEL_UP_BP_REWARDS.default;
}

const LEVEL_FIELDS = 'level xp lifetimeXp prestige prestigeFrom';

function levelBadge(user) {
    return { level: progressOf(user).level, ...(user?.prestige > 0 && { prestige: user.prestige }) };
}

const pendingBadge = user => user?.prestige > 0 && user.prestigeFrom == null;

// Pay any old curve correction and every level crossed by the overflow in the same write.
function processPrestige(user) {
    const before = grantProgress(user, 0);
    if (before.level < 100) return null;
    const pending = pendingBadge(user);
    const after = processXpAward(1, 0, before.xp);
    return {
        level: after.level,
        xp: after.xp,
        prestige: (user.prestige || 0) + Number(!pending),
        prestigeFrom: (user.lifetimeXp || 0) - before.xp,
        bonus: pending ? 0 : 1000,
        levelCoins: before.totalBpEarned + after.totalBpEarned
    };
}

// Balances already include both sets of level payouts. Combine only the two
// unfinished climbs, including earned progress on a former, faster curve.
function combinedProgress(target, source) {
    const prestige = (target.prestige || 0) + (source.prestige || 0);
    const lifetimeXp = (target.lifetimeXp || 0) + (source.lifetimeXp || source.xp || 0);
    const pending = pendingBadge(target) || pendingBadge(source);
    const unspent = user => {
        const { level, xp } = progressOf(user);
        return xp + (pendingBadge(user) ? 0 : totalXpForLevel(level));
    };
    const rest = unspent(target) + unspent(source);
    const { level, xp } = pending ? { level: 100, xp: rest } : calculateLevelFromTotalXp(rest);
    return {
        level, xp, lifetimeXp, prestige,
        prestigeFrom: prestige && !pending ? lifetimeXp - rest : undefined,
        prestigeAt: prestige ? lifetimeXp + totalXpForLevel(100) : undefined
    };
}

/**
 * Get XP reward config for an action
 */
function getRewardConfig(action) {
    return XP_REWARDS[action] || null;
}

/**
 * Never use a lower curve to replace a higher earned level.
 */
function progressOf(user) {
    const valid = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
    const stored = Math.max(1, valid(user?.level));
    const start = Number.isSafeInteger(user?.prestigeFrom) ? user.prestigeFrom : 0;
    const curve = calculateLevelFromTotalXp(Math.max(0, valid(user?.lifetimeXp) - start));
    // A paid badge with no starting point is waiting for its first restart.
    // Its saved overflow is authoritative even if two accounts have been joined.
    if (pendingBadge(user)) {
        const extra = stored === 100 && user.xp != null ? valid(user.xp) : curve.level === 100 ? curve.xp : 0;
        return { level: 100, xp: extra, xpToNext: Infinity };
    }
    const level = Math.max(stored, curve.level);
    const xp = stored < level ? curve.xp : Math.max(valid(user?.xp), stored === curve.level ? curve.xp : 0);
    return { level, xp, xpToNext: xpToNext(level) };
}

// Only levels crossed by new XP belong in the animation. Pay the correction
// together with the grant, so the saved level is also its receipt.
function grantProgress(user, xp) {
    const before = progressOf(user);
    const result = processXpAward(before.level, before.xp, xp);
    const old = pendingBadge(user) ? 100 : Number.isSafeInteger(user.level) && user.level > 0 ? user.level : 1;
    for (let level = old + 1; level <= before.level; level++) result.totalBpEarned += getBpForLevelUp(level);
    return { ...result, lifted: old < before.level };
}

function buildProgressionPayload(user) {
    const { level, xp, xpToNext: xpNeeded } = progressOf(user);
    const next = level >= 100 && processPrestige(user);
    return {
        level,
        xp,
        xpToNext: xpNeeded,
        xpPercent: xpNeeded === Infinity ? 100 : Math.min(100, Math.round((xp / xpNeeded) * 100)),
        prestige: user.prestige || 0,
        lifetimeXp: user.lifetimeXp || 0,
        battlePoints: user.battlePoints || 0,
        isPrestigeReady: Boolean(next),
        ...(next && { nextPrestige: { prestige: next.prestige, level: next.level, bonus: next.bonus, levelCoins: next.levelCoins } })
    };
}

module.exports = {
    LEVEL_FIELDS, levelBadge, combinedProgress,
    XP_REWARDS,
    LEVEL_UP_BP_REWARDS,
    xpToNext,
    totalXpForLevel,
    calculateLevelFromTotalXp,
    progressOf,
    grantProgress,
    processXpAward,
    getBpForLevelUp,
    processPrestige,
    getRewardConfig,
    buildProgressionPayload
};

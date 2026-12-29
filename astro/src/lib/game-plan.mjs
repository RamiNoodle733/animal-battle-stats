// Reading today's opponents must not load the fight or scoring code.
export function dayAt(plan, day) {
    if (!plan || !Number.isSafeInteger(day) || day < plan.first) return null;
    const index = (day - plan.first) % plan.days.length;
    return { fights: plan.days[index], best: plan.best[index] };
}

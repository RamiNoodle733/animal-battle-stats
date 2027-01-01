// Only English needs this calendar, the trait questions and the friends' table.
import plan from '../../../data/rare-days.json';
import * as daily from '../lib/rare-daily.mjs';
import { makeLeague } from './extreme-diff-league.js';
import { makeRarePay } from './rare-pay.js';
import { playEnglish } from './rare-spawn.js';

playEnglish(plan, daily, makeLeague, makeRarePay);

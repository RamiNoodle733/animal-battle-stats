import { KINDS } from './rare.mjs';
import { CODE, LENGTH } from './again.mjs';
import { DRIVE, OPEN } from './heard.mjs';
import { smallRoad } from './rare-editions.mjs';

export const ROAD_CODE = 'm' + CODE;
export const isDrive = code => code?.length === LENGTH + 1 && code[0] === 'm';
export const newRules = (day, code, tongue = 'en') => smallRoad(tongue) || (tongue === 'en' && (code ? isDrive(code) : OPEN && day >= DRIVE));

// A drive needs kinder steps than the points of the seven questions: a lion is 26 miles there, not 10. 1,000 look-ups a month or fewer are 100 in both.
export const milesOf = (looks) => Math.round(Math.max(10, Math.min(100, 10 + 90 * Math.log(250000 / Math.max(1, looks)) / Math.log(250))));
// the same look-ups keep their word and their color
export const STEPS = [0, 50, 65, 79, 93].map((from, i) => ({ ...KINDS[i], from }));
export const stepOf = (miles) => STEPS.filter(({ from }) => miles >= from).pop();

export const postWarning = 'Leave out phone numbers, usernames, ages and other personal details. Everybody can read this.';
export const nameWarning = 'Pick a name without contact details.';

// The rule for all of it: whatever is unclear passes. "epic_lion" is a name and "10 wolves win either way" is a comment.
// test/contact.test.js holds a list of both kinds. Add a line there before you change a pattern here.
const talk = 'snap ?chat|snap|instagram|insta|ig|sc|discord|tik ?tok|whats ?app|telegram|facebook|fb|messenger|twitter|kik|facetime|skype|google ?chat';
const play = 'you ?tube|yt|twitch|roblox|fortnite|epic games|xbox|playstation|psn|steam|minecraft';
const named = '(?:' + talk + '|' + play + ')';
// These are ordinary words too, so they only count in "my ... is".
const any = '(?:' + talk + '|' + play + '|dc|x|epic|zoom)';
const asking = new RegExp(String.raw`\b(?:what'?s|what is|tell me|give me|send me|drop) (?:ur|your) ${named}\b(?! (?:games?|videos?|channel|server|page)\b)`);
const invitation = new RegExp(String.raw`\bmy ${any}(?: (?:user(?:name)?|name|tag|id|handle|gamertag))?(?: is\b| *[:=]|'s\b)(?! (?:down|lag\w*|broken|bugged|slow|not|so|full|dead|better|bad|good|gone|banned|frozen|crashing|too|really)\b)|\b(?:ur|your) ${named}\b *\?`);
const tagged = new RegExp(String.raw`\b${named}(?: *[:=]| (?:is )?(?=[\w.]{3})[a-z][a-z.]*[_0-9]|_[a-z0-9]|\.[a-z.]*[_0-9]| (?:user ?name|user|name|tag|id|handle|gamertag) *[:=])|\buser ?name *[:=] *\w|[a-z0-9_]#\d{4}(?!\d)`);
// In a name only an app where people write to each other counts, and the short ones only with a number behind them.
const joined = /(?:^|[^a-z0-9])(?:(?:snap ?chat|instagram|insta|discord|tik ?tok|whats ?app|facebook)[ ._:-]+(?!fan|kid|king|queen|mod|lover|star|famous|kill|nitro)[a-z0-9]|snap(?::|[ ._]+[a-z._]*\d)|(?:sc|ig|kik|fb|telegram|skype)(?::|[ ._]+[a-z._]*\d)|dc *:)/;
const compact = /^(?:snapchat|instagram|insta(?!n|g|ll|b)|discord(?!ant|ip|er)|tiktok(?!er)|whatsapp|facebook)[a-z]{0,20}\d{2,}|(?:^|[^a-z])(?:gmail|hotmail|icloud|protonmail)(?:[^a-z]|$)/;
const request = /\b(?:add me\b(?! (?:to|in|into|as|on) (?:the|this|our|that|an?)\b)|(?:dm|pm|message|text) me\b|snap me(?= *(?:$|[.,!?:@]|pls\b|please\b|at\b|on\b|my\b|[a-z.]*[_0-9]))|call me (?:at|on)\b(?! (?:the|an?)\b)|hmu\b|hit me up\b|(?:friend|follow|find|join) me on\b(?! (?:the|this|here|page|place|our|that|top|an?)\b)|my (?:user ?name|handle|tag) on\b(?! (?:here|this|the|abs)\b)|(?:give|send|tell) me (?:ur|your) (?:phone |cell )?number\b(?! ?(?:one|two|three|[1-3])\b)|my (?:phone |cell )?number is\b)/;
// Endings that nobody starts a sentence with. "this.it was" and "wins.fr" are a missing space, so the others need a path behind them.
const strong = new Set('com net org gg io tv co ly app xyz link site online info edu gov biz uk mobi'.split(' '));
const endings = new Set([...strong, ...'be me shop us ca au de fr ru jp in ai dev pro live chat social cc to club top fun games game win page tech web store space cloud vip eu it es nl br pl digital name news world pics video work click lol bio'.split(' ')]);
const providers = /\b\w+ +(?:gmail|hotmail|yahoo|outlook|icloud|protonmail|aol|example) +(?:com|net|org)\b/;
const between = "(?!(?:the|an?|this|that|my|your|our|his|her|their|off|down|up|in|on|of|cross|same|every|each|some|any|no|either|half|other|only|all|side|rail|long|open|dirt|way|lane|first|second|third|last|1st|2nd|3rd|[4-9]th|right|wrong|best|worst|big|far|un|una|percent|times|years?|feet|lbs|pounds)\\b)";
const street = new RegExp(String.raw`\b\d{1,6} +(?:[a-z0-9'-]{1,36} ){0,2}${between}[a-z0-9'-]{1,36} (?:street|avenue|road|rd|lane|ln|boulevard|blvd|parkway)\b|\b\d{2,6} +${between}[a-z0-9'-]{3,36} (?:ave|st|way|place|drive|dr|court|ct|circle|terrace|pl)\b(?= *(?:$|[,;.!]))|\bi live (?:at|on) (?:\d|[a-z'-]+ (?:street|st|avenue|ave|road|rd|lane)\b)|\bmy (?:home )?address(?: is\b| *:)`);
const young = '(?:[4-9]|1[0-7]|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)';
const years = new RegExp(String.raw`\bi(?:'m|m| am| (?:just )?turned) (?:only |just |like |almost )?${young}(?= *(?:$|[,;!?)]|\.(?!\d)|y(?:o|rs?|ears?)\b|y/o|(?:and|but|so|btw|lol|too|now|today|pls|please|bro|idk|cuz|because)\b(?! \d)))|\bas an? ${young}[ -]?(?:year|yr)s?[ -]?old\b`);
const grade = /\b(?:i(?:'m|m| am) (?:in )?(?:the |a )?)?(?:[1-9]|1[0-2])(?:st|nd|rd|th) grader? here\b|\bi(?:'m|m| am) (?:in |a )(?:the )?(?:[1-9]|1[0-2])(?:st|nd|rd|th) grader?\b/;
const school = /\b(?:my school is (?!(?:so|closed|block\w*|boring|out|not|the|an?|on|in|bad|good|great|cool|fun|lame|trash|doing|playing|using|really|very|too|like|gonna|having|about|literally|super)\b)[a-z]|i (?:go to|attend|study at) (?!school\b)[\w'-]{1,35} (?:[\w'-]{1,35} )?(?:elementary|primary|middle|high|academy|school)\b|my (?:full )?name is (?!(?:not|on|in|at|the|an?|also|now|still|so|too|just|really|like|pretty|better|good|bad|gonna|going|hard|long)\b)[a-z'-]+ (?!(?:and|but|or|i|from|on|here|in|is|the|too|so|lol|btw|not|because|cuz|at|my|it|bro|yes|no|what|with|for|he|they|we|you)\b)[a-z'-]{2,})/;
// Its name, with capitals: "Fern Hill High School", but not "I learned this in high school".
const schoolName = /\b(?!(?:In|At|The|My|Our|Your|To|From|Since|After|Before|During|Like|And|Or|For|Old|New|A)\b)[A-Z][a-z'-]+ (?:Elementary|Middle|Primary|High) School\b/;

function online(text) {
    if (!/[.@]|\b(?:https?|dot|gmail|hotmail|yahoo|outlook|icloud|protonmail|aol|example)\b/.test(text)) return null;
    // Keep spaces around a sentence break. Treat written punctuation as part of a host.
    const s = text.replace(/ ?[[(] ?(at|dot) ?[\])] ?/g, (_, word) => word === 'at' ? '@' : '.')
        .replace(/ \. ?(?=[a-z]{2,16}\b)/g, '.').replace(/ +dot +/g, '.').replace(/ +at +(?=[\w-]{1,63}\.(?:com|net|org|edu|gov|co|io)\b)/g, '@');
    if (providers.test(s) || /[\w+.-] *@ *(?=[\w-]*[a-z])[\w-]{1,63} *\. *[a-z]{2}/.test(s)) return 'email';
    // Read each host once. Check the whole host so a lookalike suffix never gets the exception.
    for (const match of s.matchAll(/(?:https?:\/\/|www\.)?[\w.-]+/g)) {
        const token = match[0];
        let endOfHost = token.length;
        while (endOfHost && token[endOfHost - 1] === '.') endOfHost--;
        const host = token.slice(0, endOfHost).replace(/^https?:\/\//, '');
        const after = s[match.index + token.length];
        if ((host === 'animalbattlestats.com' || host.endsWith('.animalbattlestats.com')) && after !== '@') continue;
        if (/^(?:https?:\/\/|www\.)/.test(token)) return 'link';
        const dot = host.lastIndexOf('.');
        if (dot < 1) continue;
        const parts = host.split('.').slice(1);
        if (parts.some(part => strong.has(part)) || host === 'youtu.be' || (after === '/' && endings.has(parts.at(-1)))) return 'link';
    }
    if (/\bhttps?\b(?!:\/\/[\w.-])|\bwww\.(?![\w.-])/.test(s)) return 'link';
    return null;
}

const digits = /\d+|\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?![a-z])/g;
function phone(text) {
    // Dates, years, decimals and separate match scores split runs. A list of scores is not one long number.
    const s = text.replace(/\b(?:19|20)\d\d-\d\d?-\d\d?\b|\b\d{1,2}-\d{1,2} \d{1,2}-\d{1,2}\b/g, '|')
        .replace(/\b(?:19|20)\d\d ?- ?(?:19|20)\d\d\b/g, '|')
        .replace(/(^|[^\d.])\d{1,4}\.\d{1,2}(?![\d.])/g, '$1|')
        .replace(/\b[1-9]\d{0,2}(?: ?000){2,}(?! ?\d)|\b(\d)\1{6,}\b/g, '|')
        .replace(/\b\d{1,4}00 ?- ?\d{1,4}00\b|\b\d{1,6} ?- ?\d{1,6} ?(?:lbs?|pounds?|kgs?|kilos?|g|grams?|tons?|psi|mph|kph|km|mm|cm|m|ft|feet|inches|points?|years?|[hbx]p)\b/g, '|');
    let count = 0, end = 0, groups = 0, hundreds = true, same = true, first;
    const found = () => count >= 7 && !(same && groups === count) && !(hundreds && groups >= 3);
    for (const match of s.matchAll(digits)) {
        const gap = s.slice(end, match.index);
        if (/[^ +.()[\]-]/.test(gap)) {
            if (found()) return true;
            count = groups = 0;
            hundreds = same = true;
        }
        const d = match[0];
        if (!groups) first = d;
        same &&= d === first && d.length === 1 && (!groups || gap === ' ');
        hundreds &&= /^\d00$/.test(d) && (!groups || gap === ' ');
        count += /^\d/.test(d) ? d.length : 1;
        groups++;
        if (found()) return true;
        end = match.index + d.length;
    }
    return found();
}

// A row of 0 and 1, a round million or 123456789 in a name is no number to call.
const harmless = digits => /^[01]+$|^\d0{5,}$/.test(digits) || '01234567890'.includes(digits);

export function contactIn(text, { name = false } = {}) {
    if (typeof text !== 'string' || !text) return null;
    const plain = text.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '')
        .replace(/[’‘]/g, "'").replace(/[\u2010-\u2014\u2212]/g, '-').replace(/\s+/g, ' ').trim();
    const raw = plain.toLowerCase();
    // Only digits that stand together, an o or l among them, can be a number to call: "leo2012bear2015" is two years.
    const inName = name ? raw.slice(0, 200).replace(/(\d)o(?=\d)/g, (_, d) => d + '0').replace(/(\d)l(?=\d)/g, (_, d) => d + '1').split(/\p{L}+/u).map(part => part.replace(/\D/g, '')).sort((a, b) => b.length - a.length)[0] : '';
    if (inName.length >= 7 && !harmless(inName)) return 'phone';
    const s = raw.replace(/\b[a-z](?:[ .][a-z]\b)+/g, word => word.replace(/[ .]/g, ''))
        .replace(/\$nap|sn[@4]p/g, 'snap').replace(/1nsta/g, 'insta');
    const link = online(s);
    if (link) return link;
    if (/@[\p{L}\p{N}_.]/u.test(s) || (name ? raw.includes('@') || joined.test(s) || compact.test(s) : tagged.test(s)) ||
        asking.test(s) || invitation.test(s) || request.test(s)) return 'handle';
    if (inName.length < 7 && /\d|zero|oh|one|two|three|four|five|six|seven|eight|nine/.test(s) && phone(s)) return 'phone';
    if (street.test(s)) return 'address';
    if (years.test(s) || grade.test(s)) return 'age';
    if (school.test(s) || schoolName.test(plain)) return 'school';
    return null;
}

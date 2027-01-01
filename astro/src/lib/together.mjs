/* global URLSearchParams */
// Calls that may go to our server as one request: scripts/together.js puts them together and edge/together.mjs takes them apart.
// Everything that isn't named here goes out by itself.
export const TOGETHER = true;
export const WHERE = '/api/together';
export const MOST = 24;
// true: nobody waits for the answer, so it can wait for company.
const KINDS = new Map([
    ['GET /api/auth me', false],
    ['GET /api/auth world', false],
    ['GET /api/auth providers', false],
    ['GET /api/auth name', false],
    ['POST /api/auth world', false],
    ['GET /api/community week', false],
    ['GET /api/live', false],
    ['POST /api/community ping', true],
    ['POST /api/community visit', true],
    ['POST /api/animals notify', true],
    ['POST /api/tally', true]
]);
export function toldOnly(method, address) {
    const [path, search = ''] = String(address).split('?');
    const action = new URLSearchParams(search).get('action');
    return KINDS.get(method + ' ' + path + (action ? ' ' + action : ''));
}

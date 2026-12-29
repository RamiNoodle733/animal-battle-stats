'use strict';

// What Chrome and Safari's engine report when a page is left while something was still on its way: a change of pages with a
// transition, a part of a script, a question to the server. None of it is an error of the page.
const LEFT = /ViewTransition|Transition was|Importing a module script failed|due to access control checks|ResizeObserver loop completed with undelivered/;

module.exports = { LEFT };

// The looks of a fight review (styles/review.css) come with the review: few open one, and every visitor of the game loaded them.
import css from '../styles/review.css?inline';

const sheet = document.createElement('style');
sheet.textContent = css;
document.head.append(sheet);

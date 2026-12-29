import styles from '../styles/field-guide.css?inline';

// The mountains behind the title, at the very address the styles ask for: asked for early, and only once.
export const valley = styles.match(/url\(["']?([^"')]*mountains-800[^"')]*)/)[1];
export default styles;

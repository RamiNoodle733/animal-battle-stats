// Polish letters for the site's two fonts, loaded only when the page speaks Polish (scripts/tongue.js). Not as CSS files:
// the build would put those into every page.
import inter400 from '@fontsource/inter/files/inter-latin-ext-400-normal.woff2?url';
import inter600 from '@fontsource/inter/files/inter-latin-ext-600-normal.woff2?url';
import inter700 from '@fontsource/inter/files/inter-latin-ext-700-normal.woff2?url';
import inter800 from '@fontsource/inter/files/inter-latin-ext-800-normal.woff2?url';
import display700 from '@fontsource/big-shoulders-display/files/big-shoulders-display-latin-ext-700-normal.woff2?url';
import display800 from '@fontsource/big-shoulders-display/files/big-shoulders-display-latin-ext-800-normal.woff2?url';
import display900 from '@fontsource/big-shoulders-display/files/big-shoulders-display-latin-ext-900-normal.woff2?url';

for (const [family, files] of [['Inter', { 400: inter400, 600: inter600, 700: inter700, 800: inter800 }], ['Big Shoulders Display', { 700: display700, 800: display800, 900: display900 }]]) {
    for (const [weight, file] of Object.entries(files)) document.fonts.add(new FontFace(family, `url("${file}")`, { weight, display: 'swap', unicodeRange: 'U+100-24F' }));
}

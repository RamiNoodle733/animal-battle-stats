// The comparison is sorted largest first. A departing animal can still be fading out.
export function sizeGround(stage) {
    function paint() {
        if (stage.closest('.is-coming')) return;
        const subject = stage.querySelector('[data-ground]:not([data-gone])');
        const image = subject?.querySelector('img');
        if (image?.complete && image.naturalWidth) {
            stage.style.setProperty('--ground', `url("/images/grounds/${subject.dataset.ground}-800.webp")`);
        } else {
            stage.style.removeProperty('--ground');
        }
    }
    stage.addEventListener('load', paint, true);
    return paint;
}

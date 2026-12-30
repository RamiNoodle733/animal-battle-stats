import { measure } from './analytics.js';

// One impression per rendered control, even when the player scrolls away and back.
export function whenSeen(node, name) {
    if (!window.IntersectionObserver) return () => {};
    const observer = new IntersectionObserver(entries => {
        if (!node.isConnected) return stop();
        if (document.hidden || !entries.some(e => e.intersectionRatio >= .5)) return;
        stop();
        measure(name);
    }, { threshold: .5 });
    function watch() {
        if (!node.isConnected) return stop();
        observer.disconnect();
        if (!document.hidden) observer.observe(node);
    }
    function stop() {
        observer.disconnect();
        document.removeEventListener('visibilitychange', watch);
    }
    document.addEventListener('visibilitychange', watch);
    watch();
    return stop;
}

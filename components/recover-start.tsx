// The page can't start without its scripts. When one fails to load, as can
// happen just after a new version is out, this loads the page once more. It has
// to run before those scripts, so it is part of the page itself.
const recover = `addEventListener('error', function (event) {
    var src = event.target && event.target.src
    if (!src || src.indexOf('/_next/static/') < 0) return
    if (document.readyState === 'complete') return
    var last = Number(sessionStorage.getItem('ck-recovered'))
    if (Date.now() - last < 60000) return
    sessionStorage.setItem('ck-recovered', Date.now())
    location.reload()
}, true)`

export const RecoverStart = () => (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: our own fixed text
    <script dangerouslySetInnerHTML={{ __html: recover }} />
)

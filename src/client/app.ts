if (document.documentElement.dataset.dev === 'true') {
  let version = document.documentElement.dataset.version || ''
  const poll = async () => {
    try {
      const v = await (
        await fetch((document.documentElement.dataset.base || '') + '/__version')
      ).text()
      if (version && version !== v) location.reload()
      version = v
    } catch {}
  }
  void poll()
  setInterval(poll, 650)
}
import './main.ts'
if (document.querySelector('.zoom,.viewer,.gallery,.wave,.chart,.diagram'))
  void import('./media.ts')

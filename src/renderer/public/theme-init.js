(function () {
  var root = document.documentElement
  var fallback = { themeId: 'business', mode: 'dark' }
  var settings = fallback

  try {
    if (window.ditto && window.ditto.settings && window.ditto.settings.getSync) {
      settings = window.ditto.settings.getSync() || fallback
    } else {
      var cached = localStorage.getItem('ditto:appearance')
      if (cached) settings = JSON.parse(cached)
    }
  } catch (error) {
    settings = fallback
  }

  root.dataset.theme = settings.themeId || 'business'
  root.dataset.mode = settings.mode === 'light' ? 'light' : 'dark'
  root.style.colorScheme = root.dataset.mode
})()

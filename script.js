let currentFilter = 'all'
let currentDecade = 'all'
let searchQuery = ''
let sortMode = 'default'
let movies = []

const grid = document.getElementById('moviesGrid')
const statsText = document.getElementById('statsText')
const galleryStates = new WeakMap()
const moviesUrl = 'movies.json'

function matchesFilter (movie) {
  if (currentFilter === 'all') return true
  if (currentFilter === 'cult') return Boolean(movie.cult)
  if (currentFilter === 'Мелодрама') {
    return movie.genre.includes('Мелодрама') || movie.genre.includes('Драма') || movie.genre.includes('Фэнтези')
  }
  if (currentFilter === 'Триллер') {
    return movie.genre.includes('Триллер') || movie.genre.includes('Детектив')
  }
  return movie.genre.includes(currentFilter)
}

function matchesDecade (movie) {
  if (currentDecade === 'all') return true
  if (currentDecade === 'pre80') return movie.year < 1980
  if (currentDecade === '80s') return movie.year >= 1980 && movie.year <= 1989
  if (currentDecade === '90s') return movie.year >= 1990 && movie.year <= 1999
  if (currentDecade === '00s') return movie.year >= 2000 && movie.year <= 2009
  if (currentDecade === '10s') return movie.year >= 2010 && movie.year <= 2019
  return true
}

function updateGalleryBackground (gallery) {
  const index = Number(gallery.dataset.slide)
  if (index === 0) {
    gallery.style.backgroundImage = ''
    return
  }
  const slide = gallery.querySelectorAll('.gallery-slide:not(.is-clone)')[index]
  const img = slide?.querySelector('img')
  const src = img?.getAttribute('src') || img?.dataset.src
  gallery.style.backgroundImage = src ? `url("${src}")` : ''
}

function loadSlideImage (slide) {
  const img = slide?.querySelector('.still-img')
  if (img && !img.getAttribute('src')) img.src = img.dataset.src
}

function updateGalleryUI (gallery, next) {
  const slides = gallery.querySelectorAll('.gallery-slide:not(.is-clone)')
  slides.forEach((slide, i) => {
    slide.setAttribute('aria-hidden', String(i !== next))
    if (i === next) loadSlideImage(slide)
  })

  gallery.querySelectorAll('.slider-dot').forEach((dot, i) => {
    dot.classList.toggle('is-active', i === next)
    if (i === next) dot.setAttribute('aria-current', 'true')
    else dot.removeAttribute('aria-current')
  })

  const caption = gallery.querySelector('.slider-caption')
  caption.textContent = next === 0 ? 'Постер' : `Кадр ${next} из ${slides.length - 1}`
  updateGalleryBackground(gallery)
}

function makeSlideClone (slide) {
  const clone = slide.cloneNode(true)
  clone.classList.add('is-clone')
  clone.setAttribute('aria-hidden', 'true')
  const img = clone.querySelector('img')
  if (img) {
    img.alt = ''
  }
  return clone
}

function setupGallery (gallery) {
  const track = gallery.querySelector('.gallery-track')
  const slides = Array.from(track.querySelectorAll('.gallery-slide'))
  if (!slides.length) return

  // Дубли крайних слайдов делают переход через границу непрерывным.
  const firstClone = makeSlideClone(slides[0])
  const lastClone = makeSlideClone(slides[slides.length - 1])
  track.prepend(lastClone)
  track.append(firstClone)

  galleryStates.set(gallery, {
    track,
    count: slides.length,
    current: 0,
    requested: 0,
    queue: [],
    busy: false,
    timer: null
  })

  track.style.transition = 'none'
  track.style.transform = 'translateX(-100%)'
  track.getBoundingClientRect()
  track.style.transition = ''
}

function processGalleryQueue (gallery) {
  const state = galleryStates.get(gallery)
  if (!state || state.busy) return

  while (state.queue.length) {
    const target = state.queue.shift()
    const from = state.current
    if (target === from) continue

    const { track, count } = state
    let targetPosition = target + 1
    let snapPosition = null

    if (from === count - 1 && target === 0) {
      targetPosition = count + 1
      snapPosition = 1
    } else if (from === 0 && target === count - 1) {
      targetPosition = 0
      snapPosition = count
    }

    loadSlideImage(gallery.querySelectorAll('.gallery-slide:not(.is-clone)')[target])
    if (snapPosition !== null) {
      const clone = track.children[targetPosition]
      const img = clone.querySelector('img')
      if (img) {
        img.loading = 'eager'
        if (img.dataset.src && !img.getAttribute('src')) img.src = img.dataset.src
      }
    }
    state.busy = true
    state.current = target

    let completed = false
    const complete = event => {
      if (completed) return
      if (event && (event.target !== track || event.propertyName !== 'transform')) return
      completed = true
      track.removeEventListener('transitionend', complete)
      if (state.timer !== null) {
        clearTimeout(state.timer)
        state.timer = null
      }

      if (snapPosition !== null) {
        track.style.transition = 'none'
        track.style.transform = `translateX(-${snapPosition * 100}%)`
        track.getBoundingClientRect()
        track.style.transition = ''
      }

      state.busy = false
      processGalleryQueue(gallery)
    }

    track.addEventListener('transitionend', complete)
    state.timer = setTimeout(complete, 500)
    track.style.transform = `translateX(-${targetPosition * 100}%)`
    return
  }
}

function showSlide (gallery, index, latest = false) {
  const state = galleryStates.get(gallery)
  if (!state) return
  const next = ((index % state.count) + state.count) % state.count

  if (latest) {
    state.queue = [next]
    if (next === state.requested) {
      processGalleryQueue(gallery)
      return
    }
  } else if (next === state.requested) {
    return
  }

  state.requested = next
  gallery.dataset.slide = String(next)
  updateGalleryUI(gallery, next)
  if (!latest) state.queue.push(next)
  processGalleryQueue(gallery)
}

async function loadMovies () {
  statsText.textContent = 'Загружаем фильмы…'
  try {
    const response = await fetch(moviesUrl)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    if (!Array.isArray(data)) throw new TypeError('movies.json должен содержать массив фильмов')
    movies = data
    render()
  } catch (error) {
    statsText.textContent = 'Не удалось загрузить фильмы. Запустите сайт через локальный сервер (npm start).'
    console.error('Не удалось загрузить movies.json:', error)
  }
}

function renderReviews (movie) {
  const positive = movie.reviewsPositive
  const negative = movie.reviewsNegative
  const neutral = movie.reviewsNeutral
  const empty = positive + negative === 0
  const summary = empty
    ? 'рецензий пока нет'
    : `положительных — ${positive}, отрицательных — ${negative}, нейтральных — ${neutral}`

  return `
    <div class="reviews${empty ? ' reviews-empty' : ''}">
      <div class="reviews-head">
        <span class="reviews-title">Рецензии зрителей</span>
        <span class="reviews-source">Кинопоиск</span>
      </div>
      <div class="reviews-bar" role="img" aria-label="Рецензии зрителей с Кинопоиска: ${summary}">
        <span class="reviews-part reviews-positive" style="flex-grow: ${Math.max(positive, 1)}">${positive}</span>
        <span class="reviews-part reviews-negative" style="flex-grow: ${Math.max(negative, 1)}">${negative}</span>
      </div>
    </div>`
}

function render () {
  const list = movies.filter(m => {
    const q = searchQuery.trim().toLowerCase()
    const okSearch = !q || m.ru.toLowerCase().includes(q) || m.en.toLowerCase().includes(q) || String(m.year).includes(q)
    return matchesFilter(m) && matchesDecade(m) && okSearch
  })

  if (sortMode === 'kp-desc') {
    list.sort((a, b) => b.kp - a.kp)
  } else if (sortMode === 'kp-asc') {
    list.sort((a, b) => a.kp - b.kp)
  } else if (sortMode === 'year-asc') {
    list.sort((a, b) => a.year - b.year)
  } else if (sortMode === 'year-desc') {
    list.sort((a, b) => b.year - a.year)
  }

  statsText.textContent = `Показано фильмов: ${list.length} из ${movies.length}`

  grid.innerHTML = list.map((m, idx) => {
    const cultBadge = m.cult ? '<span class="badge-cult">★ Культовое / Редкое</span>' : ''
    const slides = [
      `<figure class="gallery-slide" aria-hidden="false">
        <img class="poster-img" src="${m.poster}" alt="Постер фильма «${m.ru}»" loading="lazy" decoding="async">
      </figure>`,
      ...m.shots.map((shot, i) => `
        <figure class="gallery-slide" aria-hidden="true">
          <img class="still-img" data-src="${shot}" alt="Кадр ${i + 1} из ${m.shots.length} — «${m.ru}»" loading="lazy" decoding="async">
        </figure>`)
    ].join('')
    const dots = Array.from({ length: m.shots.length + 1 }, (_, i) => {
      const label = i === 0 ? 'Постер' : `Кадр ${i} из ${m.shots.length}`
      return `<button type="button" class="slider-dot${i === 0 ? ' is-active' : ''}" data-slide-index="${i}" aria-label="${label}"${i === 0 ? ' aria-current="true"' : ''}></button>`
    }).join('')

    return `
      <article class="card no-poster" data-idx="${idx}">
        <div class="gallery" data-slide="0" role="group" aria-label="Постер и кадры фильма «${m.ru}»">
          <div class="gallery-track">${slides}</div>
          <div class="card-top">
            <div class="top-left">
              <span class="badge-genre">${m.genre}</span>
              ${cultBadge}
            </div>
            <span class="badge-kp">КП ${m.kp.toFixed(1)}</span>
          </div>
          <button type="button" class="slider-btn slider-prev" data-step="-1" aria-label="Предыдущий слайд">‹</button>
          <button type="button" class="slider-btn slider-next" data-step="1" aria-label="Следующий слайд">›</button>
          <div class="slider-bar">
            <span class="slider-caption">Постер</span>
            <div class="slider-dots">${dots}</div>
          </div>
        </div>
        <div class="card-bottom">
          <h2 class="title-ru">${m.ru}</h2>
          <div class="title-en">${m.en} (${m.year})</div>
          <p class="desc"><strong>О чём:</strong> ${m.plot}</p>
          <p class="vibe">${m.vibe}</p>
          ${renderReviews(m)}
          <div class="links">
            <a class="link-btn link-kp" href="${m.kpUrl}" target="_blank" rel="noopener"><span>Кинопоиск</span><span class="link-arrow" aria-hidden="true">↗</span></a>
          </div>
        </div>
      </article>
    `
  }).join('')

  document.querySelectorAll('.card').forEach(card => {
    const poster = card.querySelector('.poster-img')
    const reveal = () => card.classList.remove('no-poster')
    if (poster.complete && poster.naturalWidth > 0) reveal()
    else poster.addEventListener('load', reveal, { once: true })
  })
  document.querySelectorAll('.gallery').forEach(setupGallery)
}

document.getElementById('genreFilters').addEventListener('click', e => {
  if (!e.target.classList.contains('btn')) return
  document.querySelectorAll('#genreFilters .btn').forEach(b => b.classList.remove('active'))
  e.target.classList.add('active')
  currentFilter = e.target.getAttribute('data-filter')
  render()
})

document.getElementById('decadeFilters').addEventListener('click', e => {
  if (!e.target.classList.contains('btn')) return
  document.querySelectorAll('#decadeFilters .btn').forEach(b => b.classList.remove('active'))
  e.target.classList.add('active')
  currentDecade = e.target.getAttribute('data-decade')
  render()
})

document.getElementById('searchInput').addEventListener('input', e => {
  searchQuery = e.target.value
  render()
})

document.getElementById('sortFilters').addEventListener('click', e => {
  const button = e.target.closest('.btn')
  if (!button) return
  document.querySelectorAll('#sortFilters .btn').forEach(b => {
    const isActive = b === button
    b.classList.toggle('active', isActive)
    b.setAttribute('aria-pressed', String(isActive))
  })
  sortMode = button.dataset.sort
  render()
})

grid.addEventListener('click', e => {
  const gallery = e.target.closest('.gallery')
  if (!gallery) return
  const dot = e.target.closest('.slider-dot')
  if (dot) {
    showSlide(gallery, Number(dot.dataset.slideIndex))
    return
  }
  const button = e.target.closest('.slider-btn')
  if (button) showSlide(gallery, Number(gallery.dataset.slide) + Number(button.dataset.step))
})

grid.addEventListener('mouseover', e => {
  const dot = e.target.closest('.slider-dot')
  if (!dot) return
  const gallery = dot.closest('.gallery')
  if (gallery) showSlide(gallery, Number(dot.dataset.slideIndex), true)
})

grid.addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  const gallery = e.target.closest('.gallery')
  if (!gallery) return
  e.preventDefault()
  showSlide(gallery, Number(gallery.dataset.slide) + (e.key === 'ArrowRight' ? 1 : -1))
})

loadMovies()

const hero = document.querySelector('.hero');
const dialog = document.querySelector('#catalog');
const photoNames = ['Общий вид', 'Рукоять', 'Клинок'];
let photo = 0;

// Use the browser's selected image in all layers, including after a resize.
const heroPhoto = hero.querySelector('.photograph img');
const overlays = hero.querySelectorAll('.foreground image');
const catalogPhoto = dialog.querySelector('.product-photo img');
function syncPhoto() {
  const src = heroPhoto.currentSrc;
  if (!src || catalogPhoto.src === src) return;
  for (const layer of overlays) layer.setAttribute('href', src);
  catalogPhoto.src = src;
}
heroPhoto.addEventListener('load', syncPhoto);
syncPhoto();

// Read the sticky sections' real scroll distances only when layout changes.
const balance = document.querySelector('.balance');
const brushMark = balance.querySelector('svg');
const journey = document.querySelector('.journey');
const storyTrack = document.querySelector('.story-track');
const washAnchor = document.getElementById('about');
const motionReduced = matchMedia('(prefers-reduced-motion: reduce)');
let steelAt, paperAt, nightAt, fullTurnAt;
let angle = 0, targetAngle = 0, spinFrame = 0, previousTime = 0;
function turnBrush(now) {
  const dt = Math.max(0, now - previousTime);
  previousTime = now;
  angle += (targetAngle - angle) * (1 - Math.exp(-dt / 90));
  if (Math.abs(targetAngle - angle) < .05) angle = targetAngle;
  brushMark.style.transform = 'rotate(' + angle + 'deg)';
  spinFrame = angle === targetAngle ? 0 : requestAnimationFrame(turnBrush);
}
function updateBalance() {
  const y = window.scrollY;
  const theme = y >= nightAt ? 'night' : y >= paperAt ? 'paper' : y >= steelAt ? 'steel' : 'sakura';
  if (balance.dataset.theme !== theme) balance.dataset.theme = theme;
  // One turn from the hero to the final scene. Only the artwork rotates.
  targetAngle = 360 * Math.max(0, Math.min(1, y / fullTurnAt));
  if (motionReduced.matches) {
    cancelAnimationFrame(spinFrame);
    spinFrame = angle = 0;
    brushMark.style.transform = '';
  } else if (!spinFrame && angle !== targetAngle) {
    previousTime = performance.now();
    spinFrame = requestAnimationFrame(turnBrush);
  }
}
function measureBalance() {
  const mark = balance.getBoundingClientRect();
  const screenY = mark.top + mark.height / 2;
  const wash = washAnchor.offsetTop;
  const run = journey.offsetHeight - journey.querySelector('.exhibit').offsetHeight - wash;
  steelAt = journey.offsetTop - screenY;
  paperAt = journey.offsetTop + run * (motionReduced.matches ? .5 : .53);
  nightAt = storyTrack.offsetTop + (wash ? wash * .51 : -screenY);
  fullTurnAt = Math.max(1, storyTrack.offsetTop + wash);
  updateBalance();
}
const balanceLayout = new ResizeObserver(measureBalance);
for (const section of [hero, journey, storyTrack]) balanceLayout.observe(section);
window.addEventListener('scroll', updateBalance, {passive:true});
window.addEventListener('resize', measureBalance);
motionReduced.addEventListener('change', measureBalance);
measureBalance();

function showPhoto(index) {
  photo = (index + photoNames.length) % photoNames.length;
  hero.dataset.view = photo;
  hero.setAttribute('aria-label', 'Катана HAGANE. ' + photoNames[photo]);
}

balance.onclick = () => showPhoto(0);
document.addEventListener('keydown', event => {
  if (dialog.open || event.altKey || event.ctrlKey || event.metaKey ||
      hero.getBoundingClientRect().bottom < innerHeight / 2) return;
  if (event.key === 'ArrowLeft') showPhoto(photo - 1);
  if (event.key === 'ArrowRight') showPhoto(photo + 1);
});
let start;
hero.addEventListener('touchstart', event => {
  start = event.touches.length === 1 ? event.touches[0] : null;
}, { passive: true });
hero.addEventListener('touchend', event => {
  if (!start) return;
  const dx = event.changedTouches[0].clientX - start.clientX;
  const dy = event.changedTouches[0].clientY - start.clientY;
  if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 1.5)) showPhoto(photo + Math.sign(-dx));
  start = null;
});

document.querySelectorAll('[data-panel]').forEach(button => {
  button.onclick = () => {
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('.close').focus();
  };
});
dialog.querySelector('.close').onclick = () => dialog.close();
dialog.addEventListener('click', event => {
  if (event.target === dialog && event.clientX < dialog.getBoundingClientRect().left) dialog.close();
});
dialog.querySelector('a[href="#details"]').onclick = () => dialog.close();
document.querySelectorAll('footer a[href="#home"]').forEach(link => {
  link.onclick = () => showPhoto(0);
});
dialog.querySelectorAll('[data-view-index]').forEach(button => {
  button.onclick = () => {
    dialog.close();
    showPhoto(Number(button.dataset.viewIndex));
    hero.scrollIntoView();
  };
});

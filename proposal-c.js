const menu = document.querySelector('.mobile-menu');
menu.addEventListener('click', event => {
  if (event.target.closest('a')) menu.open = false;
});
menu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !menu.open) return;
  menu.open = false;
  menu.querySelector('summary').focus();
});

const years = document.querySelector('.timeline-years');
const controls = document.querySelector('.timeline-controls');

function updateTimelineControls() {
  const maxScroll = years.scrollWidth - years.clientWidth;
  controls.hidden = maxScroll <= 1;
  controls.firstElementChild.disabled = years.scrollLeft <= 1;
  controls.lastElementChild.disabled = years.scrollLeft >= maxScroll - 1;
}

controls.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const items = [...years.children];
  const origin = items[0].offsetLeft;
  const offsets = items.map(item => item.offsetLeft - origin);
  const maxScroll = years.scrollWidth - years.clientWidth;
  const stops = offsets.filter(offset => offset < maxScroll);
  stops.push(maxScroll);
  const next = button.dataset.step === '1'
    ? stops.find(offset => offset > years.scrollLeft + 1)
    : stops.findLast(offset => offset < years.scrollLeft - 1);
  if (next !== undefined) years.scrollTo({ left: next });
});

years.addEventListener('scroll', updateTimelineControls, { passive: true });
new ResizeObserver(updateTimelineControls).observe(years);
updateTimelineControls();

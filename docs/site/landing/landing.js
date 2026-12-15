const player = document.querySelector('video');
const steps = [...document.querySelectorAll('.steps button')];
const titles = [
  'Add a research method',
  'Define the experiment with your agent',
  'Track progress and review the results',
  'Save the finding for your next experiment',
  'Bring a teammate’s findings into your project'
];
let current = 0;

function play() {
  player.play().catch(() => {
    if (player.paused) player.controls = true;
  });
}

function show(index) {
  clearTimeout(readingTimer);
  readingTimer = null;
  heldCue = null;
  current = (index + steps.length) % steps.length;
  steps.forEach((button, i) => {
    button.setAttribute('aria-pressed', i === current);
    button.classList.toggle('past', i < current);
    button.style.setProperty('--played', i < current ? '100%' : '0%');
  });
  document.querySelector('.caption h2').textContent = titles[current];
  comment(0);
  // Keep the outgoing frame visible while the next file loads.
  if (location.protocol !== 'file:' && player.readyState >= 2 && player.videoWidth) {
    const frame = document.createElement('canvas');
    frame.width = Math.min(player.videoWidth, player.clientWidth * devicePixelRatio);
    frame.height = Math.round(frame.width * player.videoHeight / player.videoWidth);
    frame.getContext('2d').drawImage(player, 0, 0, frame.width, frame.height);
    player.poster = frame.toDataURL('image/jpeg', 0.9);
  }
  player.controls = false;
  player.src = steps[current].dataset.file;
  play();
}

steps.forEach((button, i) => button.onclick = () => show(i));
const [previous, next] = document.querySelectorAll('.caption button');
previous.onclick = () => show(current - 1);
next.onclick = () => show(current + 1);
player.onended = () => show(current + 1);

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio >= observer.thresholds[0]) {
      observer.disconnect();
      if (!player.played.length) play();
    }
  }, { threshold: Math.min(0.75, innerHeight * 0.8 / player.offsetHeight) });
  observer.observe(player);
}

const robot = document.querySelector('header img');
const faces = ['bot.svg', 'bot.svg#up', 'bot.svg#wise', 'bot.svg#eepy'];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let face = 0;
let timer;

function animateRobot() {
  clearInterval(timer);
  if (motion.matches || document.hidden) return;
  timer = setInterval(() => {
    if (progress > 0) return;
    const tilt = face % 2 ? 5 : -5;
    robot.animate([
      { transform: 'none' },
      { transform: `translateY(3px) rotate(${tilt}deg) scaleY(.92)`, offset: .35 },
      { transform: 'translateY(-5px) scaleY(1.03)', offset: .65 },
      { transform: 'none' }
    ], { duration: 460, easing: 'ease-in-out' });
    setTimeout(() => {
      if (progress > 0 || motion.matches) return;
      face = (face + 1) % faces.length;
      robot.src = faces[face];
    }, 170);
  }, 3000);
}
motion.addEventListener('change', animateRobot);
document.addEventListener('visibilitychange', animateRobot);
animateRobot();

// Times are local to each recording, so seeking and replay use the same cues.
const cues = [
  [
    [0, 'Tell me in chat what you’d like to try.', 0],
    [3, 'I added your idea as a new branch in the research tree.', 1],
    [11.5, 'Open the new branch to see its first experiment.', 2]
  ],
  [
    [0, 'Here’s a draft plan for the experiment.', 1],
    [6, 'We agree on how to measure success before we start.', 2],
    [10.5, 'You can refine the plan with me in chat.', 0]
  ],
  [
    [0, 'Ask me to run the experiment right here in chat.', 0],
    [9.6, 'I’ll post updates here as I work.', 1],
    [14.6, 'You can follow the run in the experiment report.', 2],
    [20, 'The checkmarks show which tasks I’ve finished.', 1],
    [29, 'Each task lists the files you can check.', 2],
    [36.5, 'Switch between agents to see what each one is doing.', 1],
    [45.3, 'I’ll ask before saving the results and closing the card.', 0]
  ],
  [
    [0, 'Watch the experiment move from Running to Done.', 1],
    [6, 'Open the project’s findings to see what we learned.', 0],
    [11.4, 'Your team can trace this finding back to the experiment.', 2]
  ],
  [
    [0, 'Check for updates from your team.', 1],
    [9.5, 'Here’s what your teammate changed.', 2],
    [12.5, 'Accept the changes to update your research tree.', 1],
    [19.8, 'ResearcherOS flags a new finding from the experiment.', 0],
    [24, 'Open the notification to read the finding in context.', 2]
  ]
];
const speech = document.querySelector('.speech');
const origin = document.querySelector('.origin');
const traveller = document.querySelector('.traveller');
const dock = document.querySelector('.dock');
let progress = 0;
let cue;

function comment(time) {
  const nextCue = cues[current].findLast(([start]) => time >= start);
  if (!nextCue || cue === nextCue) return;
  cue = nextCue;
  speech.textContent = cue[1];
  if (progress === 1) {
    robot.src = faces[cue[2]];
    if (!motion.matches) speech.animate([{transform:'translateY(4px)'},{transform:'none'}], 200);
  }
}
// Let the action start before holding the frame for the reader.
let readingTimer;
let heldCue;
player.addEventListener('timeupdate', () => {
  if (Number.isFinite(player.duration) && player.duration > 0) {
    steps[current].style.setProperty('--played', player.currentTime / player.duration * 100 + '%');
  }
  comment(player.currentTime);
  const elapsed = player.currentTime - cue[0];
  if (heldCue === cue || player.paused || player.seeking || elapsed < 0.45) return;
  heldCue = cue;
  if (elapsed > 1.2 || progress < 1) return;
  player.controls = false;
  player.pause();
  readingTimer = setTimeout(play, 1500);
});
// Only manual pauses need a visible timeline.
player.tabIndex = 0;
function togglePlayback() {
  if (player.controls) return;
  if (player.paused && !readingTimer) play();
  else {
    clearTimeout(readingTimer);
    readingTimer = null;
    player.pause();
    player.controls = true;
  }
}
player.addEventListener('click', togglePlayback);
player.addEventListener('keydown', event => {
  if (!player.controls && ['Space', 'Enter'].includes(event.code)) {
    event.preventDefault();
    togglePlayback();
  }
});
player.addEventListener('play', () => {
  player.controls = false;
  clearTimeout(readingTimer);
  readingTimer = null;
});
player.addEventListener('seeking', () => {
  clearTimeout(readingTimer);
  readingTimer = null;
  comment(player.currentTime);
  heldCue = cue;
});
comment(0);

let rebound;
const contact = .88;

function bounce(height) {
  // A short impact, then two ballistic arcs with decreasing height.
  const frames = [{transform: 'none', offset: 0}];
  for (const [time, duration, lift, tilt] of [[40, 350, height, -7], [390, 160, height * .21, 2]]) {
    for (let i = 0; i < 16; i++) {
      const t = i / 16;
      const arc = 4 * t * (1 - t);
      const squash = i === 0 ? .08 * lift / height : 0;
      frames.push({
        offset: (time + duration * t) / 550,
        transform: `translateY(${-lift * arc}px) rotate(${tilt * arc}deg) scale(${1 + squash},${1 - squash})`
      });
    }
  }
  frames.push({transform: 'none', offset: 1});
  return robot.animate(frames, 550);
}

// Treat the cover and demo as two stops. Keep oversized content scrollable.
const cover = document.querySelector('header');
const demo = document.querySelector('#demo');
function demoTop() {
  return Math.round(demo.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(demo).scrollMarginTop));
}
function coverBottom() {
  return Math.max(0, cover.offsetHeight - innerHeight);
}

function positionRobot() {
  const start = origin.getBoundingClientRect();
  const end = dock.getBoundingClientRect();
  const video = player.getBoundingClientRect();
  const arrival = Math.max(60, Math.min(innerHeight * .48,
    innerHeight - Math.min(video.height * .75, innerHeight * .8) - (video.top - end.top)));
  const distance = Math.min(demoTop(), end.top + scrollY - arrival);
  const t = Math.min(1, Math.max(0, scrollY / Math.max(1, distance)));
  const p = motion.matches ? Number(t >= .5) : t;
  const dx = end.left + end.width / 2 - start.left - start.width / 2;
  const dy = end.top + end.height / 2 - start.top - start.height / 2;
  // Leave the title quickly, then accelerate down and curve into the dock.
  const u = Math.min(1, p / contact);
  const edge = -start.left - start.width / 2 + Math.min(84, innerWidth * .065);
  const leave = 1 - Math.max(0, 1 - u / .4) ** 3;
  const approach = Math.max(0, (u - .4) / .6);
  const x = edge * leave + (dx - edge) * approach ** 3;
  const y = dy * u * (.55 + .45 * u);
  const size = end.width / start.width;
  const rolling = Math.min(size, innerWidth * .09 / start.width);
  const scale = 1 - (1 - rolling) * leave + (size - rolling) * approach ** 2;
  const angle = -360 * u * (2 - u);
  traveller.style.transform = `translate(${x}px,${y}px) rotate(${angle}deg) scale(${scale})`;
  if (p < contact || motion.matches) rebound?.cancel();
  else if (progress < contact && progress > 0) {
    rebound = bounce(Math.min(38, end.height * .46));
  }
  speech.style.setProperty('--reveal', Math.max(0,(p-.88)/.12));
  if (p === 1 && progress !== 1) robot.src = faces[cue[2]];
  if (p === 0 && progress !== 0) robot.src = faces[face];
  progress = p;
}
window.addEventListener('scroll', positionRobot, {passive:true});
window.addEventListener('resize', positionRobot);
motion.addEventListener('change', positionRobot);
new ResizeObserver(positionRobot).observe(document.querySelector('.demo-head'));
positionRobot();

// One trackpad gesture can keep producing wheel events after the robot lands.
let wheelUntil = 0;
let transitionFrame = 0;

function moveToStop(down) {
  cancelAnimationFrame(transitionFrame);
  clearTimeout(settleTimer);
  const from = scrollY;
  const to = down ? demoTop() : 0;
  const duration = motion.matches ? 0 : (down ? 1800 : 850) * Math.abs(to - from) / demoTop();
  const start = performance.now();
  function step(now) {
    const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
    const eased = (1 - Math.cos(Math.PI * t)) / 2;
    window.scrollTo({top: from + (to - from) * eased, behavior: 'instant'});
    transitionFrame = t < 1 ? requestAnimationFrame(step) : 0;
    if (!transitionFrame) lastStop = to;
  }
  step(start);
}

document.querySelector('.watch').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== '#demo') history.pushState(null, '', '#demo');
  moveToStop(true);
});
function cancelTransition() {
  cancelAnimationFrame(transitionFrame);
  transitionFrame = 0;
}
window.addEventListener('pointerdown', cancelTransition);
window.addEventListener('popstate', cancelTransition);
window.addEventListener('keydown', event => {
  if (['Escape', 'Home', 'End', 'Tab'].includes(event.key)) cancelTransition();
});
window.addEventListener('wheel', event => {
  if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX) || !event.cancelable) return;
  const now = performance.now();
  if (transitionFrame || now < wheelUntil) {
    event.preventDefault();
    wheelUntil = Math.max(wheelUntil, now + 260);
    return;
  }
  const top = demoTop();
  if (scrollY > top + 1 || scrollY < coverBottom() - 1) return;
  const down = event.deltaY > 0;
  if (down ? scrollY >= top - 1 : scrollY <= coverBottom() + 1) return;
  event.preventDefault();
  wheelUntil = now + 260;
  moveToStop(down);
}, {passive:false});

let swipe;
window.addEventListener('touchstart', event => {
  swipe = event.touches.length === 1 ? {y: event.touches[0].clientY, start: scrollY} : null;
}, {passive:true});
window.addEventListener('touchmove', event => {
  if (!swipe || !event.cancelable || event.touches.length !== 1) return;
  const dy = swipe.y - event.touches[0].clientY;
  if (swipe.start >= coverBottom() - 1 && swipe.start < demoTop() - 1 && dy > 0) {
    event.preventDefault();
  }
}, {passive:false});
window.addEventListener('touchend', event => {
  if (!swipe || swipe.start > demoTop() + 1 || swipe.start < coverBottom() - 1) return;
  const delta = swipe.y - event.changedTouches[0].clientY;
  if (delta > 16 && swipe.start < demoTop() - 1) moveToStop(true);
  if (delta < -16 && swipe.start > coverBottom() + 1) moveToStop(false);
}, {passive:true});

// Finish short keyboard or scrollbar movements left between the stops.
let lastStop = scrollY;
let settleTimer;
window.addEventListener('scroll', () => {
  clearTimeout(settleTimer);
  if (transitionFrame) return;
  settleTimer = setTimeout(() => {
    const top = demoTop();
    if (scrollY > coverBottom() + 1 && scrollY < top - 1) {
      moveToStop(scrollY > lastStop);
    } else {
      lastStop = scrollY;
    }
  }, 160);
}, {passive:true});

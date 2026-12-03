"""All the loops of the legs exercises on the model: python run_all.py [workers]

For every variation in combos/jobs.json (the first variation of every exercise first): the poses of its frames are worked
out, the frames are drawn, and the two files the app shows are written to the folder of the animations,
<sheet row>-<option indexes>-light.webp and ...-dark.webp. A variation whose two files are there is not touched, so a
stopped run goes on from where it was: start it again. To stop: put an empty file STOP into the working folder
(the variations that are being drawn are finished first), or end the blender processes.

progress.txt in the working folder: one line for every finished variation.

The environment: ANIMATION_WORK (the working folder with combos/ of export_scene.py; frames/ is made there), BLENDER,
ATHLETE_MODEL (the .blend file of the athlete), ANIMATION_OUT (by default public/assets/exercise-animations)."""
import json
import os
import subprocess
import sys
import threading
import time

W = os.environ.get('ANIMATION_WORK', '.')            # the working folder: combos/, frames/, progress.txt
HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER = os.environ.get('BLENDER', 'blender')
MODEL = os.environ.get('ATHLETE_MODEL', W + '/athlete.blend')            # the model is not in the repository
COMBOS, FRAMES = W + '/combos', W + '/frames'
OUT = os.environ.get('ANIMATION_OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'assets', 'exercise-animations'))
WORKERS = int(sys.argv[1]) if len(sys.argv) > 1 else 4
THREADS = max(1, (os.cpu_count() or 4) // WORKERS)
BELOW_NORMAL = 0x00004000            # the run gives way to whatever else the computer is doing
KEEP = ('RENDERED', 'FAILED', 'Traceback', 'Error', 'CHOICE', 'STEP', 'SOLVED', 'WRIST', 'File ', 'COMPOSED')

os.makedirs(FRAMES + '/logs', exist_ok=True)
os.makedirs(OUT, exist_ok=True)
jobs = json.load(open(COMBOS + '/jobs.json'))
lock = threading.Lock()
state = {'next': 0, 'done': 0, 'failed': 0, 'started': time.time()}


def finished(stem):
    return all(os.path.exists('%s/%s-%s.webp' % (OUT, stem, theme)) for theme in ('light', 'dark'))


def note(line):
    with lock:
        with open(W + '/progress.txt', 'a', encoding='utf-8') as file:
            file.write(time.strftime('%d.%m %H:%M') + '  ' + line + '\n')


def run(command, log):
    """Run a step; of what it prints only the lines that say something are kept. Returns those lines."""
    kept = []
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, creationflags=BELOW_NORMAL, text=True, errors='replace')
    with open(log, 'a', encoding='utf-8') as file:
        for line in process.stdout:
            if any(word in line for word in KEEP):
                file.write(line)
                file.flush()
                kept.append(line.rstrip())
    process.wait()
    return kept


def work():
    while True:
        with lock:
            job = None
            while state['next'] < len(jobs) and not os.path.exists(W + '/STOP'):
                candidate = jobs[state['next']]
                state['next'] += 1
                if not finished(candidate['stem']):
                    job = candidate
                    break
        if job is None:
            return
        stem, started = job['stem'], time.time()
        log = '%s/logs/%s.txt' % (FRAMES, stem)
        lines = run([BLENDER, '-b', '--disable-autoexec', '--factory-startup', '-t', str(THREADS), MODEL, '--python', HERE + '/battery.py', '--',
                     '%s/%s.json' % (COMBOS, stem), FRAMES, 'anim=all', 'res=720x540', 'samples=24'], log)
        bad = [line for line in lines if 'FAILED' in line or 'Traceback' in line]
        solved = '%s/solve-%s.json' % (FRAMES, stem)
        if not bad and os.path.exists(solved):
            lines += run([sys.executable, HERE + '/compose.py', 'final', FRAMES, solved, stem, OUT], log)
        with lock:
            good = finished(stem)
            state['done' if good else 'failed'] += 1
            count = sum(1 for j in jobs if finished(j['stem']))
        if good:
            steps = [float(line.split('elbow')[1].split()[0]) - float(line.split('wrist')[1].split()[0]) for line in lines if line.startswith('STEP')]
            last = max([k for k, line in enumerate(lines) if line.startswith('CHOICE')], default=0)       # the wrists of the final pass only
            wrists = [max(abs(float(v)) for v in (line.split('bend')[1].split()[0], line.split('side')[1].split()[0])) for line in lines[last:] if line.startswith('WRIST')]
            composed = [line for line in lines if line.startswith('COMPOSED')]
            note('%3d/%d  %-12s %4d s  frames %2d  %s  elbow jump %.3f  wrist %2.0f' % (
                count, len(jobs), stem, time.time() - started, sum(1 for line in lines if line.startswith('RENDERED')),
                ' '.join(composed[-1].split()[2:]) if composed else '', max(steps, default=0.0), max(wrists, default=0.0)))
        else:
            note('FAILED   %-12s see %s' % (stem, log))


note('START  workers %d, threads each %d, to do %d of %d' % (WORKERS, THREADS, sum(1 for j in jobs if not finished(j['stem'])), len(jobs)))
threads = [threading.Thread(target=work) for _ in range(WORKERS)]
for thread in threads:
    thread.start()
for thread in threads:
    thread.join()
left = sum(1 for j in jobs if not finished(j['stem']))
note('%s  done in this run %d, failed %d, left %d, hours %.1f' % ('STOPPED' if os.path.exists(W + '/STOP') else 'ALL DONE' if not left else 'ENDED',
                                                                    state['done'], state['failed'], left, (time.time() - state['started']) / 3600.0))

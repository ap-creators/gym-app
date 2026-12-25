import { Profiler, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WorkoutSessionScreen } from '../../src/components/WorkoutSessionScreen.jsx';
import { PullToRefresh } from '../../src/components/PullToRefresh.jsx';
import { useSwipeBackNavigation } from '../../src/lib/swipeBackNavigation.js';
// Same order as src/main.jsx: the cascade decides which scroll rules win.
import '../../src/styles/index.js';

function Fixture() {
  useSwipeBackNavigation();
  const [workoutId, setWorkoutId] = useState('fixture-workout');
  return <>
    <Profiler id="workout" onRender={(_, phase, actual) => { (window.__workoutRenders ??= []).push({ phase, actual }); }}>
      <WorkoutSessionScreen scheduledWorkoutId={workoutId} onBack={() => location.reload()} onCompleted={() => location.reload()} onOpenWorkout={setWorkoutId} />
    </Profiler>
    <PullToRefresh onRefresh={async () => {}} disabled />
  </>;
}

createRoot(document.getElementById('root')).render(<StrictMode><Fixture /></StrictMode>);

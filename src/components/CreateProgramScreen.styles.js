// The stylesheets of CreateProgramScreen.jsx and of everything it imports, in their order (#212). The screen is
// loaded on demand, but its styles stay in the start file at the place they always had: loaded later,
// they would stand after type-scale.css and control-sizes.css and win over them.
// tests/on-demand-sections.mjs compares this list with the imports and prints the list to write.
import '../exercise-library-picker.css';
import '../exercise-photo-gallery.css';
import '../training-exercise-browser.css';
import '../classic-exercises.css';
import '../create-program-step2.css';
import '../create-program-step2-fixes.css';
import '../create-program-workout-draft.css';
import '../create-program-cycle.css';
import '../create-program-cycle-standards.css';
import '../workout-session.css';
import '../workout-session-figma.css';
import '../workout-execution-settings.css';
import '../create-program-superset.css';
import '../create-program-schedule.css';
import '../create-program-cycle-schedule.css';
import '../program-cover-crop.css';
import '../join-ready-program.css';
import '../create-program.css';
import '../program-persistence.css';
